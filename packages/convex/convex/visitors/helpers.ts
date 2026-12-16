import { v } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getAuthenticatedUserFromSession } from "../auth";
import { hasPermission } from "../permissions";
import { customAttributesValidator } from "../validators";
import { formatReadableVisitorId } from "../visitorReadableId";
import { scheduleSeriesEvaluateEnrollment } from "../series/scheduler";

export const locationValidator = v.optional(
  v.object({
    city: v.optional(v.string()),
    region: v.optional(v.string()),
    country: v.optional(v.string()),
    countryCode: v.optional(v.string()),
  })
);

export const deviceValidator = v.optional(
  v.object({
    browser: v.optional(v.string()),
    os: v.optional(v.string()),
    deviceType: v.optional(v.string()),
    platform: v.optional(v.string()),
  })
);

const ONLINE_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

export const DIRECTORY_DEFAULT_LIMIT = 20;
export const DIRECTORY_MAX_LIMIT = 50;
export const DIRECTORY_MAX_SCAN_LIMIT = 500;
// Reason of merges made before #264, when an e-mail alone was enough to merge two visitors
export const MERGE_REASON_EMAIL_MATCH = "email_match";
export const MERGE_REASON_VERIFIED_IDENTITY = "verified_identity";
export const MERGE_REASON_MANUAL = "manual";
export const MERGE_HISTORY_DEFAULT_LIMIT = 20;
export const MERGE_HISTORY_MAX_LIMIT = 100;
export const MERGE_HISTORY_SCAN_FACTOR = 15;
export const MERGE_HISTORY_MIN_SCAN = 100;
export const MERGE_HISTORY_MAX_SCAN = 2000;

export function isVisitorOnline(lastSeenAt?: number): boolean {
  if (!lastSeenAt) {
    return false;
  }
  return Date.now() - lastSeenAt < ONLINE_THRESHOLD_MS;
}

export async function getDirectoryAccessStatus(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<{ status: "ok"; userId: Id<"users"> } | { status: "unauthenticated" | "forbidden" }> {
  const user = await getAuthenticatedUserFromSession(ctx);
  if (!user) {
    return { status: "unauthenticated" };
  }

  const canRead = await hasPermission(ctx, user._id, workspaceId, "users.read");
  if (!canRead) {
    return { status: "forbidden" };
  }

  return { status: "ok", userId: user._id };
}

export type VisitorTriggerChange = {
  attributeKey: string;
  fromValue?: string;
  toValue?: string;
};

type VisitorMergeTransferSummary = {
  reassignedConversations: number;
  reassignedTickets: number;
  reassignedSessions: number;
  migratedPushTokens: number;
  reassignedEvents: number;
};

export type VisitorMergeHistoryEntry = {
  auditLogId: Id<"auditLogs">;
  sourceVisitorId: string;
  sourceVisitorReadableId: string | null;
  targetVisitorId: string;
  targetVisitorReadableId: string | null;
  workspaceId: string;
  mergedAt: number;
  reason: string;
  reassignedConversations: number;
  reassignedSessions: number;
  migratedPushTokens: number;
  reassignedEvents: number;
};

function normalizeTriggerValue(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function collectStateChanges(
  before: {
    email?: string;
    name?: string;
    externalUserId?: string;
  },
  after: {
    email?: string;
    name?: string;
    externalUserId?: string;
  }
): VisitorTriggerChange[] {
  const fields: Array<keyof typeof before> = ["email", "name", "externalUserId"];
  return fields
    .map((field) => ({
      attributeKey: field,
      fromValue: normalizeTriggerValue(before[field]),
      toValue: normalizeTriggerValue(after[field]),
    }))
    .filter((change) => change.fromValue !== change.toValue);
}

export type CustomAttributesRecord = NonNullable<Doc<"visitors">["customAttributes"]>;

/**
 * Drops `undefined` keys from a custom-attributes patch while keeping explicit `null` values
 * (which remove keys during merge). Returns `undefined` when nothing remains.
 */
export function sanitizeCustomAttributesPatch(
  patch: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!patch) {
    return undefined;
  }

  const sanitized: Record<string, unknown> = {};
  let hasEntries = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      sanitized[key] = value;
      hasEntries = true;
    }
  }

  return hasEntries ? sanitized : undefined;
}

/**
 * Merges incoming custom attributes into existing ones: omitted or `undefined` keys keep their
 * values, non-null values overwrite, and explicit `null` values remove keys.
 */
export function mergeCustomAttributes(
  current: Doc<"visitors">["customAttributes"] | Record<string, unknown> | undefined,
  patch: Record<string, unknown> | undefined
): CustomAttributesRecord | undefined {
  const sanitizedPatch = sanitizeCustomAttributesPatch(patch);
  if (!sanitizedPatch) {
    return current as CustomAttributesRecord | undefined;
  }

  const merged: Record<string, unknown> = { ...(current ?? {}) };
  for (const [key, value] of Object.entries(sanitizedPatch)) {
    if (value === null) {
      delete merged[key];
    } else {
      merged[key] = value;
    }
  }

  return merged as CustomAttributesRecord;
}

