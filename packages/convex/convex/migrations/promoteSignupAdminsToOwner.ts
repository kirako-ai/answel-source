import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { getPermissionsForRole } from "../permissions";

// Workspaces created at sign-up before #467 have an admin and no owner: nobody can delete
// the workspace or transfer its ownership. For each workspace without any "owner" member,
// promotes its oldest admin (smallest createdAt) to owner and changes nothing else.
// Idempotent: a workspace that has an owner is left as it is.
//
// Works one page of workspaces per call. Start without a cursor, then pass back
// `continueCursor` until `isDone` is true:
//   npx convex run migrations/promoteSignupAdminsToOwner:migrate '{}'
//   npx convex run migrations/promoteSignupAdminsToOwner:migrate '{"cursor":"<continueCursor>"}'

export const migrate = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  returns: v.object({
    fixed: v.number(),
    scanned: v.number(),
    withoutAdmin: v.number(),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("workspaces")
      .paginate({ numItems: args.batchSize ?? 100, cursor: args.cursor ?? null });

    let fixed = 0;
    let withoutAdmin = 0;
    for (const workspace of page.page) {
      const members = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
        .collect();
      if (members.some((member) => member.role === "owner")) {
        continue;
      }
      const oldestAdmin = members
        .filter((member) => member.role === "admin")
        .sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime)[0];
      if (!oldestAdmin) {
        withoutAdmin += 1;
        continue;
      }
      // Custom permissions, when set, override the role: give the owner's, as an ownership
      // transfer does (workspaceMembers.transferOwnership)
      await ctx.db.patch(oldestAdmin._id, {
        role: "owner",
        ...(oldestAdmin.permissions && oldestAdmin.permissions.length > 0
          ? { permissions: getPermissionsForRole("owner") }
          : {}),
      });
      fixed += 1;
    }

    return {
      fixed,
      scanned: page.page.length,
      withoutAdmin,
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});
