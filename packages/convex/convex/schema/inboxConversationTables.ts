import { defineTable } from "convex/server";
import { v } from "convex/values";
import { supportAttachmentIdArrayValidator } from "../supportAttachmentTypes";
import { customAttributesValidator } from "../validators";

export const inboxConversationTables = {
  visitors: defineTable({
    sessionId: v.string(),
    userId: v.optional(v.id("users")),
    workspaceId: v.id("workspaces"),
    readableId: v.optional(v.string()),
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    externalUserId: v.optional(v.string()),
    location: v.optional(
      v.object({
        city: v.optional(v.string()),
        region: v.optional(v.string()),
        country: v.optional(v.string()),
        countryCode: v.optional(v.string()),
      })
    ),
    device: v.optional(
      v.object({
        browser: v.optional(v.string()),
        os: v.optional(v.string()),
        deviceType: v.optional(v.string()),
        platform: v.optional(v.string()),
      })
    ),
    referrer: v.optional(v.string()),
    currentUrl: v.optional(v.string()),
    customAttributes: v.optional(customAttributesValidator),
    firstSeenAt: v.optional(v.number()),
    lastSeenAt: v.optional(v.number()),
    createdAt: v.number(),
    identityVerified: v.optional(v.boolean()),
    identityVerifiedAt: v.optional(v.number()),
    // Trusted source of the e-mail (#269): the inbound e-mail channel or the API. Only valid while
    // `email` still equals `emailProvenance.email`: any other write of the e-mail drops the trust.
    emailProvenance: v.optional(
      v.object({
        email: v.string(),
        source: v.union(v.literal("email"), v.literal("api")),
      })
    ),
    // Language the widget speaks to this visitor ("en", "fr", "es", "de"), decision of 2026-12-11.
    language: v.optional(v.string()),
  })
    .index("by_session", ["sessionId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_last_seen", ["workspaceId", "lastSeenAt"])
    .index("by_workspace_readable_id", ["workspaceId", "readableId"])
    .index("by_email", ["workspaceId", "email"])
    .index("by_external_user_id", ["workspaceId", "externalUserId"])
    .searchIndex("search_visitors", {
      searchField: "name",
      filterFields: ["workspaceId"],
    })
    // Inbox search by contact e-mail (#185)
    .searchIndex("search_visitors_email", {
      searchField: "email",
      filterFields: ["workspaceId"],
    }),

  widgetSessions: defineTable({
    token: v.string(),
    visitorId: v.id("visitors"),
    workspaceId: v.id("workspaces"),
    identityVerified: v.boolean(),
    clientType: v.optional(v.string()),
    clientVersion: v.optional(v.string()),
    clientIdentifier: v.optional(v.string()),
    origin: v.optional(v.string()),
    currentUrl: v.optional(v.string()),
    devicePlatform: v.optional(v.string()),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_visitor", ["visitorId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_expires", ["expiresAt"]),

  conversations: defineTable({
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    userId: v.optional(v.id("users")),
    assignedAgentId: v.optional(v.id("users")),
    status: v.union(v.literal("open"), v.literal("closed"), v.literal("snoozed")),
    channel: v.optional(v.union(v.literal("chat"), v.literal("email"))),
    subject: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastMessageAt: v.optional(v.number()),
    unreadByAgent: v.optional(v.number()),
    unreadByVisitor: v.optional(v.number()),
    firstResponseAt: v.optional(v.number()),
    resolvedAt: v.optional(v.number()),
    csatCompletedAt: v.optional(v.number()),
    csatResponseId: v.optional(v.id("csatResponses")),
    aiWorkflowState: v.optional(
      v.union(v.literal("none"), v.literal("ai_handled"), v.literal("handoff"))
    ),
    aiTurnSequence: v.optional(v.number()),
    aiHandoffReason: v.optional(v.string()),
    aiLastConfidence: v.optional(v.number()),
    aiLastResponseAt: v.optional(v.number()),
    // Language detected in the visitor's latest message, for translating replies (#69)
    visitorLanguage: v.optional(v.string()),
    // When a snoozed conversation reopens on its own; cleared on any other status
    snoozedUntil: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_visitor", ["visitorId"])
    .index("by_status", ["workspaceId", "status"])
    // Snoozed conversations due to reopen, read by the cron across workspaces
    .index("by_status_snoozed_until", ["status", "snoozedUntil"])
    .index("by_last_message", ["workspaceId", "lastMessageAt"])
    .index("by_channel", ["workspaceId", "channel"])
    .index("by_workspace_ai_state", ["workspaceId", "aiWorkflowState"])
    .index("by_workspace_ai_state_status", ["workspaceId", "aiWorkflowState", "status"])
    // Inbox views "Mine" and "Unassigned" (#180)
    .index("by_workspace_assignee_status", ["workspaceId", "assignedAgentId", "status"])
    // A member's conversations by creation date (public API, #33)
    .index("by_workspace_id_and_assigned_agent_id", ["workspaceId", "assignedAgentId"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    // Workspace of the conversation, copied so the inbox search can filter on it (#185).
    // Optional for rows written before; migrations/backfillMessageWorkspaceId fills them.
    workspaceId: v.optional(v.id("workspaces")),
    senderId: v.string(),
    senderType: v.union(
      v.literal("user"),
      v.literal("visitor"),
      v.literal("agent"),
      v.literal("bot")
    ),
    content: v.string(),
    channel: v.optional(v.union(v.literal("chat"), v.literal("email"))),
    emailMetadata: v.optional(
      v.object({
        subject: v.optional(v.string()),
        from: v.optional(v.string()),
        to: v.optional(v.array(v.string())),
        cc: v.optional(v.array(v.string())),
        bcc: v.optional(v.array(v.string())),
        messageId: v.optional(v.string()),
        inReplyTo: v.optional(v.string()),
        references: v.optional(v.array(v.string())),
        attachments: v.optional(
          v.array(
            v.object({
              filename: v.string(),
              contentType: v.string(),
              size: v.number(),
              storageId: v.optional(v.id("_storage")),
              url: v.optional(v.string()),
            })
          )
        ),
      })
    ),
    deliveryStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("bounced"),
        v.literal("failed")
      )
    ),
    attachmentIds: v.optional(supportAttachmentIdArrayValidator),
    // Automatic translation (#69). A visitor message keeps its words in `content` and the
    // team's version here; a team reply keeps the team's words in `content` and the version
    // sent to the visitor here. A reply stays `pending`, hidden from the visitor, until
    // translated; `failed` means the original was sent.
    translation: v.optional(
      v.object({
        text: v.string(),
        sourceLanguage: v.string(),
        targetLanguage: v.string(),
      })
    ),
    translationStatus: v.optional(v.union(v.literal("pending"), v.literal("failed"))),
    createdAt: v.number(),
  })
    .index("by_conversation", ["conversationId"])
    .index("by_email_message_id", ["emailMetadata.messageId"])
    // Inbox search in message content (#185)
    .searchIndex("search_content", {
      searchField: "content",
      filterFields: ["workspaceId"],
    }),

  // Search index of translated message texts (#447). Kept in its own table so only translated
  // messages are indexed and every row carries a string `text`.
  messageTranslations: defineTable({
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    messageId: v.id("messages"),
    text: v.string(),
    createdAt: v.number(),
  })
    .index("by_message", ["messageId"])
    .index("by_conversation", ["conversationId"])
    .index("by_workspace", ["workspaceId"])
    .searchIndex("search_text", {
      searchField: "text",
      filterFields: ["workspaceId"],
    }),
};
