import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { generateUniqueHelpCenterSlug } from "../lib/helpCenterSlug";

// Gives every workspace created before #188 its public help center identifier,
// generated from the workspace name. Run until it reports "complete":
//   npx convex run migrations/backfillHelpCenterSlugs:migrate

export const migrate = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const batchSize = args.batchSize ?? 100;
    let processed = 0;
    let remaining = 0;

    for await (const workspace of ctx.db.query("workspaces")) {
      if (workspace.helpCenterSlug) {
        continue;
      }
      if (processed >= batchSize) {
        remaining += 1;
        continue;
      }
      const helpCenterSlug = await generateUniqueHelpCenterSlug(ctx.db, workspace.name);
      await ctx.db.patch(workspace._id, { helpCenterSlug });
      processed += 1;
    }

    return {
      status: remaining > 0 ? "in_progress" : "complete",
      message: `Processed ${processed} workspaces, ${remaining} remaining`,
      processed,
      remaining,
    };
  },
});
