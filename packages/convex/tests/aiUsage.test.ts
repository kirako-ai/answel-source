import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import {
  AI_RESPONSES_INCLUDED_PER_PERIOD,
  addMonths,
  getAIUsage,
  monthlyWindow,
  recordAIResponse,
} from "../convex/billing/aiUsage";

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;
// Billing enforced: the quota applies. Dummy values, nothing reaches Stripe.
const BILLING_ENV = {
  STRIPE_SECRET_KEY: "sk_test_dummy",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
} as const;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of Object.keys(BILLING_ENV)) {
    previousEnv[key] = process.env[key];
  }
  Object.assign(process.env, BILLING_ENV);
  t = convexTest(schema, modules);
});

afterEach(() => {
  for (const key of Object.keys(BILLING_ENV)) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const JAN_15 = Date.UTC(2027, 0, 15, 10, 0, 0);

async function seedWorkspace(trialStartedAt = JAN_15) {
  return await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: trialStartedAt });
    const userId = await ctx.db.insert("users", {
      email: "admin@example.com",
      workspaceId,
      role: "admin",
      createdAt: trialStartedAt,
    });
    await ctx.db.insert("workspaceMembers", {
      userId,
      workspaceId,
      role: "admin",
      createdAt: trialStartedAt,
    });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: Date.now() + 3_600_000,
    });
    await startWorkspaceTrial(ctx, workspaceId, trialStartedAt);
    return { workspaceId, userId, sessionId };
  });
}

async function setUsed(workspaceId: Id<"workspaces">, responses: number, now: number) {
  await t.run(async (ctx) => {
    await recordAIResponse(ctx, workspaceId, now);
    const row = await ctx.db
      .query("aiUsagePeriods")
      .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
      .first();
    await ctx.db.patch(row!._id, { responses });
  });
}

describe("usage periods", () => {
  it("clamps the anchor day to the length of the month", () => {
    const jan31 = Date.UTC(2027, 0, 31, 8);
    expect(addMonths(jan31, 1)).toBe(Date.UTC(2027, 1, 28, 8));
    expect(addMonths(jan31, 2)).toBe(Date.UTC(2027, 2, 31, 8));
  });

  it("finds the monthly window around now, before or after the anchor", () => {
    const anchor = Date.UTC(2027, 2, 15);
    expect(monthlyWindow(anchor, Date.UTC(2027, 0, 20))).toEqual({
      periodStart: Date.UTC(2027, 0, 15),
      periodEnd: Date.UTC(2027, 1, 15),
    });
    expect(monthlyWindow(anchor, Date.UTC(2027, 4, 14))).toEqual({
      periodStart: Date.UTC(2027, 3, 15),
      periodEnd: Date.UTC(2027, 4, 15),
    });
  });
});

