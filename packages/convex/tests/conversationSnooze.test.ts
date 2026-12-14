import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Scheduled snooze: `updateStatus` stores the wake-up time, `reopenDueSnoozed` reopens. */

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

async function setup(): Promise<{
  conversationId: Id<"conversations">;
  agent: ReturnType<typeof t.withIdentity>;
}> {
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
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
    return { userId, sessionId, conversationId };
  });
  return {
    conversationId: ids.conversationId,
    agent: t.withIdentity({ subject: `${ids.userId}|${ids.sessionId}` }),
  };
}

describe("scheduled snooze", () => {
  it("stores the wake-up time and clears it on any other status", async () => {
    const { conversationId, agent } = await setup();
    const until = Date.now() + 60 * 60 * 1000;

    await agent.mutation(api.conversations.updateStatus, {
      id: conversationId,
      status: "snoozed",
      snoozedUntil: until,
    });
    let conversation = await t.run((ctx) => ctx.db.get(conversationId));
    expect(conversation?.status).toBe("snoozed");
    expect(conversation?.snoozedUntil).toBe(until);

    await agent.mutation(api.conversations.updateStatus, { id: conversationId, status: "open" });
    conversation = await t.run((ctx) => ctx.db.get(conversationId));
    expect(conversation?.snoozedUntil).toBeUndefined();
  });

  it("ignores a wake-up time in the past", async () => {
    const { conversationId, agent } = await setup();
    await agent.mutation(api.conversations.updateStatus, {
      id: conversationId,
      status: "snoozed",
      snoozedUntil: Date.now() - 1000,
    });
    const conversation = await t.run((ctx) => ctx.db.get(conversationId));
    expect(conversation?.status).toBe("snoozed");
    expect(conversation?.snoozedUntil).toBeUndefined();
  });

  it("reopens only the conversations whose time has passed", async () => {
    const { conversationId, agent } = await setup();
    await agent.mutation(api.conversations.updateStatus, {
      id: conversationId,
      status: "snoozed",
      snoozedUntil: Date.now() + 60 * 60 * 1000,
    });

    expect(await t.mutation(internal.conversations.reopenDueSnoozed, {})).toEqual({ reopened: 0 });

    vi.advanceTimersByTime(61 * 60 * 1000);
    expect(await t.mutation(internal.conversations.reopenDueSnoozed, {})).toEqual({ reopened: 1 });

    const conversation = await t.run((ctx) => ctx.db.get(conversationId));
    expect(conversation?.status).toBe("open");
    expect(conversation?.snoozedUntil).toBeUndefined();
  });
});
