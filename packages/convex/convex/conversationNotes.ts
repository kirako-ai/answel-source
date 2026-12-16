import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import { enrichInboxConversations } from "./lib/inboxConversations";
import { createError } from "./utils/errors";
import {
  loadMentionNames,
  scheduleMentionNotifications,
  toNoteMentions,
  validateMentionedUserIds,
  type NoteMention,
} from "./lib/mentions";

/**
 * Internal notes in a conversation thread (#24). Members only: every function here requires an
 * authenticated workspace member, and nothing on the visitor side reads `conversationNotes`.
 * A note changes nothing the visitor sees (unread counts, last message, notifications).
 * A note can mention teammates with @ (#187): they are notified, the visitor never is.
 */

const MAX_NOTE_LENGTH = 10_000;
const MAX_NOTES_PER_CONVERSATION = 500;

export type ConversationNote = {
  _id: Id<"conversationNotes">;
  conversationId: Id<"conversations">;
  authorId: Id<"users">;
  authorName: string;
  content: string;
  mentions: NoteMention[];
  createdAt: number;
};

async function conversationWorkspaceId(
  ctx: QueryCtx,
  args: { conversationId: Id<"conversations"> }
): Promise<Id<"workspaces"> | null> {
  return (await ctx.db.get(args.conversationId))?.workspaceId ?? null;
}

async function noteWorkspaceId(
  ctx: QueryCtx,
  args: { id: Id<"conversationNotes"> }
): Promise<Id<"workspaces"> | null> {
  return (await ctx.db.get(args.id))?.workspaceId ?? null;
}

export const list = authQuery({
  args: { conversationId: v.id("conversations") },
  permission: "conversations.read",
  resolveWorkspaceId: conversationWorkspaceId,
  allowMissingWorkspace: true,
  handler: async (ctx, args): Promise<ConversationNote[]> => {
    // allowMissingWorkspace skips the permission check: only reached for a missing conversation
    if (!(await ctx.db.get(args.conversationId))) {
      return [];
    }
    const notes = await ctx.db
      .query("conversationNotes")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("asc")
      .take(MAX_NOTES_PER_CONVERSATION);

    const authorNames = new Map<Id<"users">, string>();
    for (const authorId of new Set(notes.map((note) => note.authorId))) {
      const author = await ctx.db.get(authorId);
      authorNames.set(authorId, author?.name?.trim() || author?.email?.trim() || "Former member");
    }
    const mentionNames = await loadMentionNames(
      ctx,
      notes.map((note) => note.mentionedUserIds)
    );

    return notes.map((note) => ({
      _id: note._id,
      conversationId: note.conversationId,
      authorId: note.authorId,
      authorName: authorNames.get(note.authorId) ?? "Former member",
      content: note.content,
      mentions: toNoteMentions(note.mentionedUserIds, mentionNames),
      createdAt: note.createdAt,
    }));
  },
});

export const add = authMutation({
  args: {
    conversationId: v.id("conversations"),
    content: v.string(),
    // Teammates mentioned with @ (#187)
    mentionedUserIds: v.optional(v.array(v.id("users"))),
  },
  permission: "conversations.reply",
  resolveWorkspaceId: conversationWorkspaceId,
  allowMissingWorkspace: true,
  handler: async (ctx, args): Promise<Id<"conversationNotes">> => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }
    return await addConversationNote(ctx, conversation, {
      authorId: ctx.user._id,
      content: args.content,
      mentionedUserIds: args.mentionedUserIds,
    });
  },
});

/**
 * Adds a note to a conversation and notifies the mentioned members. The caller checks that the
 * author may reply. Shared by `add` and the public API (#33).
 */
