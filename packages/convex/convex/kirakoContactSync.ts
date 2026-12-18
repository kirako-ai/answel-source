// Automatic sync of answel users as contacts in Kirako's own answel workspace (#499).
//
// Each verified answel user becomes a verified contact (`visitors` row) in the workspace
// pointed to by the Convex environment variable `ANSWEL_SUPPORT_WORKSPACE_ID` (same
// `externalUserId = String(user._id)` used by the in-app support widget, so support chats and
// campaigns share one contact per user).
//
// Suppression guarantees:
// - Never deletes or modifies `emailSuppressions` (unsubscribed, bounced, complained).
// - If a synced user's e-mail changes while their previous address was unsubscribed or
//   complained, carries the suppression over to the new address so an opted-out user is never
//   re-subscribed.
// - Account deletion removes the synced contact via `startDataDeletion(scope: "visitor")`,
//   which leaves `emailSuppressions` intact if the same address signs up again later.
// - Service e-mails (verification codes, invitations, billing/trial reminders) remain sent
//   directly through Resend (`email.ts`, `authConvex.ts`, `billing/reminders.ts`), outside
//   campaigns and never subject to campaign suppressions.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "./_generated/server";
import { getWorkspaceSubscription } from "./billing/access";
import { countWorkspaceMembers } from "./billing/seats";
import { startDataDeletion } from "./dataDeletion";
import { suppressEmail } from "./emailDelivery";
import { isValidEmail, normalizeEmail } from "./lib/emailDelivery";
import {
  KIRAKO_CONTACTS_WORKSPACE_ENV,
  areCustomAttributesEqual,
  buildSyncedCustomAttributesPatch,
  isKirakoContactSyncConfigured,
  pickPrimaryWorkspaceCandidate,
  readKirakoWorkspaceIdEnv,
  type PrimaryWorkspaceCandidate,
} from "./lib/kirakoContactSync";
import { isReviewDemoEmail } from "./reviewDemo";
import { createError } from "./utils/errors";
import { formatReadableVisitorId } from "./visitorReadableId";
import {
  collectCustomAttributeChanges,
  collectStateChanges,
  compareVisitorsForCanonicalChoice,
  generateServerVisitorSessionId,
  hasTrustedEmail,
  mergeCustomAttributes,
  scheduleSeriesTriggerChanges,
} from "./visitors/helpers";
import { emitContactIdentifiedIfNew, isIdentifiedContact } from "./webhooks/emit";

const MAX_USER_MEMBERSHIPS = 200;
const MAX_MATCHING_VISITORS = 50;
const SYNC_WORKSPACE_BATCH_SIZE = 50;
const BACKFILL_DEFAULT_BATCH_SIZE = 50;
const BACKFILL_MAX_BATCH_SIZE = 100;

type InternalMutationRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"mutation", "internal", Args, Return>;

const SYNC_USER_REF = makeFunctionReference<"mutation", { userId: Id<"users"> }, SyncUserResult>(
  "kirakoContactSync:syncUser"
) as unknown as InternalMutationRef<{ userId: Id<"users"> }, SyncUserResult>;

const SYNC_WORKSPACE_MEMBERS_REF = makeFunctionReference<
  "mutation",
  { workspaceId: Id<"workspaces">; cursor?: string | null },
  SyncWorkspaceResult
>("kirakoContactSync:syncWorkspaceMembers") as unknown as InternalMutationRef<
  { workspaceId: Id<"workspaces">; cursor?: string | null },
  SyncWorkspaceResult
>;

const REMOVE_USER_REF = makeFunctionReference<
  "mutation",
  { userId: Id<"users"> },
  { deleted: number }
>("kirakoContactSync:removeUser") as unknown as InternalMutationRef<
  { userId: Id<"users"> },
  { deleted: number }
>;

const BACKFILL_ALL_USERS_REF = makeFunctionReference<
  "mutation",
  { cursor?: string | null; batchSize?: number },
  BackfillBatchResult
>("kirakoContactSync:backfillAllUsers") as unknown as InternalMutationRef<
  { cursor?: string | null; batchSize?: number },
  BackfillBatchResult
