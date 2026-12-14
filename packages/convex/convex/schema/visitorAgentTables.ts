import { defineTable } from "convex/server";
import { v } from "convex/values";
import { CONTENT_EMBEDDING_INDEX_DIMENSIONS } from "../lib/embeddingModels";

// Agent for visitors who are not customers yet (#18): pre-sales answers from the help center and
// the customer's website, quick actions, lead capture and a booking link.
export const visitorQuickActionValidator = v.object({
  id: v.string(),
  label: v.string(),
  // "message" sends `message` (or the label) as the visitor's question, "contact" opens the lead
  // form, "booking" opens the booking link
  action: v.union(v.literal("message"), v.literal("contact"), v.literal("booking")),
  message: v.optional(v.string()),
});

export const visitorAgentTables = {
  visitorAgentSettings: defineTable({
    workspaceId: v.id("workspaces"),
    enabled: v.boolean(),
    // Pre-sales guidance added to the agent's prompt (offer, tone, what to push)
    instructions: v.optional(v.string()),
    quickActions: v.array(visitorQuickActionValidator),
    leadCaptureEnabled: v.boolean(),
    // Customer's scheduling page (Calendly, Cal.com...), https only (#253)
    bookingUrl: v.optional(v.string()),
    // Customer's privacy policy, linked under the lead form (#252)
    privacyPolicyUrl: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  // A website or documentation address the visitor agent reads (#250)
  websiteSources: defineTable({
    workspaceId: v.id("workspaces"),
    url: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("crawling"),
      v.literal("ready"),
      v.literal("error")
    ),
    pageCount: v.number(),
    // Start of the running or last crawl: pages and chunks of older crawls are removed
    crawlId: v.optional(v.number()),
    lastCrawledAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    // Weekly recrawl of the sources read, and restart of the crawls that died
    .index("by_status_and_last_crawled_at", ["status", "lastCrawledAt"])
    .index("by_status_and_crawl_id", ["status", "crawlId"]),

  // One page read from a source. Its text lives in `websitePageChunks`; the hash avoids
  // embedding an unchanged page again.
  websitePages: defineTable({
    workspaceId: v.id("workspaces"),
    sourceId: v.id("websiteSources"),
    url: v.string(),
    title: v.string(),
    contentHash: v.string(),
    chunkCount: v.number(),
    crawlId: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_source_and_url", ["sourceId", "url"])
    .index("by_source_and_crawl_id", ["sourceId", "crawlId"]),

  websitePageChunks: defineTable({
    workspaceId: v.id("workspaces"),
    sourceId: v.id("websiteSources"),
    pageId: v.id("websitePages"),
    url: v.string(),
    title: v.string(),
    chunkIndex: v.number(),
    content: v.string(),
    embedding: v.array(v.float64()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_page", ["pageId"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: CONTENT_EMBEDDING_INDEX_DIMENSIONS,
      filterFields: ["workspaceId"],
    }),

  // A prospect who left their details to the visitor agent (#252)
  visitorLeads: defineTable({
    workspaceId: v.id("workspaces"),
    visitorId: v.id("visitors"),
    conversationId: v.id("conversations"),
    email: v.string(),
    name: v.optional(v.string()),
    need: v.string(),
    // The visitor opened the booking link (#253)
    bookingClickedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_visitor", ["visitorId"])
    .index("by_conversation", ["conversationId"]),
};