export function collectCustomAttributeChanges(
  previousAttributes: Record<string, unknown> | undefined,
  patchAttributes: Record<string, unknown> | undefined
): VisitorTriggerChange[] {
  const sanitizedPatch = sanitizeCustomAttributesPatch(patchAttributes);
  if (!sanitizedPatch) {
    return [];
  }

  return Object.entries(sanitizedPatch)
    .map(([attributeKey, to]) => {
      const from = previousAttributes?.[attributeKey];
      return {
        attributeKey,
        fromValue: normalizeTriggerValue(from),
        toValue: normalizeTriggerValue(to),
      };
    })
    .filter((change) => change.fromValue !== change.toValue);
}

export async function scheduleSeriesTriggerChanges(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    source: "visitor_attribute_changed" | "visitor_state_changed";
    changes: VisitorTriggerChange[];
  }
): Promise<void> {
  for (const change of args.changes) {
    await scheduleSeriesEvaluateEnrollment(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      triggerContext: {
        source: args.source,
        attributeKey: change.attributeKey,
        fromValue: change.fromValue,
        toValue: change.toValue,
      },
    });
  }
}

export function compareVisitorsForCanonicalChoice(a: Doc<"visitors">, b: Doc<"visitors">): number {
  if (a.createdAt !== b.createdAt) {
    return a.createdAt - b.createdAt;
  }
  if (a._creationTime !== b._creationTime) {
    return a._creationTime - b._creationTime;
  }
  return String(a._id).localeCompare(String(b._id));
}

/**
 * Whether a contact belongs to a verified identity (#264): its user id was verified by the
 * identity verification HMAC. An e-mail, a name or an unverified user id never designates a
 * contact: anyone can type them.
 */
export function isContactOfVerifiedUser(
  visitor: Doc<"visitors">,
  verifiedExternalUserId: string
): boolean {
  return visitor.identityVerified === true && visitor.externalUserId === verifiedExternalUserId;
}

/**
 * The contact of a verified identity, the oldest one if there are several. A session may only be
 * attached to an existing contact, or a visitor merged into one, through this lookup.
 */
export async function findVerifiedContact(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    verifiedExternalUserId: string;
    excludeVisitorId?: Id<"visitors">;
  }
): Promise<Doc<"visitors"> | null> {
  const candidates = await ctx.db
    .query("visitors")
    .withIndex("by_external_user_id", (q) =>
      q.eq("workspaceId", args.workspaceId).eq("externalUserId", args.verifiedExternalUserId)
    )
    .collect();

  const verifiedCandidates = candidates
    .filter(
      (candidate) =>
        candidate._id !== args.excludeVisitorId &&
        isContactOfVerifiedUser(candidate, args.verifiedExternalUserId)
    )
    .sort(compareVisitorsForCanonicalChoice);

  return verifiedCandidates[0] ?? null;
}

// Session ids the server gives the visitors it creates (inbound e-mail `email-…`, API `api-…`).
// The widget refuses them at boot (#264).
export const SERVER_VISITOR_SESSION_ID_PATTERN = /^(email|api)-/;

/**
 * Session id of a visitor created by the server (#269): the prefix and 128 random bits, never
 * the e-mail or the workspace, so that it cannot be guessed.
 */
