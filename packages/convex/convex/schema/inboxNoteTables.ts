import { defineTable } from "convex/server";
import { v } from "convex/values";

export const inboxNoteTables = {
  // Internal notes in a conversation thread (#24): written by workspace members for each other,
  // never shown to the visitor. Kept apart from `messages` on purpose, so that no visitor-side
  // read of messages (widget, SDK, email, AI agent, public API) can ever return a note.
  conversationNotes: defineTable({
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    authorId: v.id("users"),
    content: v.string(),
    // Members mentioned with @ (#187), checked as workspace members when the note is added.
    // The text keeps a readable "@Name"; this list is what notifies and highlights them.
    mentionedUserIds: v.optional(v.array(v.id("users"))),
    createdAt: v.number(),
  })
    .index("by_conversation", ["conversationId"])
    // Inbox search in internal notes (#447): queried only from member-only modules
    .searchIndex("search_content", {
      searchField: "content",
      filterFields: ["workspaceId"],
    }),
};
