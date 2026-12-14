import { internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";

// Backfill migration for the inbox search (#185): copies the workspace of each message's
// conversation onto the messages written before `messages.workspaceId` existed. Messages
// without it are left out of the search. Runs in batches and schedules itself until done.
// Run with: npx convex run migrations/backfillMessageWorkspaceId:migrate

const DEFAULT_BATCH_SIZE = 200;

export const migrate = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const batchSize = Math.min(Math.max(args.batchSize ?? DEFAULT_BATCH_SIZE, 1), 500);
    const page = await ctx.db
      .query("messages")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    const workspaceByConversation = new Map<Id<"conversations">, Id<"workspaces"> | null>();
    let patched = 0;
    for (const message of page.page) {
      if (message.workspaceId) {
        continue;
      }
      let workspaceId = workspaceByConversation.get(message.conversationId);
      if (workspaceId === undefined) {
        const conversation = await ctx.db.get(message.conversationId);
        workspaceId = conversation?.workspaceId ?? null;
        workspaceByConversation.set(message.conversationId, workspaceId);
      }
      if (workspaceId) {
        await ctx.db.patch(message._id, { workspaceId });
        patched += 1;
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillMessageWorkspaceId.migrate, {
        cursor: page.continueCursor,
        batchSize,
      });
    }

    return {
      status: page.isDone ? "complete" : "in_progress",
      processed: page.page.length,
      patched,
    };
  },
});

export const verifyMigration = internalMutation({
  args: {},
  handler: async (ctx) => {
    let missing = 0;
    let total = 0;
    for await (const message of ctx.db.query("messages")) {
      total += 1;
      if (!message.workspaceId) {
        missing += 1;
      }
      if (total >= 10_000) {
        break;
      }
    }
    return { scanned: total, missingWorkspaceId: missing, migrationComplete: missing === 0 };
  },
});
