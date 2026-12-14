import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { evaluateSeriesEntry } from "../convex/series/runtimeEnrollment";

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  // Billing enforced, dummy value: nothing reaches Stripe
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
  t = convexTest(schema, modules);
});

afterEach(() => {
  if (previousStripeKey === undefined) {
    delete process.env.STRIPE_SECRET_KEY;
  } else {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

/** A workspace whose trial ended, with a visitor, a conversation, a widget session and a series. */
async function seedReadOnlyWorkspace(readOnly = true) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const subscriptionId = await startWorkspaceTrial(ctx, workspaceId, now);
    if (readOnly) {
      await ctx.db.patch(subscriptionId, {
        status: "trial_expired",
        trialEndsAt: now - 1000,
        readOnlySince: now - 1000,
      });
    }
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token: "wst_test",
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });
    const seriesId = await ctx.db.insert("series", {
      workspaceId,
      name: "Onboarding",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, visitorId, conversationId, seriesId };
  });
}

async function scheduledCount(): Promise<number> {
  return await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).length);
}

describe("read-only workspace sends nothing", () => {
  it("routes no notification, to visitors or to the team", async () => {
    const { workspaceId, visitorId, conversationId } = await seedReadOnlyWorkspace();

    const result = await t.mutation(internal.notifications.routing.routeEvent, {
      eventType: "chat_message",
      domain: "chat",
      audience: "visitor",
      workspaceId,
      actorType: "agent",
      conversationId,
      body: "Hello",
      recipientVisitorIds: [visitorId],
    } as never);

    expect(result).toMatchObject({ scheduled: 0 });
    expect(await scheduledCount()).toBe(0);
  });

  it("e-mails nobody about a new message", async () => {
    const { conversationId } = await seedReadOnlyWorkspace();

    await t.mutation(internal.notifications.emitters.chat.notifyNewMessage, {
      conversationId,
      messageContent: "Hello",
      senderType: "agent",
      mode: "send_visitor_email",
    });

    expect(await scheduledCount()).toBe(0);
  });

  it("enrolls no visitor in a series", async () => {
    const { seriesId, visitorId } = await seedReadOnlyWorkspace();

    const result = await t.run((ctx) => evaluateSeriesEntry(ctx, { seriesId, visitorId }));

    expect(result).toMatchObject({ entered: false, reason: "workspace_read_only" });
  });

  it("refuses to extend a widget session", async () => {
    await seedReadOnlyWorkspace();

    await expect(
      t.mutation(api.widgetSessions.refresh, { sessionToken: "wst_test" })
    ).rejects.toThrow(/WORKSPACE_READ_ONLY|Widget unavailable/);
  });

  it("keeps working for a workspace with full access", async () => {
    const { seriesId, visitorId } = await seedReadOnlyWorkspace(false);

    const result = await t.run((ctx) => evaluateSeriesEntry(ctx, { seriesId, visitorId }));
    expect(result).not.toMatchObject({ reason: "workspace_read_only" });

    await expect(
      t.mutation(api.widgetSessions.refresh, { sessionToken: "wst_test" })
    ).resolves.toBeDefined();
  });
});
