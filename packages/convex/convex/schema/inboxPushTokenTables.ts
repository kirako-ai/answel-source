import { defineTable } from "convex/server";
import { v } from "convex/values";
import { apnsEnvironmentValidator, pushProviderValidator } from "../lib/pushProviders";

export const inboxPushTokenTables = {
  pushTokens: defineTable({
    userId: v.id("users"),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android")),
    provider: v.optional(pushProviderValidator),
    apnsEnvironment: v.optional(apnsEnvironmentValidator),
    notificationsEnabled: v.optional(v.boolean()),
    failureCount: v.optional(v.number()),
    lastFailureAt: v.optional(v.number()),
    lastFailureReason: v.optional(v.string()),
    disabledAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_token", ["token"]),

  visitorPushTokens: defineTable({
    visitorId: v.id("visitors"),
    workspaceId: v.id("workspaces"),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android")),
    provider: v.optional(pushProviderValidator),
    apnsEnvironment: v.optional(apnsEnvironmentValidator),
    deviceId: v.optional(v.string()),
    notificationsEnabled: v.optional(v.boolean()),
    failureCount: v.optional(v.number()),
    lastFailureAt: v.optional(v.number()),
    lastFailureReason: v.optional(v.string()),
    disabledAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_visitor", ["visitorId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_updated_at", ["workspaceId", "updatedAt"])
    .index("by_token", ["token"]),

  // Per-workspace credentials for direct native push delivery (FCM HTTP v1 and APNs HTTP/2, #311).
  // Ciphertexts are encrypted at rest with AES-256-GCM and never returned to the browser.
  workspacePushCredentials: defineTable({
    workspaceId: v.id("workspaces"),
    fcmEncryptedCredentials: v.optional(v.string()),
    fcmConfiguredAt: v.optional(v.number()),
    apnsEncryptedCredentials: v.optional(v.string()),
    apnsConfiguredAt: v.optional(v.number()),
    apnsDefaultEnvironment: v.optional(apnsEnvironmentValidator),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),
};
