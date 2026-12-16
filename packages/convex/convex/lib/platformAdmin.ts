// Kirako platform admins (#416): the people who run answel itself, not the members of a
// workspace. Identity is a verified e-mail address listed in the PLATFORM_ADMIN_EMAILS
// environment variable of the Convex deployment, checked on the server in every platform
// admin function. No workspace role grants it, and the web app only hides the menu entry.

import { getAuthUserId } from "@convex-dev/auth/server";
import type { ObjectType, PropertyValidators } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import { createError, throwNotAuthenticated, throwPermissionDenied } from "../utils/errors";

export const PLATFORM_ADMIN_EMAILS_ENV = "PLATFORM_ADMIN_EMAILS";

// Sensitive actions allowed per admin and per rolling hour
export const PLATFORM_ACTIONS_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;

export const PLATFORM_REASON_MIN_LENGTH = 5;
export const PLATFORM_REASON_MAX_LENGTH = 500;

export type PlatformAdmin = { userId: Id<"users">; email: string };

/**
 * Addresses allowed by PLATFORM_ADMIN_EMAILS, lower-cased. Separated by commas, semicolons or
 * whitespace. Empty when the variable is missing: nobody is a platform admin.
 */
export function getPlatformAdminEmails(
  raw: string | undefined = process.env[PLATFORM_ADMIN_EMAILS_ENV]
): Set<string> {
  const emails = new Set<string>();
  for (const entry of (raw ?? "").split(/[\s,;]+/)) {
    const email = entry.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      emails.add(email);
    }
  }
  return emails;
}

/** Whether a user record belongs to a platform admin: a listed address, proven by sign-in. */
export function isPlatformAdminUser(
  user: Pick<Doc<"users">, "email" | "emailVerificationTime" | "isAnonymous"> | null,
  allowed: Set<string> = getPlatformAdminEmails()
): boolean {
  if (!user?.email || user.emailVerificationTime === undefined || user.isAnonymous) {
    return false;
  }
  return allowed.has(user.email.trim().toLowerCase());
}

/** The signed-in platform admin, or `null` for anyone else (signed out included). */
export async function getPlatformAdmin(ctx: QueryCtx | MutationCtx): Promise<PlatformAdmin | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    return null;
  }
  const user = await ctx.db.get(userId);
  if (!user || !isPlatformAdminUser(user)) {
    return null;
  }
  return { userId: user._id, email: user.email!.trim().toLowerCase() };
}

/** Refuse anyone who is not a platform admin. */
export async function requirePlatformAdmin(ctx: QueryCtx | MutationCtx): Promise<PlatformAdmin> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throwNotAuthenticated();
  }
  const admin = await getPlatformAdmin(ctx);
  if (!admin) {
    throwPermissionDenied("platform admin");
  }
  return admin;
}

type PlatformArgs<ArgsValidator extends PropertyValidators> = ObjectType<ArgsValidator>;

type PlatformHandler<Ctx, ArgsValidator extends PropertyValidators, ReturnValue> = (
  ctx: Ctx & { admin: PlatformAdmin },
  args: PlatformArgs<ArgsValidator>
) => Promise<ReturnValue> | ReturnValue;

/** Query reserved to platform admins: the check runs before the handler, on the server. */
export function platformAdminQuery<ArgsValidator extends PropertyValidators, ReturnValue>(options: {
  args: ArgsValidator;
  handler: PlatformHandler<QueryCtx, ArgsValidator, ReturnValue>;
}) {
  return query({
    args: options.args,
    handler: async (ctx: QueryCtx, args: PlatformArgs<ArgsValidator>) => {
      const admin = await requirePlatformAdmin(ctx);
      return options.handler({ ...ctx, admin }, args);
    },
  });
}

/**
 * Mutation reserved to platform admins. Each one is a sensitive action: it is rate-limited per
 * admin and must write its entry with `logPlatformAction` (same transaction).
 */
export function platformAdminMutation<
  ArgsValidator extends PropertyValidators,
  ReturnValue,
>(options: {
  args: ArgsValidator;
  handler: PlatformHandler<MutationCtx, ArgsValidator, ReturnValue>;
}) {
  return mutation({
    args: options.args,
    handler: async (ctx: MutationCtx, args: PlatformArgs<ArgsValidator>) => {
      const admin = await requirePlatformAdmin(ctx);
      await assertPlatformActionRate(ctx, admin);
      return options.handler({ ...ctx, admin }, args);
    },
  });
}

async function assertPlatformActionRate(ctx: MutationCtx, admin: PlatformAdmin): Promise<void> {
  const since = Date.now() - HOUR_MS;
  const recent = await ctx.db
    .query("platformAuditLogs")
    .withIndex("by_actor_and_created_at", (q) =>
      q.eq("actorUserId", admin.userId).gt("createdAt", since)
    )
    .take(PLATFORM_ACTIONS_PER_HOUR);
  if (recent.length >= PLATFORM_ACTIONS_PER_HOUR) {
    throw createError(
      "RATE_LIMITED",
      `At most ${PLATFORM_ACTIONS_PER_HOUR} platform admin actions per hour. Try again later.`
    );
  }
}

/** The reason of an action, trimmed, refused when too short or too long. */
export function normalizePlatformReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < PLATFORM_REASON_MIN_LENGTH || trimmed.length > PLATFORM_REASON_MAX_LENGTH) {
    throw createError(
      "INVALID_INPUT",
      `A reason of ${PLATFORM_REASON_MIN_LENGTH} to ${PLATFORM_REASON_MAX_LENGTH} characters is required`
    );
  }
  return trimmed;
}

/** Record a platform admin action. Fail-closed: an error aborts the action with it. */
export async function logPlatformAction(
  ctx: MutationCtx,
  admin: PlatformAdmin,
  entry: {
    action: Doc<"platformAuditLogs">["action"];
    workspaceId: Id<"workspaces">;
    reason: string;
    details?: Record<string, string | number | boolean | null>;
  }
): Promise<Id<"platformAuditLogs">> {
  return await ctx.db.insert("platformAuditLogs", {
    actorUserId: admin.userId,
    actorEmail: admin.email,
    action: entry.action,
    workspaceId: entry.workspaceId,
    reason: entry.reason,
    details: entry.details,
    createdAt: Date.now(),
  });
}
