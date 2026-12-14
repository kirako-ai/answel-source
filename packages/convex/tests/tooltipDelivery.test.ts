import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

/** Tooltips reach the visitor; the widget applies a "time on page" delay itself (#232). */

const modules = import.meta.glob("../convex/**/*.ts");
let t: ReturnType<typeof convexTest>;
beforeEach(() => {
  t = convexTest(schema, modules);
});

async function seed(triggers?: { type: "time_on_page"; delaySeconds: number }) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", { sessionId: "s1", workspaceId, createdAt: now });
    await ctx.db.insert("widgetSessions", {
      token: "wst_tooltip",
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });
    await ctx.db.insert("tooltips", {
      workspaceId,
      name: "Delayed",
      elementSelector: "#x",
      content: "Hello",
      triggerType: "hover",
      triggers,
      createdAt: now,
      updatedAt: now,
    } as never);
    return { workspaceId, visitorId };
  });
}

async function names(
  s: Awaited<ReturnType<typeof seed>>,
  triggerContext: { currentUrl?: string; timeOnPageSeconds?: number }
) {
  const tooltips = await t.query(api.tooltips.getAvailableTooltips, {
    workspaceId: s.workspaceId,
    visitorId: s.visitorId,
    sessionToken: "wst_tooltip",
    triggerContext,
  });
  return tooltips.map((tooltip) => tooltip.name);
}

describe("tooltip delivery to visitors", () => {
  it("returns a time on page tooltip when the widget leaves the time out of the query", async () => {
    const s = await seed({ type: "time_on_page", delaySeconds: 10 });
    expect(await names(s, { currentUrl: "http://localhost/x" })).toEqual(["Delayed"]);
  });

  it("still applies the delay when the time on page is given", async () => {
    const s = await seed({ type: "time_on_page", delaySeconds: 10 });
    expect(await names(s, { timeOnPageSeconds: 3 })).toEqual([]);
    expect(await names(s, { timeOnPageSeconds: 12 })).toEqual(["Delayed"]);
  });

  it("returns a tooltip without audience rules or triggers to a visitor", async () => {
    const s = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
      const visitorId = await ctx.db.insert("visitors", { sessionId: "s1", workspaceId, createdAt: now });
      await ctx.db.insert("widgetSessions", {
        token: "wst_tooltip",
        visitorId,
        workspaceId,
        identityVerified: false,
        expiresAt: now + 3_600_000,
        createdAt: now,
      });
      await ctx.db.insert("tooltips", {
        workspaceId,
        name: "Hint",
        elementSelector: "#x",
        content: "Hello",
        triggerType: "hover",
        createdAt: now,
        updatedAt: now,
      } as never);
      return { workspaceId, visitorId };
    });
    const tooltips = await t.query(api.tooltips.getAvailableTooltips, {
      workspaceId: s.workspaceId,
      visitorId: s.visitorId,
      sessionToken: "wst_tooltip",
      triggerContext: { currentUrl: "http://localhost/x", timeOnPageSeconds: 3 },
    });
    expect(tooltips.map((tooltip) => tooltip.name)).toEqual(["Hint"]);
  });
});
