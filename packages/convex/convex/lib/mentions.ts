import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getWorkspaceMembership } from "../permissions";
import { createError } from "../utils/errors";
import { getShallowRunAfter, notifyMentionRef } from "../notifications/functionRefs";

/**
 * Mentions of teammates in internal notes (#187). The note keeps a readable "@Name" in its text
 * and the list of mentioned members, checked here as members of the workspace. Only internal
 * notes carry mentions: a reply the visitor can read never does.
 */

export const MAX_MENTIONS_PER_NOTE = 20;

/** A mentioned member, as the thread shows them. */
export type NoteMention = {
  userId: Id<"users">;
  name: string;
};

/**
 * Deduplicate the mentioned ids and check each one is a member of the workspace. Throws when one
 * is not, so a note never names someone outside the workspace.
 */
export async function validateMentionedUserIds(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  mentionedUserIds: readonly Id<"users">[] | undefined
): Promise<Id<"users">[]> {
  const uniqueIds = [...new Set(mentionedUserIds ?? [])];
  if (uniqueIds.length > MAX_MENTIONS_PER_NOTE) {
    throw createError(
      "INVALID_INPUT",
      `A note can mention at most ${MAX_MENTIONS_PER_NOTE} teammates`
    );
  }
  for (const userId of uniqueIds) {
    const membership = await getWorkspaceMembership(ctx, userId, workspaceId);
    if (!membership) {
      throw createError(
        "NOT_WORKSPACE_MEMBER",
        "A mentioned teammate is not a member of this workspace"
      );
    }
  }
  return uniqueIds;
}

export function memberDisplayName(
  user: { name?: string | null; email?: string | null } | null
): string {
  return user?.name?.trim() || user?.email?.trim() || "Former member";
}

/** The names of the members mentioned across several notes, loaded once each. */
export async function loadMentionNames(
  ctx: QueryCtx,
  mentionedUserIds: ReadonlyArray<readonly Id<"users">[] | undefined>
): Promise<Map<Id<"users">, string>> {
  const names = new Map<Id<"users">, string>();
  const uniqueIds = [...new Set(mentionedUserIds.flatMap((ids) => ids ?? []))];
  const users = await Promise.all(uniqueIds.map((userId) => ctx.db.get(userId)));
  uniqueIds.forEach((userId, index) => names.set(userId, memberDisplayName(users[index])));
  return names;
}

export function toNoteMentions(
  mentionedUserIds: readonly Id<"users">[] | undefined,
  names: Map<Id<"users">, string>
): NoteMention[] {
  return (mentionedUserIds ?? []).map((userId) => ({
    userId,
    name: names.get(userId) ?? "Former member",
  }));
}

/** Notify each mentioned member except the author, per their own notification settings. */
export async function scheduleMentionNotifications(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    authorUserId: Id<"users">;
    mentionedUserIds: readonly Id<"users">[];
    sourceKey: string;
    content: string;
    conversationId?: Id<"conversations">;
    ticketId?: Id<"tickets">;
  }
): Promise<void> {
  const recipientUserIds = args.mentionedUserIds.filter((userId) => userId !== args.authorUserId);
  if (recipientUserIds.length === 0) {
    return;
  }
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, notifyMentionRef, {
    workspaceId: args.workspaceId,
    actorUserId: args.authorUserId,
    recipientUserIds,
    sourceKey: args.sourceKey,
    content: args.content,
    ...(args.conversationId ? { conversationId: args.conversationId } : {}),
    ...(args.ticketId ? { ticketId: args.ticketId } : {}),
  });
}