>;

export type SyncUserResult =
  | { action: "disabled" }
  | { action: "skipped" }
  | { action: "created"; visitorId: Id<"visitors"> }
  | { action: "updated"; visitorId: Id<"visitors"> }
  | { action: "unchanged"; visitorId: Id<"visitors"> };

export type SyncWorkspaceResult = { synced: number; isDone: boolean };

export type BackfillBatchResult = {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  isDone: boolean;
};

type SchedulerHost = {
  scheduler: {
    runAfter: (
      delayMs: number,
      functionReference: FunctionReference<"mutation", "internal", Record<string, unknown>, unknown>,
      args: Record<string, unknown>
    ) => Promise<unknown>;
  };
};

function runAfterInternal<Args extends Record<string, unknown>, Return>(
  ctx: { scheduler: unknown },
  ref: InternalMutationRef<Args, Return>,
  args: Args
): Promise<unknown> {
  const scheduler = ctx.scheduler as SchedulerHost["scheduler"];
  return scheduler.runAfter(
    0,
    ref as unknown as FunctionReference<"mutation", "internal", Record<string, unknown>, unknown>,
    args
  );
}

/** Resolves the configured Kirako workspace, or null when unset, malformed, or missing. */
export async function resolveKirakoWorkspaceId(
  db: DatabaseReader
): Promise<Id<"workspaces"> | null> {
  const raw = readKirakoWorkspaceIdEnv();
  if (!raw) {
    return null;
  }
  const workspaceId = db.normalizeId("workspaces", raw);
  if (!workspaceId) {
    return null;
  }
  const workspace = await db.get(workspaceId);
  return workspace ? workspace._id : null;
}

function isEligibleUser(user: Doc<"users"> | null): user is Doc<"users"> & { email: string } {
  if (!user || !user.email || user.isAnonymous === true) {
    return false;
  }
  // Only verified accounts become contacts: requesting an OTP code without entering it must
  // never add an unproven address to marketing campaigns.
  if (user.emailVerificationTime === undefined) {
    return false;
  }
  const normalized = normalizeEmail(user.email);
  if (!normalized || !isValidEmail(normalized)) {
    return false;
  }
  if (isReviewDemoEmail(normalized)) {
    return false;
  }
  return true;
}

async function findExistingContactForUser(
  db: DatabaseReader,
  targetWorkspaceId: Id<"workspaces">,
  externalUserId: string,
  normalizedEmail: string
): Promise<Doc<"visitors"> | null> {
  const byExternalId = await db
    .query("visitors")
    .withIndex("by_external_user_id", (q) =>
      q.eq("workspaceId", targetWorkspaceId).eq("externalUserId", externalUserId)
    )
    .take(MAX_MATCHING_VISITORS);

  if (byExternalId.length > 0) {
    const verified = byExternalId
      .filter((candidate) => candidate.identityVerified === true)
      .sort(compareVisitorsForCanonicalChoice);
    if (verified.length > 0) {
      return verified[0];
    }
    return [...byExternalId].sort(compareVisitorsForCanonicalChoice)[0] ?? null;
  }

  // If the user previously wrote to support@answel.com (trusted inbound e-mail or API contact)
  // without an externalUserId yet, link to that contact instead of creating a duplicate.
  const byEmail = await db
    .query("visitors")
    .withIndex("by_email", (q) => q.eq("workspaceId", targetWorkspaceId).eq("email", normalizedEmail))
    .take(MAX_MATCHING_VISITORS);

  const trustedUnlinked = byEmail
    .filter((candidate) => candidate.externalUserId === undefined && hasTrustedEmail(candidate))
    .sort(compareVisitorsForCanonicalChoice);

  return trustedUnlinked[0] ?? null;
}

