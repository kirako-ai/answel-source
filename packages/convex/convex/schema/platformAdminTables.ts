import { defineTable } from "convex/server";
import { v } from "convex/values";

export const platformAdminActionValidator = v.union(
  v.literal("trial.extended"),
  v.literal("ai_credits.granted"),
  v.literal("email_credits.granted"),
  v.literal("workspace.suspended"),
  v.literal("workspace.reactivated")
);

export const platformAdminTables = {
  // Every action of a Kirako platform admin (#416). Written in the same transaction as the
  // action: no entry, no action. Kept apart from the workspace `auditLogs`, which the
  // workspace's own members read and export.
  platformAuditLogs: defineTable({
    actorUserId: v.id("users"),
    // Address the admin was allowed by, at the time of the action
    actorEmail: v.string(),
    action: platformAdminActionValidator,
    workspaceId: v.id("workspaces"),
    reason: v.string(),
    // Details of the action: amounts, dates before and after
    details: v.optional(
      v.record(v.string(), v.union(v.string(), v.number(), v.boolean(), v.null()))
    ),
    createdAt: v.number(),
  })
    .index("by_created_at", ["createdAt"])
    .index("by_actor_and_created_at", ["actorUserId", "createdAt"])
    .index("by_workspace_and_created_at", ["workspaceId", "createdAt"]),
};
