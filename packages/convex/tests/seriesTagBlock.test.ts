import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { SERIES_TAG_NO_CONVERSATION_ERROR } from "../convex/series/contracts";

/** Series Tag block execution when a contact has or lacks a conversation (#482). */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

async function seedTagSeries(tagAction: "add" | "remove" = "add", tagName = "vip") {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const userId = await ctx.db.insert("users", {
      email: "alice@example.com",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    const seriesId = await ctx.db.insert("series", {
      workspaceId,
      name: "Tag on plan upgrade",
      status: "active",
      entryTriggers: [
        {
          source: "visitor_attribute_changed",
          attributeKey: "plan",
          toValue: "pro",
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
    const tagBlockId = await ctx.db.insert("seriesBlocks", {
      seriesId,
      type: "tag",
      position: { x: 0, y: 0 },
      config: { tagAction, tagName },
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, userId, sessionId, seriesId, tagBlockId };
  });

  const admin = t.withIdentity({ subject: `${ids.userId}|${ids.sessionId}` });
  return { ...ids, admin };
}

describe("series tag block execution", () => {
  it("marks progress failed with an explicit reason when the contact has no conversation", async () => {
    const { workspaceId, seriesId, tagBlockId, admin } = await seedTagSeries("add", "vip");

    const visitorId = await t.run(async (ctx) => {
      const now = Date.now();
      return await ctx.db.insert("visitors", {
        sessionId: "sess-no-conv",
        workspaceId,
        customAttributes: { plan: "pro" },
        createdAt: now,
      });
    });

    const evalResult = await t.mutation(internal.series.evaluateEnrollmentForVisitor, {
      workspaceId,
      visitorId,
      triggerContext: {
        source: "visitor_attribute_changed",
        attributeKey: "plan",
        toValue: "pro",
      },
    });
    expect(evalResult.entered).toBe(1);

    const progress = await t.query(internal.series.getProgress, { seriesId, visitorId });
    expect(progress?.status).toBe("failed");
    expect(progress?.lastExecutionError).toBe(SERIES_TAG_NO_CONVERSATION_ERROR);
    expect(progress?.completedAt).toBeUndefined();
    expect(progress?.failedAt).toBeDefined();
    expect(progress?.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          blockId: tagBlockId,
          action: "failed",
          result: expect.objectContaining({
            reason: "no_conversation",
            error: SERIES_TAG_NO_CONVERSATION_ERROR,
          }),
        }),
      ])
    );

    const stats = await admin.query(api.series.getStats, { id: seriesId });
    expect(stats.total).toBe(1);
    expect(stats.completed).toBe(0);
    expect(stats.failed).toBe(1);
    expect(stats.failureReasons).toEqual([
      { reason: SERIES_TAG_NO_CONVERSATION_ERROR, count: 1 },
    ]);

    const telemetry = await admin.query(api.series.getTelemetry, { id: seriesId });
    expect(telemetry.totals.failed).toBe(1);
    expect(telemetry.totals.completed).toBe(0);
    expect(telemetry.blocks[0]?.lastResult).toEqual({
      status: "failed",
      reason: "no_conversation",
      error: SERIES_TAG_NO_CONVERSATION_ERROR,
    });

    // No orphan tag created when there was no conversation to tag
    const workspaceTags = await t.run(async (ctx) =>
      ctx.db
        .query("tags")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect()
    );
    expect(workspaceTags).toHaveLength(0);
  });

  it("tags the contact's latest conversation and completes when a conversation exists", async () => {
    const { workspaceId, seriesId, admin } = await seedTagSeries("add", "vip");

    const { visitorId, latestConversationId } = await t.run(async (ctx) => {
      const now = Date.now();
      const vId = await ctx.db.insert("visitors", {
        sessionId: "sess-with-conv",
        workspaceId,
        customAttributes: { plan: "pro" },
        createdAt: now,
      });
      await ctx.db.insert("conversations", {
        workspaceId,
        visitorId: vId,
        status: "closed",
        createdAt: now - 10_000,
        updatedAt: now - 10_000,
      });
      const latestId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId: vId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      return { visitorId: vId, latestConversationId: latestId };
    });

    const evalResult = await t.mutation(internal.series.evaluateEnrollmentForVisitor, {
      workspaceId,
      visitorId,
      triggerContext: {
        source: "visitor_attribute_changed",
        attributeKey: "plan",
        toValue: "pro",
      },
    });
    expect(evalResult.entered).toBe(1);

    const progress = await t.query(internal.series.getProgress, { seriesId, visitorId });
    expect(progress?.status).toBe("completed");
    expect(progress?.lastExecutionError).toBeUndefined();

    const stats = await admin.query(api.series.getStats, { id: seriesId });
    expect(stats.completed).toBe(1);
    expect(stats.failed).toBe(0);
    expect(stats.failureReasons).toEqual([]);

    const conversationTags = await t.run(async (ctx) =>
      ctx.db
        .query("conversationTags")
        .withIndex("by_conversation", (q) => q.eq("conversationId", latestConversationId))
        .collect()
    );
    expect(conversationTags).toHaveLength(1);
  });
});