async function carryOverOptOutSuppressionIfEmailChanged(
  ctx: MutationCtx,
  targetWorkspaceId: Id<"workspaces">,
  previousEmail: string | undefined,
  nextEmail: string
): Promise<void> {
  if (!previousEmail) {
    return;
  }
  const normalizedPrev = normalizeEmail(previousEmail);
  if (!normalizedPrev || normalizedPrev === nextEmail) {
    return;
  }
  const suppression = await ctx.db
    .query("emailSuppressions")
    .withIndex("by_workspace_email", (q) =>
      q.eq("workspaceId", targetWorkspaceId).eq("email", normalizedPrev)
    )
    .first();
  if (!suppression) {
    return;
  }
  // Preserve explicit opt-out and spam complaint across e-mail changes; a bounce on an old
  // address does not imply the new address bounces.
  if (suppression.reason === "unsubscribed" || suppression.reason === "complained") {
    await suppressEmail(ctx, targetWorkspaceId, nextEmail, suppression.reason);
  }
}

async function computeUserAttributesPatch(db: DatabaseReader, user: Doc<"users">) {
  const memberships = await db
    .query("workspaceMembers")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .take(MAX_USER_MEMBERSHIPS);

  const candidates: PrimaryWorkspaceCandidate[] = [];
  for (const membership of memberships) {
    const workspace = await db.get(membership.workspaceId);
    if (!workspace) {
      continue;
    }
    const subscription = await getWorkspaceSubscription({ db }, workspace._id);
    candidates.push({
      workspaceId: workspace._id,
      workspaceName: workspace.name,
      role: membership.role,
      membershipCreatedAt: membership.createdAt,
      subscription,
    });
  }

  const primary = pickPrimaryWorkspaceCandidate(candidates, user.workspaceId);
  const memberCount = primary
    ? await countWorkspaceMembers({ db }, primary.workspaceId)
    : 0;

  return buildSyncedCustomAttributesPatch({
    signedUpAtMs: user.createdAt ?? user._creationTime,
    primaryWorkspace: primary
      ? {
          workspaceId: primary.workspaceId,
          workspaceName: primary.workspaceName,
          subscription: primary.subscription,
          memberCount,
        }
      : null,
  });
}

/**
 * Upserts the Kirako workspace contact for a single answel user.
 * Safe no-op when `ANSWEL_SUPPORT_WORKSPACE_ID` is unset or the user is not eligible.
 */
