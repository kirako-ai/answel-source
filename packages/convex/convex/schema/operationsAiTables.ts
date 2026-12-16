import { defineTable } from "convex/server";
import { v } from "convex/values";
import { CONTENT_EMBEDDING_INDEX_DIMENSIONS } from "../lib/embeddingModels";

export const operationsAiTables = {
  aiAgentSettings: defineTable({
    workspaceId: v.id("workspaces"),
    enabled: v.boolean(),
    knowledgeSources: v.array(
      v.union(v.literal("articles"), v.literal("internalArticles"), v.literal("snippets"))
    ),
    confidenceThreshold: v.number(),
    personality: v.optional(v.string()),
    handoffMessage: v.optional(v.string()),
    workingHours: v.optional(
      v.object({
        start: v.string(),
        end: v.string(),
        timezone: v.string(),
      })
    ),
    model: v.string(),
    suggestionsEnabled: v.optional(v.boolean()),
    // Automatic translation of conversations (#69): on unless turned off, into the team language
    translationEnabled: v.optional(v.boolean()),
    teamLanguage: v.optional(v.string()),
    embeddingModel: v.optional(v.string()),
    lastConfigError: v.optional(
      v.object({
        code: v.string(),
        message: v.string(),
        provider: v.optional(v.string()),
        model: v.optional(v.string()),
        detectedAt: v.number(),
      })
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  contentEmbeddings: defineTable({
    workspaceId: v.id("workspaces"),
    contentType: v.union(v.literal("article"), v.literal("internalArticle"), v.literal("snippet")),
    contentId: v.string(),
    embedding: v.array(v.float64()),
    textHash: v.string(),
    title: v.string(),
    snippet: v.string(),
    // Language of an article translation (#189). Missing for the article as written, in the
    // workspace's default help center language, and for snippets.
    language: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_content", ["contentType", "contentId"])
    .index("by_workspace", ["workspaceId"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: CONTENT_EMBEDDING_INDEX_DIMENSIONS,
      filterFields: ["workspaceId", "contentType"],
    }),

  suggestionFeedback: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    conversationId: v.id("conversations"),
    contentType: v.union(v.literal("article"), v.literal("internalArticle"), v.literal("snippet")),
    contentId: v.string(),
    embeddingModel: v.optional(v.string()),
    action: v.union(v.literal("used"), v.literal("dismissed")),
    createdAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_created_at", ["workspaceId", "createdAt"])
    .index("by_user", ["userId"])
    .index("by_conversation", ["conversationId"])
    .index("by_content", ["contentType", "contentId"]),

  // AI replies sent to visitors, counted per workspace and per usage period (#44). A period
  // is one month, anchored on the subscription (or trial) dates, even on a yearly plan.
  aiUsagePeriods: defineTable({
    workspaceId: v.id("workspaces"),
    periodStart: v.number(),
    periodEnd: v.number(),
    responses: v.number(),
    // Automatic translations (#69): outside the quota, counted to follow their cost
    translations: v.optional(v.number()),
    translationInputTokens: v.optional(v.number()),
    translationOutputTokens: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_workspace_and_period_start", ["workspaceId", "periodStart"])
    // Platform admin alerts (#416): the periods running now, across workspaces
    .index("by_period_end", ["periodEnd"]),

  // Prepaid packs of AI replies used beyond the included quota (#49)
  aiReplyPacks: defineTable({
    workspaceId: v.id("workspaces"),
    packKey: v.string(),
    responses: v.number(),
    remaining: v.number(),
    purchasedAt: v.number(),
    expiresAt: v.number(),
    stripeCheckoutSessionId: v.string(),
  })
    .index("by_workspace_and_expires_at", ["workspaceId", "expiresAt"])
    .index("by_stripe_checkout_session_id", ["stripeCheckoutSessionId"]),
};