export async function addConversationNote(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  input: { authorId: Id<"users">; content: string; mentionedUserIds?: Id<"users">[] }
): Promise<Id<"conversationNotes">> {
  const content = input.content.trim();
  if (!content) {
    throw createError("INVALID_INPUT", "A note cannot be empty");
  }
  if (content.length > MAX_NOTE_LENGTH) {
    throw createError("INVALID_INPUT", `A note is limited to ${MAX_NOTE_LENGTH} characters`);
  }
  const mentionedUserIds = await validateMentionedUserIds(
    ctx,
    conversation.workspaceId,
    input.mentionedUserIds
  );
  const noteId = await ctx.db.insert("conversationNotes", {
    workspaceId: conversation.workspaceId,
    conversationId: conversation._id,
    authorId: input.authorId,
    content,
    ...(mentionedUserIds.length > 0 ? { mentionedUserIds } : {}),
    createdAt: Date.now(),
  });
  await scheduleMentionNotifications(ctx, {
    workspaceId: conversation.workspaceId,
    authorUserId: input.authorId,
    mentionedUserIds,
    sourceKey: noteId,
    content,
    conversationId: conversation._id,
  });
  return noteId;
}

/** A member deletes one of their own notes. */
export const remove = authMutation({
  args: { id: v.id("conversationNotes") },
  permission: "conversations.read",
  resolveWorkspaceId: noteWorkspaceId,
  allowMissingWorkspace: true,
  handler: async (ctx, args): Promise<null> => {
    const note = await ctx.db.get(args.id);
    if (!note) {
      throw createError("NOT_FOUND", "Note not found");
    }
    if (note.authorId !== ctx.user._id) {
      throw createError("PERMISSION_DENIED", "Only the author can delete a note");
    }
    await ctx.db.delete(note._id);
    return null;
  },
});

const DEFAULT_MENTIONS_LIMIT = 50;
const MAX_MENTIONS_LIMIT = 100;
const MENTIONS_CONVERSATION_SCAN = 300;

/**
 * Inbox "Mentions" view: conversations where the current member was mentioned with @ in an
 * internal note (#187), most recent mention first. Same row shape as `conversations:listForInbox`.
 *
 * Kept in this member-only module so no visitor-facing module ever queries `conversationNotes`.
 */
export const listMentionedForCurrentUser = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
  },
  permission: "conversations.read",
  deniedResult: { conversations: [], nextCursor: null },
  handler: async (ctx, args) => {
    const limit = Math.min(
      Math.max(args.limit ?? DEFAULT_MENTIONS_LIMIT, 1),
      MAX_MENTIONS_LIMIT
    );

    const recentConversations = await ctx.db
      .query("conversations")
      .withIndex("by_last_message", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(MENTIONS_CONVERSATION_SCAN);

    const lastMentionAt = new Map<string, number>();
    await Promise.all(
      recentConversations.map(async (conversation) => {
        const notes = await ctx.db
          .query("conversationNotes")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .collect();
        for (const note of notes) {
          if (note.workspaceId !== args.workspaceId) continue;
          if (!note.mentionedUserIds?.includes(ctx.user._id)) continue;
          const key = conversation._id.toString();
          lastMentionAt.set(key, Math.max(lastMentionAt.get(key) ?? 0, note.createdAt));
        }
      })
    );

    const mentioned = recentConversations
      .filter((conversation) => lastMentionAt.has(conversation._id.toString()))
      .sort(
        (left, right) =>
          (lastMentionAt.get(right._id.toString()) ?? 0) -
          (lastMentionAt.get(left._id.toString()) ?? 0)
      )
      .slice(0, limit);

    if (mentioned.length === 0) {
      return { conversations: [], nextCursor: null };
    }

    const enriched = await enrichInboxConversations(ctx, mentioned);
    return { conversations: enriched, nextCursor: null };
  },
});

/**
 * Full-text search in internal notes for a workspace (#447).
 * Kept in this member-only module; caller must already have checked `conversations.read`.
 */
export async function searchWorkspaceNotes(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  searchText: string,
  limit: number
): Promise<Doc<"conversationNotes">[]> {
  const hits = await ctx.db
    .query("conversationNotes")
    .withSearchIndex("search_content", (q) =>
      q.search("content", searchText).eq("workspaceId", workspaceId)
    )
    .take(limit);
  return hits.filter((note) => note.workspaceId === workspaceId);
}