export async function syncUserContactInDb(
  ctx: MutationCtx,
  userId: Id<"users">,
  resolvedTargetWorkspaceId?: Id<"workspaces"> | null
): Promise<SyncUserResult> {
  const targetWorkspaceId =
    resolvedTargetWorkspaceId !== undefined
      ? resolvedTargetWorkspaceId
      : await resolveKirakoWorkspaceId(ctx.db);
  if (!targetWorkspaceId) {
    return { action: "disabled" };
  }

  const user = await ctx.db.get(userId);
  if (!isEligibleUser(user)) {
    return { action: "skipped" };
  }

  const normalizedEmail = normalizeEmail(user.email);
  const externalUserId = String(user._id);
  const name = user.name?.trim() || undefined;
  const customAttributesPatch = await computeUserAttributesPatch(ctx.db, user);
  const now = Date.now();

  const existing = await findExistingContactForUser(
    ctx.db,
    targetWorkspaceId,
    externalUserId,
    normalizedEmail
  );

  if (existing) {
    await carryOverOptOutSuppressionIfEmailChanged(
      ctx,
      targetWorkspaceId,
      existing.email,
      normalizedEmail
    );

    const nextName = name ?? existing.name;
    const mergedAttributes = mergeCustomAttributes(existing.customAttributes, customAttributesPatch);
    const needsReadableId = !existing.readableId;
    const emailChanged = existing.email !== normalizedEmail;
    const needsEmailProvenance =
      emailChanged ||
      !existing.emailProvenance ||
      existing.emailProvenance.email !== normalizedEmail;
    const nameChanged = nextName !== existing.name;
    const externalIdChanged = existing.externalUserId !== externalUserId;
    const needsVerification = existing.identityVerified !== true;
    const attributesChanged = !areCustomAttributesEqual(
      existing.customAttributes as Record<string, unknown> | undefined,
      mergedAttributes as Record<string, unknown> | undefined
    );

    if (
      !needsReadableId &&
      !emailChanged &&
      !needsEmailProvenance &&
      !nameChanged &&
      !externalIdChanged &&
      !needsVerification &&
      !attributesChanged
    ) {
      return { action: "unchanged", visitorId: existing._id };
    }

    const stateChanges = collectStateChanges(
      {
        email: existing.email,
        name: existing.name,
        externalUserId: existing.externalUserId,
      },
      {
        email: normalizedEmail,
        name: nextName,
        externalUserId,
      }
    );
    const attributeChanges = collectCustomAttributeChanges(
      existing.customAttributes as Record<string, unknown> | undefined,
      customAttributesPatch
    );

    await ctx.db.patch(existing._id, {
      ...(needsReadableId ? { readableId: formatReadableVisitorId(existing._id) } : {}),
      email: normalizedEmail,
      ...(needsEmailProvenance
        ? { emailProvenance: { email: normalizedEmail, source: "api" as const } }
        : {}),
      ...(nextName !== undefined ? { name: nextName } : {}),
      externalUserId,
      identityVerified: true,
      identityVerifiedAt: existing.identityVerifiedAt ?? now,
      ...(mergedAttributes !== undefined ? { customAttributes: mergedAttributes } : {}),
    });

    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: targetWorkspaceId,
      visitorId: existing._id,
      source: "visitor_state_changed",
      changes: stateChanges,
    });
    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: targetWorkspaceId,
      visitorId: existing._id,
      source: "visitor_attribute_changed",
      changes: attributeChanges,
    });
    await emitContactIdentifiedIfNew(ctx, isIdentifiedContact(existing), existing._id);

    return { action: "updated", visitorId: existing._id };
  }

  const customAttributes = mergeCustomAttributes(undefined, customAttributesPatch);
  const visitorId = await ctx.db.insert("visitors", {
    sessionId: generateServerVisitorSessionId("api"),
    workspaceId: targetWorkspaceId,
    externalUserId,
    email: normalizedEmail,
    emailProvenance: { email: normalizedEmail, source: "api" as const },
    ...(name ? { name } : {}),
    ...(customAttributes !== undefined ? { customAttributes } : {}),
    identityVerified: true,
    identityVerifiedAt: now,
    createdAt: now,
  });
  await ctx.db.patch(visitorId, { readableId: formatReadableVisitorId(visitorId) });

  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: targetWorkspaceId,
    visitorId,
    source: "visitor_state_changed",
    changes: collectStateChanges({}, { email: normalizedEmail, name, externalUserId }),
  });
  await scheduleSeriesTriggerChanges(ctx, {
    workspaceId: targetWorkspaceId,
    visitorId,
    source: "visitor_attribute_changed",
    changes: collectCustomAttributeChanges(undefined, customAttributesPatch),
  });
  await emitContactIdentifiedIfNew(ctx, false, visitorId);

  return { action: "created", visitorId };
}

/**
 * Deletes the Kirako workspace contact(s) belonging to a deleted user account.
 * Leaves `emailSuppressions` untouched so a previously unsubscribed/bounced/complained
 * address stays suppressed if the user ever signs up again.
 */
export async function removeUserContactInDb(
  ctx: MutationCtx,
  userId: Id<"users">
): Promise<{ deleted: number }> {
  const targetWorkspaceId = await resolveKirakoWorkspaceId(ctx.db);
  if (!targetWorkspaceId) {
    return { deleted: 0 };
  }

  const matches = await ctx.db
    .query("visitors")
    .withIndex("by_external_user_id", (q) =>
      q.eq("workspaceId", targetWorkspaceId).eq("externalUserId", String(userId))
    )
    .take(MAX_MATCHING_VISITORS);

  let deleted = 0;
  for (const visitor of matches) {
    await startDataDeletion(ctx, {
      scope: "visitor",
      workspaceId: targetWorkspaceId,
      visitorId: visitor._id,
      reason: "account_request",
    });
    deleted += 1;
  }

  return { deleted };
}

// ---------------------------------------------------------------------------
// Scheduling helpers (zero-overhead no-ops when env var is unset)

