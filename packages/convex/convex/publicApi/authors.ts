// Who the public API acts as (#33, decision of 2026-12-13). A key belongs to its workspace,
// not to its creator: it keeps working when the creator leaves. The API acts as the creator
// while still a member, else as the workspace owner. A reply, note or comment is signed by the
// member given in `authorId`, by default that same member.

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { memberHasPermission, type Role } from "../permissions";
import { apiError } from "./errors";
import { requireMember, type ApiCallContext } from "./route";

type Reader = Pick<QueryCtx, "db">;

async function membershipOf(
  ctx: Reader,
  userId: Id<"users">,
  workspaceId: Id<"workspaces">
): Promise<Doc<"workspaceMembers"> | null> {
  return await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user_workspace", (q) => q.eq("userId", userId).eq("workspaceId", workspaceId))
    .first();
}

/** The member the API acts as for a key: its creator while a member, else the owner. */
export async function resolveActingMember(
  ctx: Reader,
  key: Pick<Doc<"apiKeys">, "createdBy" | "workspaceId">
): Promise<Id<"users"> | null> {
  if (await membershipOf(ctx, key.createdBy, key.workspaceId)) {
    return key.createdBy;
  }
  for await (const member of ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", key.workspaceId))) {
    if (member.role === "owner") {
      return member.userId;
    }
  }
  return null;
}

/**
 * The member who signs a reply, note or comment: `authorId` when given, else the member the
 * API acts as. Must be allowed to reply in the app: a read-only member (viewer) cannot.
 */
export async function resolveAuthor(
  ctx: QueryCtx | MutationCtx,
  api: ApiCallContext,
  authorId: string | undefined
): Promise<Id<"users">> {
  let userId: Id<"users">;
  let membership: Doc<"workspaceMembers"> | null;
  if (authorId !== undefined) {
    ({ userId, membership } = await requireMember(ctx, api, authorId, "authorId"));
  } else {
    userId = api.actorId;
    membership = await membershipOf(ctx, userId, api.workspaceId);
  }
  if (
    !membership ||
    !memberHasPermission(
      { role: membership.role as Role, permissions: membership.permissions },
      "conversations.reply"
    )
  ) {
    throw apiError(
      422,
      "author_cannot_reply",
      "This member cannot reply: a read-only member cannot sign a message.",
      "authorId"
    );
  }
  return userId;
}