export function generateServerVisitorSessionId(prefix: "email" | "api"): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}-${hex}`;
}

/**
 * Whether the e-mail of a visitor can be trusted to receive inbound e-mail (#269): it was set by
 * the inbound e-mail channel or the API, not typed in a widget. A verified identity is not enough:
 * the identity verification HMAC signs the user id only, never the e-mail.
 */
export function hasTrustedEmail(visitor: Doc<"visitors">): boolean {
  if (!visitor.email) {
    return false;
  }
  if (visitor.emailProvenance) {
    return visitor.emailProvenance.email === visitor.email;
  }
  // Visitors created before #269 have no provenance: only those the inbound e-mail channel or the
  // API created are trusted. Their session id still says so (a widget session replaces it).
  return SERVER_VISITOR_SESSION_ID_PATTERN.test(visitor.sessionId);
}

/**
 * Preserves trusted e-mail provenance when merging two contacts sharing an address (#425): if
 * either contact's e-mail was trusted, the merged contact keeps a trusted provenance matching
 * the normalized address so future inbound e-mails attach to it.
 */
export function resolveMergedEmailProvenance(
  target: Doc<"visitors">,
  source: Doc<"visitors">,
  normalizedEmail: string
): Doc<"visitors">["emailProvenance"] {
  const targetTrusted = hasTrustedEmail(target);
  const sourceTrusted = hasTrustedEmail(source);
  if (!targetTrusted && !sourceTrusted) {
    return undefined;
  }

  let provenanceSource: "email" | "api" = "email";
  if (targetTrusted && target.emailProvenance && target.emailProvenance.email === target.email) {
    provenanceSource = target.emailProvenance.source;
  } else if (
    sourceTrusted &&
    source.emailProvenance &&
    source.emailProvenance.email === source.email
  ) {
    provenanceSource = source.emailProvenance.source;
  } else if (
    (targetTrusted && target.sessionId.startsWith("api-")) ||
    (sourceTrusted && source.sessionId.startsWith("api-"))
  ) {
    provenanceSource = "api";
  }

  return { email: normalizedEmail, source: provenanceSource };
}

export async function reassignVisitorLinksBeforeDeletion(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    sourceVisitorId: Id<"visitors">;
    targetVisitorId: Id<"visitors">;
    now: number;
  }
): Promise<VisitorMergeTransferSummary> {
  let reassignedConversations = 0;
  let reassignedTickets = 0;
  let reassignedSessions = 0;
  let migratedPushTokens = 0;
  let reassignedEvents = 0;

  const conversations = await ctx.db
    .query("conversations")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const conversation of conversations) {
    if (conversation.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(conversation._id, {
      visitorId: args.targetVisitorId,
    });
    reassignedConversations += 1;
  }

  const tickets = await ctx.db
    .query("tickets")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const ticket of tickets) {
    if (ticket.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(ticket._id, {
      visitorId: args.targetVisitorId,
    });
    reassignedTickets += 1;
  }

  const sessions = await ctx.db
    .query("widgetSessions")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const session of sessions) {
    if (session.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(session._id, {
      visitorId: args.targetVisitorId,
    });
    reassignedSessions += 1;
  }

  const targetPushTokens = await ctx.db
    .query("visitorPushTokens")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.targetVisitorId))
    .collect();
  const targetPushTokenByToken = new Map(targetPushTokens.map((token) => [token.token, token]));

  const sourcePushTokens = await ctx.db
    .query("visitorPushTokens")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const sourceToken of sourcePushTokens) {
    const targetToken = targetPushTokenByToken.get(sourceToken.token);
    if (targetToken) {
      const shouldEnableTarget =
        sourceToken.notificationsEnabled === true && targetToken.notificationsEnabled === false;
      if (shouldEnableTarget || targetToken.workspaceId !== args.workspaceId) {
        await ctx.db.patch(targetToken._id, {
          ...(shouldEnableTarget ? { notificationsEnabled: true } : {}),
          ...(targetToken.workspaceId !== args.workspaceId
            ? { workspaceId: args.workspaceId }
            : {}),
          updatedAt: args.now,
        });
      }
      await ctx.db.delete(sourceToken._id);
      continue;
    }

    await ctx.db.patch(sourceToken._id, {
      visitorId: args.targetVisitorId,
      workspaceId: args.workspaceId,
      updatedAt: args.now,
    });
    migratedPushTokens += 1;
    targetPushTokenByToken.set(sourceToken.token, sourceToken);
  }

  const events = await ctx.db
    .query("events")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const event of events) {
    if (event.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(event._id, {
      visitorId: args.targetVisitorId,
    });
    reassignedEvents += 1;
  }

  // Leads left with the visitor agent (#252) follow their conversations, so that export and
  // deletion of the merged visitor still find them
  const leads = await ctx.db
    .query("visitorLeads")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const lead of leads) {
    if (lead.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(lead._id, { visitorId: args.targetVisitorId });
  }

  const surveyResponses = await ctx.db
    .query("surveyResponses")
    .withIndex("by_visitor", (q) => q.eq("visitorId", args.sourceVisitorId))
    .collect();
  for (const response of surveyResponses) {
    if (response.workspaceId !== args.workspaceId) {
      continue;
    }
    await ctx.db.patch(response._id, { visitorId: args.targetVisitorId });
  }

  return {
    reassignedConversations,
    reassignedTickets,
    reassignedSessions,
    migratedPushTokens,
    reassignedEvents,
  };
}

function readOptionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readOptionalNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function toVisitorMergeHistoryEntry(log: Doc<"auditLogs">): VisitorMergeHistoryEntry | null {
  if (log.action !== "visitor.merged") {
    return null;
  }

  const metadata = log.metadata as Record<string, unknown> | undefined;
  const sourceVisitorId = readOptionalString(metadata?.sourceVisitorId);
  const targetVisitorId =
    readOptionalString(metadata?.targetVisitorId) ?? readOptionalString(log.resourceId);

  if (!sourceVisitorId || !targetVisitorId) {
    return null;
  }

  return {
    auditLogId: log._id,
    sourceVisitorId,
    sourceVisitorReadableId: readOptionalString(metadata?.sourceVisitorReadableId),
    targetVisitorId,
    targetVisitorReadableId: readOptionalString(metadata?.targetVisitorReadableId),
    workspaceId: String(log.workspaceId),
    mergedAt: readOptionalNumber(metadata?.mergedAt) ?? log.timestamp,
    reason: readOptionalString(metadata?.reason) ?? MERGE_REASON_EMAIL_MATCH,
    reassignedConversations: readOptionalNumber(metadata?.reassignedConversations) ?? 0,
    reassignedSessions: readOptionalNumber(metadata?.reassignedSessions) ?? 0,
    migratedPushTokens: readOptionalNumber(metadata?.migratedPushTokens) ?? 0,
    reassignedEvents: readOptionalNumber(metadata?.reassignedEvents) ?? 0,
  };
}

export { customAttributesValidator, formatReadableVisitorId };
