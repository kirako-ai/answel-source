import { v } from "convex/values";
import { buildSearchSnippet, tokenizeSearchText } from "@answel/types";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission } from "./permissions";
import { searchWorkspaceNotes } from "./conversationNotes";
import { enrichInboxConversations } from "./lib/inboxConversations";

/**
 * Inbox search (#185, #447): full-text search in message content, message translations,
 * internal notes (for members with `conversations.read`) and contacts (name, e-mail),
 * combined with filters on the conversation (status, assignee, channel, tag, date of the last
 * message). Results come one per conversation, with an excerpt of the best matching item.
 *
 * Order: conversations whose contact matches come first (most recent first), then those whose
 * messages, translations or internal notes match, in the relevance order of the search indexes.
 */

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_TEXT_LENGTH = 200;
// Bounded reads: messages are read with their content, which can be a long e-mail
const MESSAGE_HITS = 150;
const TRANSLATION_HITS = 150;
const NOTE_HITS = 150;
const VISITOR_HITS = 20;
const CONVERSATIONS_PER_VISITOR = 10;
// Without text, the filters scan at most this many conversations, most recent first
const FILTER_SCAN_LIMIT = 2000;

const statusValidator = v.union(v.literal("open"), v.literal("closed"), v.literal("snoozed"));

type SearchFilters = {
  status?: Doc<"conversations">["status"];
  assigneeId?: Id<"users"> | null; // null: unassigned
  channel?: "chat" | "email";
  tagConversationIds?: Set<string>;
  lastMessageFrom?: number;
  lastMessageTo?: number;
};

export type InboxSearchMatch =
  | {
      kind: "message";
      messageId: Id<"messages">;
      snippet: string;
      senderType: Doc<"messages">["senderType"];
      createdAt: number;
    }
  | {
      kind: "note";
      noteId: Id<"conversationNotes">;
      snippet: string;
      createdAt: number;
    };

function lastActivity(conversation: Doc<"conversations">): number {
  return conversation.lastMessageAt ?? conversation.createdAt;
}

function matchesFilters(
  conversation: Doc<"conversations">,
  workspaceId: Id<"workspaces">,
  filters: SearchFilters
): boolean {
  // Never trust an index alone for the workspace boundary
  if (conversation.workspaceId !== workspaceId) {
    return false;
  }
  if (filters.status && conversation.status !== filters.status) {
    return false;
  }
  if (filters.assigneeId !== undefined) {
    if ((conversation.assignedAgentId ?? null) !== filters.assigneeId) {
      return false;
    }
  }
  // A conversation without a channel is a chat
  if (filters.channel && (conversation.channel ?? "chat") !== filters.channel) {
    return false;
  }
  if (filters.tagConversationIds && !filters.tagConversationIds.has(conversation._id)) {
    return false;
  }
  const activity = lastActivity(conversation);
  if (filters.lastMessageFrom !== undefined && activity < filters.lastMessageFrom) {
    return false;
  }
  if (filters.lastMessageTo !== undefined && activity > filters.lastMessageTo) {
    return false;
  }
  return true;
}

async function loadTagConversationIds(ctx: QueryCtx, tagId: Id<"tags">): Promise<Set<string>> {
  const links = await ctx.db
    .query("conversationTags")
    .withIndex("by_tag", (q) => q.eq("tagId", tagId))
    .take(FILTER_SCAN_LIMIT);
  return new Set(links.map((link) => link.conversationId));
}

/** Conversations matching the filters only, most recent first. */
async function listFilteredConversations(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  filters: SearchFilters
): Promise<{ conversations: Doc<"conversations">[]; truncated: boolean }> {
  let scanned: Doc<"conversations">[];
  if (filters.tagConversationIds) {
    const loaded = await Promise.all(
      [...filters.tagConversationIds].map((id) => ctx.db.get(id as Id<"conversations">))
    );
    scanned = loaded.filter((c): c is Doc<"conversations"> => c !== null);
  } else if (filters.assigneeId !== undefined) {
    const assigneeId = filters.assigneeId ?? undefined;
    scanned = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_assignee_status", (q) => {
        const byAssignee = q.eq("workspaceId", workspaceId).eq("assignedAgentId", assigneeId);
        return filters.status ? byAssignee.eq("status", filters.status) : byAssignee;
      })
      .order("desc")
      .take(FILTER_SCAN_LIMIT);
  } else if (filters.status) {
    const status = filters.status;
    scanned = await ctx.db
      .query("conversations")
      .withIndex("by_status", (q) => q.eq("workspaceId", workspaceId).eq("status", status))
      .order("desc")
      .take(FILTER_SCAN_LIMIT);
  } else {
    scanned = await ctx.db
      .query("conversations")
      .withIndex("by_last_message", (q) => {
        const byWorkspace = q.eq("workspaceId", workspaceId);
        if (filters.lastMessageFrom !== undefined) {
          return byWorkspace.gte("lastMessageAt", filters.lastMessageFrom);
        }
        return byWorkspace;
      })
      .order("desc")
      .take(FILTER_SCAN_LIMIT);
  }
  const conversations = scanned
    .filter((conversation) => matchesFilters(conversation, workspaceId, filters))
    .sort((left, right) => lastActivity(right) - lastActivity(left));
  return { conversations, truncated: scanned.length >= FILTER_SCAN_LIMIT };
}

