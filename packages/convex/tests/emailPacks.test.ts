import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { addMonths } from "../convex/billing/aiUsage";
import { getEmailUsage, recordEmailUsage } from "../convex/billing/emailUsage";
import { campaignTooLargeMessage } from "../convex/emailCampaigns";

/** Campaign and series e-mails per subscription period, and prepaid e-mail packs (#184). */

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;
// Billing enforced: credits apply. Dummy values, nothing reaches Stripe.
const BILLING_ENV = {
  STRIPE_SECRET_KEY: "sk_test_dummy",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
  RESEND_API_KEY: "re_dummy",
} as const;
const previousEnv: Record<string, string | undefined> = {};
// Subjects of the alert e-mails sent through Resend (faked)
let sent: string[] = [];

beforeEach(() => {
  for (const key of Object.keys(BILLING_ENV)) {
    previousEnv[key] = process.env[key];
  }
  Object.assign(process.env, BILLING_ENV);
  vi.useFakeTimers();
  sent = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    sent.push(JSON.parse(String(init?.body)).subject);
    return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
  });
  t = convexTest(schema, modules);
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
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

const DAY = 24 * 60 * 60 * 1000;

async function seedWorkspace(options: { subscribed?: boolean } = {}) {
  const { subscribed = true } = options;
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: "admin@example.com",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await startWorkspaceTrial(ctx, workspaceId, now);
    if (subscribed) {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, {
        status: "active",
        stripeSubscriptionId: "sub_dummy",
        currentPeriodEnd: now + 20 * DAY,
      });
    }
    return { workspaceId, userId, sessionId };
  });
}

async function grantPack(workspaceId: Id<"workspaces">, packKey: string, sessionId: string) {
  return await t.mutation(internal.billing.emailPacks.grantPack, {
    workspaceId,
    packKey,
    stripeCheckoutSessionId: sessionId,
  });
}

async function packs(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("emailCreditPacks")
      .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspaceId))
      .collect()
  );
}

async function record(workspaceId: Id<"workspaces">, count: number) {
  await t.run((ctx) => recordEmailUsage(ctx, workspaceId, count));
}

async function usage(workspaceId: Id<"workspaces">) {
  return await t.run((ctx) => getEmailUsage(ctx, workspaceId));
}

describe("e-mail usage per period", () => {
  it("counts e-mails per subscription period, 10,000 included", async () => {
    const { workspaceId } = await seedWorkspace();
    await record(workspaceId, 2_500);
    await record(workspaceId, -500);
    expect(await usage(workspaceId)).toMatchObject({
      used: 2_000,
      included: 10_000,
      credits: 8_000,
      remaining: 8_000,
      packsAllowed: true,
    });
  });

  it("gives a trial without a card 500 e-mails and no pack", async () => {
    const { workspaceId } = await seedWorkspace({ subscribed: false });
    await grantPack(workspaceId, "10000", "cs_trial");
    await record(workspaceId, 450);
    expect(await usage(workspaceId)).toMatchObject({
      included: 500,
      packCredits: 0,
      remaining: 50,
      packsAllowed: false,
      trialWithoutCard: true,
    });
  });
});

