import { defineTable } from "convex/server";
import { v } from "convex/values";

// Webhooks (#34): the endpoints a workspace subscribes, the journal of its events (also read by
// GET /v1/events) and the log of what was sent to each endpoint. Events and deliveries are
// purged after 30 days by a cron.
export const webhookTables = {
  webhookEndpoints: defineTable({
    workspaceId: v.id("workspaces"),
    url: v.string(),
    description: v.optional(v.string()),
    // Event types, or ["*"] for every event
    events: v.array(v.string()),
    status: v.union(v.literal("enabled"), v.literal("disabled")),
    // "failing": disabled after 3 days of failed attempts; "manual": by a member or the API
    disabledReason: v.optional(v.union(v.literal("manual"), v.literal("failing"))),
    disabledAt: v.optional(v.number()),
    // Needed in clear to sign (HMAC). Shown once, never returned again
    secret: v.string(),
    // After a rotation, the previous secret still signs until this date
    previousSecret: v.optional(v.string()),
    previousSecretExpiresAt: v.optional(v.number()),
    // First failed attempt since the last success; cleared by a success
    failingSince: v.optional(v.number()),
    // Set while the endpoint has 1,000 pending deliveries or more: the events that follow are
    // not queued for it (delivery canceled, "queue_full"). Checked at most once a minute
    queueFullSince: v.optional(v.number()),
    backlogCheckedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  webhookEvents: defineTable({
    workspaceId: v.id("workspaces"),
    type: v.string(),
    // The `data` of the event as JSON, written once: every attempt sends the same bytes
    data: v.string(),
    // The contact whose data the event carries: its events are erased with them (#60)
    contactId: v.optional(v.id("visitors")),
    // webhook.test is sent to this endpoint only
    endpointId: v.optional(v.id("webhookEndpoints")),
    createdAt: v.number(),
  })
    .index("by_workspace_and_created_at", ["workspaceId", "createdAt"])
    .index("by_workspace_and_type_and_created_at", ["workspaceId", "type", "createdAt"])
    .index("by_contact_id", ["contactId"])
    .index("by_created_at", ["createdAt"]),

  webhookDeliveries: defineTable({
    workspaceId: v.id("workspaces"),
    endpointId: v.id("webhookEndpoints"),
    eventId: v.id("webhookEvents"),
    eventType: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("canceled")
    ),
    // 8 at most, or 1 for a delivery sent again by hand
    attempts: v.array(
      v.object({
        attemptedAt: v.number(),
        statusCode: v.optional(v.number()),
        durationMs: v.number(),
        error: v.optional(v.string()),
        // First kilobyte of the response
        responseBody: v.optional(v.string()),
      })
    ),
    // When the next attempt is due. While an attempt runs, the end of its lease: past it,
    // the attempt is taken as lost and the dispatcher goes on (webhooks/dispatcher.ts)
    nextAttemptAt: v.optional(v.number()),
    // Start of the attempt running now, if any; also the token its outcome must carry
    attemptStartedAt: v.optional(v.number()),
    // Dispatcher lane, from the workspace (DISPATCH_LANES)
    lane: v.number(),
    // Why a pending delivery was dropped: endpoint disabled or deleted, workspace read-only,
    // endpoint queue full, sent again by hand
    canceledReason: v.optional(v.string()),
    // Sent again by hand ("Resend"): a single attempt, no retries
    manual: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_endpoint_id_and_created_at", ["endpointId", "createdAt"])
    .index("by_endpoint_id_and_status_and_created_at", ["endpointId", "status", "createdAt"])
    .index("by_endpoint_id_and_event_type_and_created_at", ["endpointId", "eventType", "createdAt"])
    .index("by_workspace_id_and_created_at", ["workspaceId", "createdAt"])
    .index("by_event_id", ["eventId"])
    .index("by_created_at", ["createdAt"])
    // The dispatcher: due deliveries lane by lane, and the attempts running
    .index("by_status_and_lane_and_next_attempt_at", ["status", "lane", "nextAttemptAt"])
    .index("by_status_and_attempt_started_at", ["status", "attemptStartedAt"]),

  // The dispatcher's single row: when its next passage is planned, so that it is planned once
  webhookDispatchState: defineTable({
    wakeAt: v.optional(v.number()),
  }),
};