/** Visitors of the workspace whose name or e-mail matches the text. */
async function searchVisitors(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  text: string
): Promise<Id<"visitors">[]> {
  const [byName, byEmail] = await Promise.all([
    ctx.db
      .query("visitors")
      .withSearchIndex("search_visitors", (q) =>
        q.search("name", text).eq("workspaceId", workspaceId)
      )
      .take(VISITOR_HITS),
    ctx.db
      .query("visitors")
      .withSearchIndex("search_visitors_email", (q) =>
        q.search("email", text).eq("workspaceId", workspaceId)
      )
      .take(VISITOR_HITS),
  ]);
  const ids: Id<"visitors">[] = [];
  for (const visitor of [...byName, ...byEmail]) {
    if (visitor.workspaceId === workspaceId && !ids.includes(visitor._id)) {
      ids.push(visitor._id);
    }
  }
  return ids;
}

export const search = query({
  args: {
    workspaceId: v.id("workspaces"),
    text: v.optional(v.string()),
    status: v.optional(statusValidator),
    // "me", "unassigned" or a member's id
    assignee: v.optional(v.union(v.literal("me"), v.literal("unassigned"), v.id("users"))),
    channel: v.optional(v.union(v.literal("chat"), v.literal("email"))),
    tagId: v.optional(v.id("tags")),
    // Date of the last message, in milliseconds
    lastMessageFrom: v.optional(v.number()),
    lastMessageTo: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const empty = { conversations: [], terms: [] as string[], truncated: false };
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return empty;
    }
    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "conversations.read");
    if (!canRead) {
      return empty;
    }

    return await searchInbox(ctx, args.workspaceId, user._id, args);
  },
});

export type InboxSearchArgs = {
  text?: string;
  status?: Doc<"conversations">["status"];
  // "me", "unassigned" or a member's id
  assignee?: "me" | "unassigned" | Id<"users">;
  channel?: "chat" | "email";
  tagId?: Id<"tags">;
  lastMessageFrom?: number;
  lastMessageTo?: number;
  limit?: number;
};

/**
 * The inbox search for a member allowed to read the conversations. Shared by `search` and the
 * public API (#33): `currentUserId` is who "me" means.
 */
