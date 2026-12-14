import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getShallowRunAfter, notifyAssignmentRef } from "../notifications/functionRefs";
import { getWorkspaceMembership, type Role } from "../permissions";
import { createError } from "../utils/errors";
import { emitConversationAssigned } from "../webhooks/emit";

/** The member a conversation is assigned to, as the inbox shows it (#180). */
export type ConversationAssignee = {
  _id: Id<"users">;
  name: string | null;
  email: string | null;
  image: string | null;
};

export function toConversationAssignee(user: Doc<"users">): ConversationAssignee {
  return {
    _id: user._id,
    name: user.name?.trim() || null,
    email: user.email?.trim() || null,
    image: user.image ?? user.avatarUrl ?? null,
  };
}

/** A read-only member (viewer) cannot reply, so is never assigned a conversation (#180). */
export function isAssignableRole(role: Role): boolean {
  return role !== "viewer";
}

/** Load the assignees of several conversations at once, keyed by user id. */
export async function loadConversationAssignees(
  ctx: QueryCtx,
  assigneeIds: Array<Id<"users"> | undefined>
): Promise<Map<Id<"users">, ConversationAssignee>> {
  const uniqueIds = [...new Set(assigneeIds.filter((id): id is Id<"users"> => Boolean(id)))];
  const users = await Promise.all(uniqueIds.map((id) => ctx.db.get(id)));
  const assignees = new Map<Id<"users">, ConversationAssignee>();
  for (const user of users) {
    if (user) {
      assignees.set(user._id, toConversationAssignee(user));
    }
  }
  return assignees;
}

/**
 * An unassigned conversation goes to the first member who replies to it (#180). The reply is
 * their own action, so nobody is notified.
 */
export async function assignOnAgentReply(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  agentId: Id<"users">
): Promise<void> {
  if (conversation.assignedAgentId) {
    return;
  }
  // The reply paths already require `conversations.reply`, which a viewer lacks: kept as a guard
  const membership = await getWorkspaceMembership(ctx, agentId, conversation.workspaceId);
  if (!membership || !isAssignableRole(membership.role)) {
    return;
  }
  await ctx.db.patch(conversation._id, { assignedAgentId: agentId });
  await emitConversationAssigned(ctx, conversation._id, undefined, agentId);
}

/** Refuse an assignee who is not a member of the workspace, or is a viewer (#180). */
export async function assertAssignableMember(
  ctx: MutationCtx,
  agentId: Id<"users">,
  workspaceId: Id<"workspaces">
): Promise<void> {
  const membership = await getWorkspaceMembership(ctx, agentId, workspaceId);
  if (!membership) {
    throw createError("NOT_WORKSPACE_MEMBER", "The assignee is not a member of this workspace");
  }
  if (!isAssignableRole(membership.role)) {
    throw createError("ASSIGNEE_CANNOT_REPLY");
  }
}

/**
 * Assign a conversation to a member, or unassign it with no agentId. The caller checks the
 * permission and that the assignee is a member. The new assignee is notified, unless they assigned
 * it to themselves. Shared by the single and bulk assignment (#180, #186).
 */
export async function applyConversationAssignment(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  agentId: Id<"users"> | undefined,
  actorUserId: Id<"users">
): Promise<boolean> {
  if (conversation.assignedAgentId === agentId) {
    return false;
  }

  await ctx.db.patch(conversation._id, {
    assignedAgentId: agentId,
    updatedAt: Date.now(),
  });
  await emitConversationAssigned(ctx, conversation._id, conversation.assignedAgentId, agentId);

  if (agentId && agentId !== actorUserId) {
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, notifyAssignmentRef, {
      conversationId: conversation._id,
      assignedAgentId: agentId,
      actorUserId,
    });
  }
  return true;
}
