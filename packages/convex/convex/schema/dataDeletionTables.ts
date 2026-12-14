import { defineTable } from "convex/server";
import { v } from "convex/values";

export const dataDeletionScopeValidator = v.union(
  v.literal("visitor"),
  v.literal("workspace"),
  // A member's own account, deleted from the mobile or web app (#36)
  v.literal("account")
);

export const dataDeletionReasonValidator = v.union(
  // A member deleted a visitor's data (GDPR erasure request handled by the customer)
  v.literal("visitor_request"),
  // The workspace owner deleted the workspace from its settings
  v.literal("workspace_request"),
  // 90 days of read-only mode without payment (decided 2026-12-06)
  v.literal("retention_expired"),
  // A member deleted their own account (#36)
  v.literal("account_request")
);

export const dataDeletionTables = {
  // One row per deletion (#60). The data is deleted in batches by scheduled mutations; the row
  // is kept once done, with no personal data, as the record that the deletion took place.
  dataDeletionJobs: defineTable({
    scope: dataDeletionScopeValidator,
    // Absent for an account deletion, which spans every workspace of the member
    workspaceId: v.optional(v.id("workspaces")),
    visitorId: v.optional(v.id("visitors")),
    // The deleted account, for an account deletion
    userId: v.optional(v.id("users")),
    reason: dataDeletionReasonValidator,
    requestedBy: v.optional(v.id("users")),
    requestedAt: v.number(),
    // Index of the next deletion step, and number of documents and files deleted so far
    stepIndex: v.number(),
    deletedCount: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_visitor", ["visitorId"]),
};
