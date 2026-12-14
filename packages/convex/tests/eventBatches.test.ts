import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

type BatchArgs = {
  workspaceId: Id<"workspaces">;
  sessionToken: string;
  sessionId?: string;
  items: Array<{
    type: "event" | "page_view" | "screen_view" | "session_start" | "session_end";
    name?: string;
    url?: string;
    properties?: Record<string, string | number | boolean | null>;
    ageMs?: number;
  }>;
};
const TRACK_BATCH = makeFunctionReference<"mutation", BatchArgs, { accepted: number }>(
  "events:trackBatch"
);

beforeEach(() => {
  // Keeps the checklist and series jobs scheduled by the mutation from running.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

async function seedSession(expiresInMs = 60_000) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session-1",
      workspaceId,
      createdAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token: "wst_test_token",
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + expiresInMs,
      createdAt: now,
    });
    return { workspaceId, visitorId };
  });
}

async function listEvents(visitorId: Id<"visitors">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("events")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .collect()
  );
}

describe("events:trackBatch", () => {
  it("writes page views and events of one batch in order", async () => {
    const { workspaceId, visitorId } = await seedSession();

    const result = await t.mutation(TRACK_BATCH, {
      workspaceId,
      sessionToken: "wst_test_token",
      sessionId: "session-1",
      items: [
        { type: "session_start", url: "https://acme.test/", ageMs: 9_000 },
        { type: "page_view", url: "https://acme.test/", properties: { title: "Home" }, ageMs: 9_000 },
        { type: "page_view", url: "https://acme.test/pricing", ageMs: 4_000 },
        { type: "event", name: "signup_clicked", url: "https://acme.test/pricing", ageMs: 1_000 },
      ],
    });

    expect(result).toEqual({ accepted: 4 });
    const events = (await listEvents(visitorId)).sort((a, b) => a.timestamp - b.timestamp);
    expect(events.map((e) => [e.name, e.eventType])).toEqual([
      ["session_start", "session_start"],
      ["page_view", "page_view"],
      ["page_view", "page_view"],
      ["signup_clicked", "manual"],
    ]);
    expect(events.every((e) => e.sessionId === "session-1")).toBe(true);
    expect(events[1].properties).toEqual({ title: "Home" });
  });

  it("refuses an invalid or expired session token", async () => {
    const { workspaceId } = await seedSession(-1);
    await expect(
      t.mutation(TRACK_BATCH, { workspaceId, sessionToken: "wst_unknown", items: [] })
    ).rejects.toThrow(/Invalid session token/);
    await expect(
      t.mutation(TRACK_BATCH, {
        workspaceId,
        sessionToken: "wst_test_token",
        items: [{ type: "page_view" }],
      })
    ).rejects.toThrow(/Session expired/);
  });

  it("refuses batches over the size limit", async () => {
    const { workspaceId } = await seedSession();
    const items = Array.from({ length: 51 }, () => ({ type: "page_view" as const }));
    await expect(
      t.mutation(TRACK_BATCH, { workspaceId, sessionToken: "wst_test_token", items })
    ).rejects.toThrow(/At most 50 events per batch/);
  });

  it("applies the auto-event rate limit, not to named events", async () => {
    const { workspaceId, visitorId } = await seedSession();
    await t.run(async (ctx) => {
      for (let i = 0; i < 99; i += 1) {
        await ctx.db.insert("events", {
          workspaceId,
          visitorId,
          name: "page_view",
          eventType: "page_view",
          timestamp: Date.now(),
        });
      }
    });

    const result = await t.mutation(TRACK_BATCH, {
      workspaceId,
      sessionToken: "wst_test_token",
      items: [
        { type: "page_view" },
        { type: "page_view" },
        { type: "event", name: "still_counted" },
      ],
    });

    expect(result).toEqual({ accepted: 2 });
    const events = await listEvents(visitorId);
    expect(events.filter((e) => e.eventType === "page_view")).toHaveLength(100);
    expect(events.filter((e) => e.name === "still_counted")).toHaveLength(1);
  });
});

describe("POST /api/widget/events", () => {
  it("accepts a text/plain beacon body", async () => {
    const { workspaceId, visitorId } = await seedSession();
    const response = await t.fetch("/api/widget/events", {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({
        workspaceId,
        sessionToken: "wst_test_token",
        sessionId: "session-1",
        items: [
          { type: "page_view", url: "https://acme.test/" },
          { type: "session_end", url: "https://acme.test/", properties: { maxScrollDepth: 40 } },
        ],
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: 2 });
    expect(await listEvents(visitorId)).toHaveLength(2);
  });

  it("answers 401 on a bad token and 400 on a malformed body", async () => {
    const { workspaceId } = await seedSession();
    const badToken = await t.fetch("/api/widget/events", {
      method: "POST",
      body: JSON.stringify({ workspaceId, sessionToken: "wst_unknown", items: [] }),
    });
    expect(badToken.status).toBe(401);

    const malformed = await t.fetch("/api/widget/events", { method: "POST", body: "{not json" });
    expect(malformed.status).toBe(400);

    const badItem = await t.fetch("/api/widget/events", {
      method: "POST",
      body: JSON.stringify({
        workspaceId,
        sessionToken: "wst_test_token",
        items: [{ type: "unknown_type" }],
      }),
    });
    expect(badItem.status).toBe(400);
  });
});
