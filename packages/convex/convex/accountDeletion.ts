import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { makeFunctionReference } from "convex/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { revokeAppleRefreshToken } from "./lib/appleSignIn";
import { logAudit } from "./auditLogs";
import { revokeMemberGrants } from "./oauth";
import { scheduleSeatSync } from "./billing/seats";
import { startAccountDataDeletion, startDataDeletion } from "./dataDeletion";
import {
  removeUserContactInDb,
  scheduleWorkspaceMemberContactSync,
} from "./kirakoContactSync";
import { createError, throwNotAuthenticated } from "./utils/errors";

/**
 * Deletion of a member's own account (#36). Apple and Google require an app with accounts to
 * let the user delete theirs from the app.
 *
 * Each workspace of the account is handled by one rule (docs/decisions/2026-12-13-mobile-store-readiness.md):
 * - the member is alone in it: the workspace is deleted with the account, as from its
 *   settings (#60), after the user confirmed it in the app;
 * - other members stay and the account is the owner, or the last owner or admin: deletion is
 *   refused until the user hands the workspace over (ownership transfer, or admin role);
 * - otherwise the member leaves the workspace, as when an admin removes them.
 * Then the account row goes at once, and its sign-in methods, sessions, push tokens and
 * preferences in the background (`dataDeletion.ts`).
 */

// Memberships read per account and members read per workspace: far above any real account
const MAX_MEMBERSHIPS = 200;
const MAX_MEMBERS_PER_WORKSPACE = 1000;

export type AccountWorkspaceOutcome =
  // The member is alone: the workspace is deleted with the account
  | "delete_workspace"
  // The member leaves; the workspace and its other members stay
  | "leave"
  // The owner must transfer ownership to another member first
  | "transfer_ownership"
  // The last owner or admin must make another member an admin first
  | "promote_admin";

type ManagingRole = "owner" | "admin";

function isManagingRole(role: Doc<"workspaceMembers">["role"]): role is ManagingRole {
  return role === "owner" || role === "admin";
}

export function resolveWorkspaceOutcome(
  membership: Pick<Doc<"workspaceMembers">, "role">,
  others: Array<Pick<Doc<"workspaceMembers">, "role">>
): AccountWorkspaceOutcome {
  if (others.length === 0) {
    return "delete_workspace";
  }
  if (membership.role === "owner") {
    return "transfer_ownership";
  }
  // Workspaces created at sign-up have an admin and no owner (billing/config.ts): leaving
  // would leave nobody able to manage the members, the billing or the deletion
  if (membership.role === "admin" && !others.some((other) => isManagingRole(other.role))) {
    return "promote_admin";
  }
  return "leave";
}

type PlannedWorkspace = {
  membership: Doc<"workspaceMembers">;
  workspace: Doc<"workspaces"> | null;
  others: Array<Doc<"workspaceMembers">>;
  outcome: AccountWorkspaceOutcome;
};

async function planAccountDeletion(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">
): Promise<PlannedWorkspace[]> {
  const memberships = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_MEMBERSHIPS);
  const plan: PlannedWorkspace[] = [];
  for (const membership of memberships) {
    const workspace = await ctx.db.get(membership.workspaceId);
    const members = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", membership.workspaceId))
      .take(MAX_MEMBERS_PER_WORKSPACE);
    const others = members.filter((member) => member.userId !== userId);
    plan.push({
      membership,
      workspace,
      others,
      outcome: workspace ? resolveWorkspaceOutcome(membership, others) : "leave",
    });
  }
  return plan;
}

/**
 * The signed-in account, whether or not it belongs to a workspace (#486). The usual auth
 * wrappers (`authQuery`, `authMutation`) refuse an account without an active workspace, such as
 * an invited user who has not accepted yet or whose invitation was revoked: that account must
 * still be able to delete itself. Used only by the two account deletion functions below, which
 * act on the account's own rows and never on a workspace it does not belong to. Do not reuse it
 * for anything else.
 */
async function requireSignedInAccount(
  ctx: QueryCtx | MutationCtx
): Promise<Pick<Doc<"users">, "_id" | "email">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throwNotAuthenticated();
  }
  const user = await ctx.db.get(userId);
  if (!user) {
    throwNotAuthenticated();
  }
  return { _id: user._id, email: user.email };
}

/** What deleting the signed-in account would do, workspace by workspace, for the app to show. */
export const getDeletionPlan = query({
  args: {},
  handler: async (ctx) => {
    const account = await requireSignedInAccount(ctx);
    const plan = await planAccountDeletion(ctx, account._id);
    const workspaces = [];
    for (const item of plan) {
      if (!item.workspace) continue;
      const blocked = item.outcome === "transfer_ownership" || item.outcome === "promote_admin";
      const candidates = [];
      if (blocked) {
        for (const other of item.others) {
          const user = await ctx.db.get(other.userId);
          if (!user) continue;
          candidates.push({
            membershipId: other._id,
            userId: other.userId,
            name: user.name ?? null,
            email: user.email ?? null,
            role: other.role,
          });
        }
      }
      workspaces.push({
        workspaceId: item.workspace._id,
        name: item.workspace.name,
        role: item.membership.role,
        outcome: item.outcome,
        otherMemberCount: item.others.length,
        // Members who can take over, when the user must hand the workspace over first
        candidates,
      });
    }
    return {
      email: account.email ?? null,
      workspaces,
      canDelete: workspaces.every(
        (workspace) => workspace.outcome === "delete_workspace" || workspace.outcome === "leave"
      ),
    };
  },
});

/**
 * Delete the signed-in account. `confirmEmail` must be the account's address, typed by the
 * user. `deleteWorkspaceIds` lists the workspaces the app showed as deleted with the account:
 * the deletion is refused if the plan changed since (a member joined or left).
 */
