"use client";

import type { Id } from "@answel/convex/dataModel";
import type { SupportAttachmentDescriptor } from "@answel/web-shared";

export type InboxAiWorkflowFilter = "all" | "ai_handled" | "handoff";
export type InboxCompactPanel = "ai-review" | "suggestions" | null;
// Inbox views by assignee (#180)
export type InboxAssigneeView = "all" | "mine" | "unassigned";

// The member a conversation is assigned to (#180)
export interface InboxAssignee {
  _id: Id<"users">;
  name: string | null;
  email: string | null;
  image: string | null;
}

export interface InboxWorkspaceMember {
  userId: Id<"users">;
  name?: string;
  email?: string;
  role?: "owner" | "admin" | "agent" | "viewer";
}

export interface InboxConversation {
  _id: Id<"conversations">;
  createdAt: number;
  lastMessageAt?: number;
  unreadByAgent?: number;
  status: "open" | "closed" | "snoozed";
  // When a snoozed conversation reopens on its own
  snoozedUntil?: number;
  channel?: "chat" | "email";
  subject?: string;
  visitorId?: Id<"visitors">;
  assignedAgentId?: Id<"users">;
  assignee?: InboxAssignee | null;
  visitor?: {
    name?: string;
    email?: string;
    readableId?: string;
    identityVerified?: boolean;
  } | null;
  aiWorkflow?: {
    state?: "none" | "ai_handled" | "handoff";
    handoffReason?: string | null;
  } | null;
  lastMessage?: {
    _id: string;
    content: string;
    createdAt?: number;
    senderType?: "agent" | "visitor" | "bot";
    translation?: { text: string } | null;
  } | null;
  // Tags applied to this conversation (#478)
  tags?: InboxTag[];
  // Set on inbox search results (#185)
  match?: InboxSearchMatch | null;
  matchedContact?: boolean;
}

// The message, translation or internal note of a conversation that matches an inbox search (#185, #447)
export interface InboxSearchMatch {
  kind?: "message" | "note";
  messageId?: Id<"messages">;
  noteId?: Id<"conversationNotes">;
  snippet: string;
  senderType?: "user" | "visitor" | "agent" | "bot";
  createdAt: number;
}

export interface InboxSearchResult {
  conversations: InboxConversation[];
  terms: string[];
  truncated: boolean;
}

export type InboxSearchAssigneeFilter = "any" | "me" | "unassigned" | Id<"users">;

// Inbox search filters (#185); "any" leaves a filter off
export interface InboxSearchFilters {
  status: "any" | "open" | "closed" | "snoozed";
  assignee: InboxSearchAssigneeFilter;
  channel: "any" | "chat" | "email";
  tagId: "any" | Id<"tags">;
  datePreset: "any" | "1d" | "7d" | "30d" | "90d";
}

export const EMPTY_INBOX_SEARCH_FILTERS: InboxSearchFilters = {
  status: "any",
  assignee: "any",
  channel: "any",
  tagId: "any",
  datePreset: "any",
};

export interface InboxTag {
  _id: Id<"tags">;
  name: string;
  color?: string;
}

export interface InboxMessage {
  _id: Id<"messages">;
  senderType: "agent" | "visitor" | "bot";
  content: string;
  createdAt: number;
  channel?: "chat" | "email";
  deliveryStatus?: "pending" | "sent" | "delivered" | "failed";
  emailMetadata?: {
    subject?: string;
    from?: string;
    attachments?: Array<{ filename?: string; contentType?: string }>;
  } | null;
  attachments?: SupportAttachmentDescriptor[];
  // Automatic translation (#69)
  translation?: { text: string; sourceLanguage: string; targetLanguage: string } | null;
  translationStatus?: "pending" | "failed";
}

// Internal note in a conversation thread (#24): members only, never sent to the visitor
export interface InboxNote {
  _id: Id<"conversationNotes">;
  conversationId: Id<"conversations">;
  authorId: Id<"users">;
  authorName: string;
  content: string;
  // Teammates mentioned with @ (#187)
  mentions?: Array<{ userId: Id<"users">; name: string }>;
  createdAt: number;
}

// Ticket created from a conversation (#448)
export interface InboxLinkedTicket {
  _id: Id<"tickets">;
  subject: string;
  status: "submitted" | "in_progress" | "waiting_on_customer" | "resolved";
  priority: "low" | "normal" | "high" | "urgent";
}

export type InboxComposerMode = "reply" | "note";

export interface InboxSnippet {
  _id: Id<"snippets">;
  name: string;
  content: string;
  shortcut?: string;
}

export interface InboxArticle {
  _id: Id<"articles">;
  title: string;
  slug: string;
  content: string;
}

export type InboxKnowledgeType = "article" | "internalArticle" | "snippet";

export interface InboxKnowledgeItem {
  id: string;
  type: InboxKnowledgeType;
  title: string;
  content: string;
  snippet?: string;
  slug?: string;
  tags?: string[];
}

export interface InboxAiSource {
  type: string;
  id: string;
  title: string;
  articleId?: string;
}

export interface InboxAiResponse {
  _id: Id<"aiResponses">;
  createdAt: number;
  query: string;
  response: string;
  confidence: number;
  model: string;
  provider: string;
  handedOff: boolean;
  handoffReason?: string | null;
  messageId: Id<"messages">;
  feedback?: "helpful" | "not_helpful" | null;
  sources: InboxAiSource[];
  deliveredResponseContext?: {
    response: string;
    confidence: number | null;
    sources: InboxAiSource[];
  } | null;
  generatedResponseContext?: {
    response: string;
    confidence: number;
    sources: InboxAiSource[];
  } | null;
}