describe("AI usage count", () => {
  it("counts replies per period and starts again at the next one", async () => {
    const { workspaceId } = await seedWorkspace();

    await t.run(async (ctx) => {
      await recordAIResponse(ctx, workspaceId, JAN_15 + 1000);
      await recordAIResponse(ctx, workspaceId, Date.UTC(2027, 1, 14));
    });
    const january = await t.run((ctx) => getAIUsage(ctx, workspaceId, Date.UTC(2027, 1, 14)));
    expect(january).toMatchObject({
      periodStart: JAN_15,
      periodEnd: Date.UTC(2027, 1, 15, 10),
      responses: 2,
      included: AI_RESPONSES_INCLUDED_PER_PERIOD,
    });

    const february = await t.run((ctx) => getAIUsage(ctx, workspaceId, Date.UTC(2027, 1, 16)));
    expect(february.responses).toBe(0);
    expect(february.periodStart).toBe(Date.UTC(2027, 1, 15, 10));

    const count = await t.run((ctx) => recordAIResponse(ctx, workspaceId, Date.UTC(2027, 1, 16)));
    expect(count).toBe(1);
  });

  it("stops the AI at the quota during the trial without a card", async () => {
    const { workspaceId } = await seedWorkspace();
    const now = JAN_15 + 1000;
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD - 1, now);
    expect((await t.run((ctx) => getAIUsage(ctx, workspaceId, now))).quotaReached).toBe(false);

    await t.run((ctx) => recordAIResponse(ctx, workspaceId, now));
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId, now));
    expect(usage).toMatchObject({ quotaReached: true, available: 0, packCredits: 0, overage: 0 });
  });

  it("stops a subscribed workspace at the quota too, without a pack", async () => {
    const { workspaceId } = await seedWorkspace();
    await t.run(async (ctx) => {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, {
        status: "active",
        stripeSubscriptionId: "sub_dummy",
        currentPeriodEnd: Date.UTC(2027, 1, 20),
      });
    });
    const now = Date.UTC(2027, 0, 25);
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD + 120, now);

    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId, now));
    expect(usage).toMatchObject({
      periodStart: Date.UTC(2027, 0, 20),
      periodEnd: Date.UTC(2027, 1, 20),
      quotaReached: true,
      available: 0,
      overage: 120,
    });
  });

  it("keeps the running period when a trial subscribes, without restarting the count", async () => {
    const { workspaceId } = await seedWorkspace();
    await t.run((ctx) => recordAIResponse(ctx, workspaceId, JAN_15 + 1000));
    await t.run(async (ctx) => {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, {
        status: "active",
        stripeSubscriptionId: "sub_dummy",
        currentPeriodEnd: Date.UTC(2027, 0, 29),
      });
    });
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId, Date.UTC(2027, 0, 20)));
    expect(usage.responses).toBe(1);
    expect(usage.periodStart).toBe(JAN_15);

    // After the running period, the next one follows on directly
    const next = await t.run((ctx) => getAIUsage(ctx, workspaceId, Date.UTC(2027, 1, 16)));
    expect(next.periodStart).toBe(Date.UTC(2027, 1, 15, 10));
    expect(next.periodEnd).toBe(Date.UTC(2027, 1, 28));
  });

  it("never stops the AI on a deployment without billing", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const { workspaceId } = await seedWorkspace();
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD + 5, JAN_15 + 1000);
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId, JAN_15 + 1000));
    expect(usage.quotaReached).toBe(false);
  });

  it("exposes the usage to members only, and counts through the internal mutation", async () => {
    const seed = await seedWorkspace(Date.now());
    await t.mutation(internal.aiUsage.recordResponse, { workspaceId: seed.workspaceId });

    const member = t.withIdentity({ subject: `${seed.userId}|${seed.sessionId}` });
    const usage = await member.query(api.aiUsage.getUsage, { workspaceId: seed.workspaceId });
    expect(usage.responses).toBe(1);

    const other = await seedWorkspace(Date.now());
    await expect(
      member.query(api.aiUsage.getUsage, { workspaceId: other.workspaceId })
    ).rejects.toThrow();
  });
});

async function grantPack(workspaceId: Id<"workspaces">, packKey: string, sessionId: string) {
  return await t.mutation(internal.billing.aiPacks.grantPack, {
    workspaceId,
    packKey,
    stripeCheckoutSessionId: sessionId,
  });
}

async function packs(workspaceId: Id<"workspaces">) {
  return await t.run((ctx) =>
    ctx.db
      .query("aiReplyPacks")
      .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspaceId))
      .collect()
  );
}