export const deleteMyAccount = mutation({
  args: {
    confirmEmail: v.string(),
    deleteWorkspaceIds: v.array(v.id("workspaces")),
  },
  handler: async (ctx, args) => {
    const user = await requireSignedInAccount(ctx);
    const email = user.email?.trim().toLowerCase();
    if (!email || args.confirmEmail.trim().toLowerCase() !== email) {
      throw createError("INVALID_INPUT", "The email address does not match your account");
    }
    return await deleteAccount(ctx, user, email, args.deleteWorkspaceIds);
  },
});

/**
 * Deletion of an account by the operators, at the founder's request (test or abandoned
 * accounts), from the Convex CLI: `npx convex run accountDeletion:deleteAccountByEmail`.
 * Same rules as `deleteMyAccount`: `deleteWorkspaceIds` lists the workspaces the account is
 * alone in, and the deletion is refused if it does not match.
 */
export const deleteAccountByEmail = internalMutation({
  args: {
    email: v.string(),
    deleteWorkspaceIds: v.array(v.id("workspaces")),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const users = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(2);
    if (users.length === 0) {
      throw createError("NOT_FOUND", "No account with this email address");
    }
    if (users.length > 1) {
      throw createError("CONFLICT", "Several accounts have this email address");
    }
    return await deleteAccount(ctx, users[0], email, args.deleteWorkspaceIds);
  },
});

async function deleteAccount(
  ctx: MutationCtx,
  user: Pick<Doc<"users">, "_id">,
  email: string,
  deleteWorkspaceIds: Array<Id<"workspaces">>
): Promise<{ deletedWorkspaceCount: number }> {
  const plan = await planAccountDeletion(ctx, user._id);
  const blocked = plan.find(
    (item) => item.outcome === "transfer_ownership" || item.outcome === "promote_admin"
  );
  if (blocked) {
    const name = blocked.workspace?.name ?? "a workspace";
    throw createError(
      "CONFLICT",
      blocked.outcome === "transfer_ownership"
        ? `Transfer ownership of ${name} to another member before deleting your account`
        : `Make another member of ${name} an admin before deleting your account`
    );
  }
  const toDelete = plan
    .filter((item) => item.outcome === "delete_workspace")
    .map((item) => item.membership.workspaceId as string)
    .sort();
  const confirmed = [...new Set(deleteWorkspaceIds as string[])].sort();
  if (toDelete.join(",") !== confirmed.join(",")) {
    throw createError(
      "CONFLICT",
      "Your workspaces changed since you opened this screen. Review them and try again"
    );
  }

  for (const item of plan) {
    const { membership } = item;
    if (item.outcome === "delete_workspace") {
      // Deletes the membership and, with no other workspace left, nothing of the account:
      // the account row is already gone when the job reaches its members
      await startDataDeletion(ctx, {
        scope: "workspace",
        workspaceId: membership.workspaceId,
        reason: "workspace_request",
        requestedBy: user._id,
      });
      continue;
    }
    await ctx.db.delete(membership._id);
    if (!item.workspace) continue;
    await revokeMemberGrants(ctx, user._id, membership.workspaceId, user._id);
    await scheduleSeatSync(ctx, membership.workspaceId);
    await scheduleWorkspaceMemberContactSync(ctx, membership.workspaceId);
    await logAudit(ctx, {
      workspaceId: membership.workspaceId,
      actorId: user._id,
      actorType: "user",
      action: "user.removed",
      resourceType: "workspaceMember",
      resourceId: membership._id,
      metadata: {
        removedUserId: user._id,
        removedRole: membership.role,
        reason: "account_deleted",
      },
    });
  }

  // Invitations addressed to the account and legacy reset codes: they hold its address
  const invitations = await ctx.db
    .query("workspaceInvitations")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(MAX_MEMBERSHIPS);
  for (const invitation of invitations) {
    await ctx.db.delete(invitation._id);
  }
  const resetCodes = await ctx.db
    .query("otpCodes")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(MAX_MEMBERSHIPS);
  for (const resetCode of resetCodes) {
    await ctx.db.delete(resetCode._id);
  }

  await ctx.db.delete(user._id);
  await removeUserContactInDb(ctx, user._id);
  await startAccountDataDeletion(ctx, user._id);
  return { deletedWorkspaceCount: toDelete.length };
}

const REVOKE_APPLE_SIGN_IN_REF = makeFunctionReference<
  "action",
  { refreshToken: string; attempt?: number },
  null
>("accountDeletion:revokeAppleSignIn");

// Apple outages: a few tries over about half an hour, then the failure stays in the logs
const APPLE_REVOKE_MAX_ATTEMPTS = 4;
const APPLE_REVOKE_RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000];

/**
 * Revokes answel's access at Apple for a deleted account (#442). Scheduled by the data
 * deletion with the account's stored refresh token, just before the token row is deleted.
 */
export const revokeAppleSignIn = internalAction({
  args: { refreshToken: v.string(), attempt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const attempt = args.attempt ?? 1;
    const result = await revokeAppleRefreshToken(args.refreshToken);
    if (result.outcome === "revoked") {
      return null;
    }
    if (result.outcome === "retry" && attempt < APPLE_REVOKE_MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(APPLE_REVOKE_RETRY_MS[attempt - 1], REVOKE_APPLE_SIGN_IN_REF, {
        refreshToken: args.refreshToken,
        attempt: attempt + 1,
      });
      return null;
    }
    console.error(
      `Sign in with Apple revocation failed: ${result.outcome}` +
        ("status" in result && result.status ? ` (HTTP ${result.status})` : "") +
        `, attempt ${attempt}`
    );
    return null;
  },
});