describe("prepaid e-mail packs (#184)", () => {
  it("credits a paid pack once, valid 12 months", async () => {
    const { workspaceId } = await seedWorkspace();
    expect(await grantPack(workspaceId, "50000", "cs_1")).toEqual({ applied: true });
    // Stripe may deliver the same event twice
    expect((await grantPack(workspaceId, "50000", "cs_1")).applied).toBe(false);
    expect((await grantPack(workspaceId, "123", "cs_2")).applied).toBe(false);
    const [pack] = await packs(workspaceId);
    expect(pack).toMatchObject({ emails: 50_000, remaining: 50_000 });
    expect(pack.expiresAt).toBe(addMonths(pack.purchasedAt, 12));
  });

  it("uses the included e-mails first, then the pack that expires first", async () => {
    const { workspaceId } = await seedWorkspace();
    await grantPack(workspaceId, "10000", "cs_1");
    await grantPack(workspaceId, "10000", "cs_2");
    const [first, second] = await packs(workspaceId);
    await t.run(async (ctx) => {
      await ctx.db.patch(first._id, { expiresAt: Date.now() + 10 * DAY });
      await ctx.db.patch(second._id, { expiresAt: Date.now() + 100 * DAY });
    });

    await record(workspaceId, 9_000);
    expect((await packs(workspaceId)).map((pack) => pack.remaining)).toEqual([10_000, 10_000]);

    await record(workspaceId, 12_000);
    expect((await packs(workspaceId)).map((pack) => pack.remaining)).toEqual([0, 9_000]);
    expect(await usage(workspaceId)).toMatchObject({ used: 21_000, packCredits: 9_000, remaining: 9_000 });
  });

  it("gives released e-mails back to the pack used last", async () => {
    const { workspaceId } = await seedWorkspace();
    await grantPack(workspaceId, "10000", "cs_1");
    await grantPack(workspaceId, "10000", "cs_2");
    const [first, second] = await packs(workspaceId);
    await t.run(async (ctx) => {
      await ctx.db.patch(first._id, { expiresAt: Date.now() + 10 * DAY });
      await ctx.db.patch(second._id, { expiresAt: Date.now() + 100 * DAY });
    });
    await record(workspaceId, 25_000);
    await record(workspaceId, -7_000);
    expect((await packs(workspaceId)).map((pack) => pack.remaining)).toEqual([2_000, 10_000]);
  });

  it("ignores expired packs", async () => {
    const { workspaceId } = await seedWorkspace();
    await grantPack(workspaceId, "10000", "cs_1");
    const [pack] = await packs(workspaceId);
    await t.run((ctx) => ctx.db.patch(pack._id, { expiresAt: Date.now() - 1 }));
    expect(await usage(workspaceId)).toMatchObject({ packCredits: 0, credits: 10_000 });
  });

  it("stops at 100,000 e-mails per period, packs included", async () => {
    const { workspaceId } = await seedWorkspace();
    await grantPack(workspaceId, "200000", "cs_1");
    await record(workspaceId, 95_000);
    const current = await usage(workspaceId);
    expect(current).toMatchObject({ credits: 115_000, remaining: 5_000 });
    expect(campaignTooLargeMessage(6_000, current)).toBe(
      "This campaign would send 6,000 e-mails, over the limit of 100,000 e-mails per period (5,000 left). Contact support to raise it."
    );
  });

  it("tells a subscribed workspace how many e-mails are missing and where to buy them", async () => {
    const { workspaceId } = await seedWorkspace();
    await record(workspaceId, 9_500);
    expect(campaignTooLargeMessage(1_200, await usage(workspaceId))).toBe(
      "This campaign would send 1,200 e-mails, but only 500 are left (700 missing). Buy an e-mail pack in Settings > Email domains."
    );
  });

  it("offers packs to subscribed admins only, never during a trial without a card", async () => {
    process.env.STRIPE_PRICE_ID_EMAIL_PACK_10000 = "price_1";
    process.env.STRIPE_PRICE_ID_EMAIL_PACK_50000 = "price_2";
    process.env.STRIPE_PRICE_ID_EMAIL_PACK_200000 = "price_3";
    try {
      const subscribed = await seedWorkspace();
      const offer = await t
        .withIdentity({ subject: `${subscribed.userId}|${subscribed.sessionId}` })
        .query(api.billing.emailPacks.getPackOffer, { workspaceId: subscribed.workspaceId });
      expect(offer.canBuy).toBe(true);
      expect(offer.packs).toEqual([
        { key: "10000", emails: 10_000, amount: 9 },
        { key: "50000", emails: 50_000, amount: 39 },
        { key: "200000", emails: 200_000, amount: 129 },
      ]);

      const trial = await seedWorkspace({ subscribed: false });
      const trialOffer = await t
        .withIdentity({ subject: `${trial.userId}|${trial.sessionId}` })
        .query(api.billing.emailPacks.getPackOffer, { workspaceId: trial.workspaceId });
      expect(trialOffer.canBuy).toBe(false);
    } finally {
      delete process.env.STRIPE_PRICE_ID_EMAIL_PACK_10000;
      delete process.env.STRIPE_PRICE_ID_EMAIL_PACK_50000;
      delete process.env.STRIPE_PRICE_ID_EMAIL_PACK_200000;
    }
  });

  it("e-mails the admins at 1,000 e-mails left, then at zero, once each until a pack is bought", async () => {
    const { workspaceId } = await seedWorkspace();

    await record(workspaceId, 8_000);
    await record(workspaceId, 1_500);
    // A throttled batch released and queued again does not warn twice
    await record(workspaceId, -1_000);
    await record(workspaceId, 1_000);
    await record(workspaceId, 500);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toEqual(['1,000 e-mails left for "Acme"', '"Acme" has no e-mails left']);

    await grantPack(workspaceId, "10000", "cs_1");
    await record(workspaceId, 10_000);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toEqual([
      '1,000 e-mails left for "Acme"',
      '"Acme" has no e-mails left',
      '"Acme" has no e-mails left',
    ]);
  });
});
