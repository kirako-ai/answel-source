import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Series entry triggers and rules saved by the editor (#318). */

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

const PRO_PLAN = {
  type: "group" as const,
  operator: "and" as const,
  conditions: [
    {
      type: "condition" as const,
      property: { source: "custom" as const, key: "plan" },
      operator: "equals" as const,
      value: "pro",
    },
  ],
};

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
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
    const segmentId = await ctx.db.insert("segments", {
      workspaceId,
      name: "Pro customers",
      audienceRules: PRO_PLAN,
      createdAt: now,
      updatedAt: now,
    });
    const otherSegmentId = await ctx.db.insert("segments", {
      workspaceId: otherWorkspaceId,
      name: "Elsewhere",
      audienceRules: PRO_PLAN,
      createdAt: now,
      updatedAt: now,
    });
    const seriesId = await ctx.db.insert("series", {
      workspaceId,
      name: "Onboarding",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    // One wait block: the series has a single entry block and a contact who enters waits there.
    await ctx.db.insert("seriesBlocks", {
      seriesId,
      type: "wait",
      position: { x: 0, y: 0 },
      config: { waitType: "duration", waitDuration: 1, waitUnit: "days" },
      createdAt: now,
      updatedAt: now,
    });
    const proVisitorId = await ctx.db.insert("visitors", {
      sessionId: "session_pro",
      workspaceId,
      customAttributes: { plan: "pro" },
      createdAt: now,
    });
    const freeVisitorId = await ctx.db.insert("visitors", {
      sessionId: "session_free",
      workspaceId,
      customAttributes: { plan: "free" },
      createdAt: now,
    });
    return {
      workspaceId,
      seriesId,
      segmentId,
      otherSegmentId,
      proVisitorId,
      freeVisitorId,
      userId,
      sessionId,
    };
  });
  return { ...ids, admin: t.withIdentity({ subject: `${ids.userId}|${ids.sessionId}` }) };
}

async function getSeries(seriesId: Id<"series">) {
  return await t.run(async (ctx) => await ctx.db.get(seriesId));
}

describe("series entry settings", () => {
  it("saves the triggers trimmed, empty fields left out", async () => {
    const { admin, seriesId } = await seed();

    await admin.mutation(api.series.update, {
      id: seriesId,
      entryTriggers: [
        { source: "event", eventName: " trial_started " },
        { source: "auto_event", eventName: "" },
        {
          source: "visitor_attribute_changed",
          attributeKey: " plan ",
          fromValue: "",
          toValue: "pro",
        },
        { source: "visitor_state_changed", attributeKey: "email" },
      ],
    });

    expect((await getSeries(seriesId))?.entryTriggers).toEqual([
      { source: "event", eventName: "trial_started" },
      { source: "auto_event" },
      { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "pro" },
      { source: "visitor_state_changed", attributeKey: "email" },
    ]);

    // An empty list removes every trigger
    await admin.mutation(api.series.update, { id: seriesId, entryTriggers: [] });
    expect((await getSeries(seriesId))?.entryTriggers).toEqual([]);
  });

  it("refuses triggers that can never match", async () => {
    const { admin, seriesId } = await seed();

    await expect(
      admin.mutation(api.series.update, {
        id: seriesId,
        entryTriggers: [{ source: "visitor_attribute_changed", attributeKey: "  " }],
      })
    ).rejects.toThrow("Entry trigger 1: enter the attribute that changes");
    await expect(
      admin.mutation(api.series.update, {
        id: seriesId,
        entryTriggers: [
          { source: "event", eventName: "paid" },
          { source: "visitor_state_changed", attributeKey: "phone" },
        ],
      })
    ).rejects.toThrow(/Entry trigger 2: unknown contact field .*phone/);
    await expect(
      admin.mutation(api.series.update, {
        id: seriesId,
        entryTriggers: [{ source: "auto_event", eventName: "click" }],
      })
    ).rejects.toThrow(/unknown automatic event .*click/);
    await expect(
      admin.mutation(api.series.update, {
        id: seriesId,
        entryTriggers: Array.from({ length: 21 }, () => ({ source: "event" as const })),
      })
    ).rejects.toThrow("at most 20 entry triggers");
  });

  it("removes rules saved as null and keeps the others", async () => {
    const { admin, seriesId } = await seed();

    await admin.mutation(api.series.update, {
      id: seriesId,
      entryRules: PRO_PLAN,
      exitRules: PRO_PLAN,
      goalRules: PRO_PLAN,
    });
    await admin.mutation(api.series.update, { id: seriesId, entryRules: null, goalRules: null });

    const saved = await getSeries(seriesId);
    expect(saved?.entryRules).toBeUndefined();
    expect(saved?.goalRules).toBeUndefined();
    expect(saved?.exitRules).toEqual(PRO_PLAN);
  });

  it("accepts a segment of the workspace, not one of another workspace", async () => {
    const { admin, seriesId, segmentId, otherSegmentId } = await seed();

    await admin.mutation(api.series.update, { id: seriesId, entryRules: { segmentId } });
    expect((await getSeries(seriesId))?.entryRules).toEqual({ segmentId });

    await expect(
      admin.mutation(api.series.update, { id: seriesId, goalRules: { segmentId: otherSegmentId } })
    ).rejects.toThrow("Segment not found in workspace");
  });

  it("enrolls only the contacts of the segment, and nobody once the segment is deleted", async () => {
    const { seriesId, segmentId, proVisitorId, freeVisitorId } = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(seriesId, {
        status: "active",
        entryTriggers: [{ source: "event", eventName: "trial_started" }],
        entryRules: { segmentId },
      });
    });
    const trigger = { source: "event" as const, eventName: "trial_started" };

    const free = await t.mutation(internal.series.evaluateEntry, {
      seriesId,
      visitorId: freeVisitorId,
      triggerContext: trigger,
    });
    expect(free).toEqual({ entered: false, reason: "entry_rules_not_met" });

    const otherEvent = await t.mutation(internal.series.evaluateEntry, {
      seriesId,
      visitorId: proVisitorId,
      triggerContext: { source: "event", eventName: "checkout" },
    });
    expect(otherEvent).toEqual({ entered: false, reason: "entry_trigger_not_matched" });

    await t.run(async (ctx) => {
      await ctx.db.delete(segmentId);
    });
    const deletedSegment = await t.mutation(internal.series.evaluateEntry, {
      seriesId,
      visitorId: proVisitorId,
      triggerContext: trigger,
    });
    expect(deletedSegment).toEqual({ entered: false, reason: "entry_rules_not_met" });
  });

  it("enrolls a contact of the segment on the trigger", async () => {
    const { seriesId, segmentId, proVisitorId } = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(seriesId, {
        status: "active",
        entryTriggers: [
          { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "pro" },
        ],
        entryRules: { segmentId },
      });
    });

    const result = await t.mutation(internal.series.evaluateEntry, {
      seriesId,
      visitorId: proVisitorId,
      triggerContext: {
        source: "visitor_attribute_changed",
        attributeKey: "plan",
        fromValue: "free",
        toValue: "pro",
      },
    });
    expect(result.entered).toBe(true);
  });
});