export async function searchInbox(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  currentUserId: Id<"users">,
  args: InboxSearchArgs
) {
  const empty = { conversations: [], terms: [] as string[], truncated: false };
  const limit = Math.min(Math.max(Math.floor(args.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const text = (args.text ?? "").trim().slice(0, MAX_TEXT_LENGTH);
  const terms = tokenizeSearchText(text);

  if (args.tagId) {
    const tag = await ctx.db.get(args.tagId);
    if (!tag || tag.workspaceId !== workspaceId) {
      return { ...empty, terms };
    }
  }

  const filters: SearchFilters = {
    status: args.status,
    assigneeId:
      args.assignee === undefined
        ? undefined
        : args.assignee === "me"
          ? currentUserId
          : args.assignee === "unassigned"
            ? null
            : args.assignee,
    channel: args.channel,
    tagConversationIds: args.tagId ? await loadTagConversationIds(ctx, args.tagId) : undefined,
    lastMessageFrom: args.lastMessageFrom,
    lastMessageTo: args.lastMessageTo,
  };

  if (terms.length === 0) {
    const { conversations, truncated } = await listFilteredConversations(
      ctx,
      workspaceId,
      filters
    );
    const page = conversations.slice(0, limit);
    const enriched = await enrichInboxConversations(ctx, page);
    return {
      conversations: enriched.map((conversation) => ({
        ...conversation,
        match: null,
        matchedContact: false,
      })),
      terms,
      truncated: truncated || conversations.length > limit,
    };
  }

  const searchText = terms.join(" ");
  const [messageHits, translationHits, noteHits, visitorIds] = await Promise.all([
    ctx.db
      .query("messages")
      .withSearchIndex("search_content", (q) =>
        q.search("content", searchText).eq("workspaceId", workspaceId)
      )
      .take(MESSAGE_HITS),
    ctx.db
      .query("messageTranslations")
      .withSearchIndex("search_text", (q) =>
        q.search("text", searchText).eq("workspaceId", workspaceId)
      )
      .take(TRANSLATION_HITS),
    searchWorkspaceNotes(ctx, workspaceId, searchText, NOTE_HITS),
    searchVisitors(ctx, workspaceId, searchText),
  ]);

  // Best matching message, translation or internal note per conversation, in relevance order
  const bestMatchByConversation = new Map<string, InboxSearchMatch>();
  for (const message of messageHits) {
    if (message.workspaceId !== workspaceId) {
      continue;
    }
    if (!bestMatchByConversation.has(message.conversationId)) {
      bestMatchByConversation.set(message.conversationId, {
        kind: "message",
        messageId: message._id,
        snippet: buildSearchSnippet(message.content, terms),
        senderType: message.senderType,
        createdAt: message.createdAt,
      });
    }
  }

  const winningTranslationHits: Doc<"messageTranslations">[] = [];
  const seenTranslationConversations = new Set<string>();
  for (const translationHit of translationHits) {
    if (translationHit.workspaceId !== workspaceId) {
      continue;
    }
    if (
      bestMatchByConversation.has(translationHit.conversationId) ||
      seenTranslationConversations.has(translationHit.conversationId)
    ) {
      continue;
    }
    seenTranslationConversations.add(translationHit.conversationId);
    winningTranslationHits.push(translationHit);
  }

  if (winningTranslationHits.length > 0) {
    const translatedMessages = await Promise.all(
      winningTranslationHits.map((hit) => ctx.db.get(hit.messageId))
    );
    for (let i = 0; i < winningTranslationHits.length; i += 1) {
      const hit = winningTranslationHits[i];
      const message = translatedMessages[i];
      if (!message || (message.workspaceId && message.workspaceId !== workspaceId)) {
        continue;
      }
      bestMatchByConversation.set(hit.conversationId, {
        kind: "message",
        messageId: message._id,
        snippet: buildSearchSnippet(hit.text, terms),
        senderType: message.senderType,
        createdAt: message.createdAt,
      });
    }
  }

  for (const note of noteHits) {
    if (note.workspaceId !== workspaceId) {
      continue;
    }
    if (!bestMatchByConversation.has(note.conversationId)) {
      bestMatchByConversation.set(note.conversationId, {
        kind: "note",
        noteId: note._id,
        snippet: buildSearchSnippet(note.content, terms),
        createdAt: note.createdAt,
      });
    }
  }

  const contactConversationLists = await Promise.all(
    visitorIds.map((visitorId) =>
      ctx.db
        .query("conversations")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .order("desc")
        .take(CONVERSATIONS_PER_VISITOR)
    )
  );
  const contactConversations = contactConversationLists
    .flat()
    .filter((conversation) => matchesFilters(conversation, workspaceId, filters))
    .sort((left, right) => lastActivity(right) - lastActivity(left));
  const contactConversationIds = new Set<string>(contactConversations.map((c) => c._id));

  const matchedConversations = (
    await Promise.all(
      [...bestMatchByConversation.keys()]
        .filter((id) => !contactConversationIds.has(id))
        .map((id) => ctx.db.get(id as Id<"conversations">))
    )
  ).filter(
    (conversation): conversation is Doc<"conversations"> =>
      conversation !== null && matchesFilters(conversation, workspaceId, filters)
  );

  const ordered = [...contactConversations, ...matchedConversations];
  const page = ordered.slice(0, limit);
  const enriched = await enrichInboxConversations(ctx, page);

  return {
    conversations: enriched.map((conversation) => ({
      ...conversation,
      match: bestMatchByConversation.get(conversation._id) ?? null,
      matchedContact: contactConversationIds.has(conversation._id),
    })),
    terms,
    truncated:
      ordered.length > limit ||
      messageHits.length >= MESSAGE_HITS ||
      translationHits.length >= TRANSLATION_HITS ||
      noteHits.length >= NOTE_HITS,
  };
}