export async function scheduleUserContactSync(
  ctx: { scheduler: unknown },
  userId: Id<"users">
): Promise<void> {
  if (!isKirakoContactSyncConfigured()) {
    return;
  }
  await runAfterInternal(ctx, SYNC_USER_REF, { userId });
}

export async function scheduleWorkspaceMemberContactSync(
  ctx: { scheduler: unknown },
  workspaceId: Id<"workspaces">
): Promise<void> {
  if (!isKirakoContactSyncConfigured()) {
    return;
  }
  await runAfterInternal(ctx, SYNC_WORKSPACE_MEMBERS_REF, { workspaceId });
}

export async function scheduleUserContactRemoval(
  ctx: { scheduler: unknown },
  userId: Id<"users">
): Promise<void> {
  if (!isKirakoContactSyncConfigured()) {
    return;
  }
  await runAfterInternal(ctx, REMOVE_USER_REF, { userId });
}

// ---------------------------------------------------------------------------
// Internal mutations

export const syncUser = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<SyncUserResult> => {
    return await syncUserContactInDb(ctx, args.userId);
  },
});

export const syncWorkspaceMembers = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args): Promise<SyncWorkspaceResult> => {
    const targetWorkspaceId = await resolveKirakoWorkspaceId(ctx.db);
    if (!targetWorkspaceId) {
      return { synced: 0, isDone: true };
    }
    const page = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .paginate({ cursor: args.cursor ?? null, numItems: SYNC_WORKSPACE_BATCH_SIZE });

    let synced = 0;
    for (const member of page.page) {
      const result = await syncUserContactInDb(ctx, member.userId, targetWorkspaceId);
      if (result.action === "created" || result.action === "updated") {
        synced += 1;
      }
    }

    if (!page.isDone) {
      await runAfterInternal(ctx, SYNC_WORKSPACE_MEMBERS_REF, {
        workspaceId: args.workspaceId,
        cursor: page.continueCursor,
      });
    }

    return { synced, isDone: page.isDone };
  },
});

export const removeUser = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<{ deleted: number }> => {
    return await removeUserContactInDb(ctx, args.userId);
  },
});

/**
 * Idempotent paginated backfill of all existing verified answel users into Kirako's workspace.
 * Never scheduled automatically: run once manually after deploying and setting
 * `ANSWEL_SUPPORT_WORKSPACE_ID` on the Convex deployment:
 *   `npx convex run kirakoContactSync:backfillAllUsers '{}'`
 */
export const backfillAllUsers = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<BackfillBatchResult> => {
    const targetWorkspaceId = await resolveKirakoWorkspaceId(ctx.db);
    if (!targetWorkspaceId) {
      throw createError(
        "INVALID_INPUT",
        `${KIRAKO_CONTACTS_WORKSPACE_ENV} is not configured or does not match an existing workspace`
      );
    }

    const rawBatchSize = args.batchSize ?? BACKFILL_DEFAULT_BATCH_SIZE;
    const batchSize = Math.max(1, Math.min(BACKFILL_MAX_BATCH_SIZE, Math.floor(rawBatchSize)));

    const page = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    let created = 0;
    let updated = 0;
    let unchanged = 0;
    let skipped = 0;

    for (const user of page.page) {
      const result = await syncUserContactInDb(ctx, user._id, targetWorkspaceId);
      switch (result.action) {
        case "created":
          created += 1;
          break;
        case "updated":
          updated += 1;
          break;
        case "unchanged":
          unchanged += 1;
          break;
        default:
          skipped += 1;
          break;
      }
    }

    if (!page.isDone) {
      await runAfterInternal(ctx, BACKFILL_ALL_USERS_REF, {
        cursor: page.continueCursor,
        batchSize,
      });
    }

    console.info(
      `[kirakoContactSync] backfill batch: created=${created}, updated=${updated}, unchanged=${unchanged}, skipped=${skipped}, isDone=${page.isDone}`
    );

    return { created, updated, unchanged, skipped, isDone: page.isDone };
  },
});