describe("prepaid packs of AI replies (#49)", () => {
  it("credits a paid pack once, valid 12 months", async () => {
    const { workspaceId } = await seedWorkspace(Date.now());
    expect(await grantPack(workspaceId, "1000", "cs_1")).toEqual({ applied: true });
    // Stripe may deliver the same event twice
    expect((await grantPack(workspaceId, "1000", "cs_1")).applied).toBe(false);
    const [pack] = await packs(workspaceId);
    expect(pack).toMatchObject({ responses: 1000, remaining: 1000 });
    expect(pack.expiresAt).toBe(addMonths(pack.purchasedAt, 12));
  });

  it("keeps the AI answering beyond the quota while pack credits are left", async () => {
    const { workspaceId } = await seedWorkspace(Date.now());
    await grantPack(workspaceId, "1000", "cs_1");
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD, Date.now());

    let usage = await t.run((ctx) => getAIUsage(ctx, workspaceId));
    expect(usage).toMatchObject({ quotaReached: false, available: 1000, packCredits: 1000 });

    await t.run((ctx) => recordAIResponse(ctx, workspaceId));
    usage = await t.run((ctx) => getAIUsage(ctx, workspaceId));
    expect(usage).toMatchObject({ overage: 1, packCredits: 999, available: 999 });
  });

  it("does not touch the packs while included replies are left", async () => {
    const { workspaceId } = await seedWorkspace(Date.now());
    await grantPack(workspaceId, "1000", "cs_1");
    await t.run((ctx) => recordAIResponse(ctx, workspaceId));
    expect((await packs(workspaceId))[0].remaining).toBe(1000);
  });

  it("uses the pack that expires first, and ignores expired packs", async () => {
    const { workspaceId } = await seedWorkspace(Date.now());
    const now = Date.now();
    await t.run(async (ctx) => {
      for (const [key, expiresAt, remaining] of [
        ["expired", now - 1000, 50],
        ["later", now + 200 * 24 * 3600 * 1000, 10],
        ["sooner", now + 20 * 24 * 3600 * 1000, 10],
      ] as const) {
        await ctx.db.insert("aiReplyPacks", {
          workspaceId,
          packKey: "1000",
          responses: 1000,
          remaining,
          purchasedAt: now - 1000,
          expiresAt,
          stripeCheckoutSessionId: `cs_${key}`,
        });
      }
    });
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD, now);
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId));
    expect(usage.packCredits).toBe(20);
    expect(usage.packCreditsExpireAt).toBe(now + 20 * 24 * 3600 * 1000);

    await t.run((ctx) => recordAIResponse(ctx, workspaceId));
    const byKey = Object.fromEntries(
      (await packs(workspaceId)).map((pack) => [pack.stripeCheckoutSessionId, pack.remaining])
    );
    expect(byKey).toEqual({ cs_expired: 50, cs_later: 10, cs_sooner: 9 });
  });

  it("stops the AI when included replies and packs are used up", async () => {
    const { workspaceId } = await seedWorkspace(Date.now());
    await t.run(async (ctx) => {
      await ctx.db.insert("aiReplyPacks", {
        workspaceId,
        packKey: "1000",
        responses: 1000,
        remaining: 1,
        purchasedAt: Date.now(),
        expiresAt: Date.now() + 1_000_000,
        stripeCheckoutSessionId: "cs_1",
      });
    });
    await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD, Date.now());
    await t.run((ctx) => recordAIResponse(ctx, workspaceId));
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId));
    expect(usage).toMatchObject({ quotaReached: true, packCredits: 0 });
  });

  it("e-mails the admins at 100 replies left, then when none is left", async () => {
    vi.useFakeTimers();
    const { workspaceId } = await seedWorkspace(Date.now());
    const sent: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      sent.push(JSON.parse(String(init?.body)).subject);
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });
    const previousResend = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "re_dummy";
    try {
      await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD - 102, Date.now());
      for (let i = 0; i < 3; i += 1) {
        await t.mutation(internal.aiUsage.recordResponse, { workspaceId });
      }
      await setUsed(workspaceId, AI_RESPONSES_INCLUDED_PER_PERIOD - 1, Date.now());
      await t.mutation(internal.aiUsage.recordResponse, { workspaceId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      if (previousResend === undefined) {
        delete process.env.RESEND_API_KEY;
      } else {
        process.env.RESEND_API_KEY = previousResend;
      }
    }
    expect(sent).toEqual([
      '100 AI replies left for "Acme"',
      'The AI agent of "Acme" has no replies left',
    ]);
  });
});
