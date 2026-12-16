import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  assertWorkspaceWritable,
  getEffectiveWorkspaceAccess,
  isWidgetAvailable,
  startWorkspaceTrial,
} from "../convex/billing/access";
import { getAIUsage } from "../convex/billing/aiUsage";
import { getEmailUsage } from "../convex/billing/emailUsage";
import {
  PLATFORM_ACTIONS_PER_HOUR,
  getPlatformAdminEmails,
  isPlatformAdminUser,
} from "../convex/lib/platformAdmin";
import { stripeDashboardLinks } from "../convex/platformAdmin";

/** Platform admin area (#416): access reserved to PLATFORM_ADMIN_EMAILS, bounded audited actions. */

const modules = import.meta.glob("../convex/**/*.ts");
const DAY = 24 * 60 * 60 * 1000;
const ADMIN_EMAIL = "gauthier@kirako.ai";
const SECRET_CONTENT = "visitor-secret-message-content";

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;
const previousEnv: Record<string, string | undefined> = {};
const ENV_KEYS = ["PLATFORM_ADMIN_EMAILS", "STRIPE_SECRET_KEY"] as const;

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  process.env.PLATFORM_ADMIN_EMAILS = `${ADMIN_EMAIL}, ops@kirako.ai`;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
});

async function seedUser(options: {
  email: string;
  verified?: boolean;
  workspaceId?: Id<"workspaces">;
}) {
  const subject = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: options.email,
      ...(options.verified === false ? {} : { emailVerificationTime: now }),
      ...(options.workspaceId ? { workspaceId: options.workspaceId, role: "admin" as const } : {}),
      createdAt: now,
    });
    if (options.workspaceId) {
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId: options.workspaceId,
        role: "owner",
        createdAt: now,
      });
    }
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return `${userId}|${sessionId}`;
  });
  return t.withIdentity({ subject });
}

async function seedCustomerWorkspace(options: { subscribed?: boolean } = {}) {
  const workspaceId = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    if (options.subscribed) {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, {
        status: "active",
        stripeCustomerId: "cus_Abc123",
        stripeSubscriptionId: "sub_Abc123",
        currentPeriodEnd: now + 20 * DAY,
      });
    }
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      status: "open",
      subject: SECRET_CONTENT,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
    });
    await ctx.db.insert("messages", {
      conversationId,
      workspaceId,
      senderId: "visitor",
      senderType: "visitor",
      content: SECRET_CONTENT,
      createdAt: now,
    });
    return workspaceId;
  });
  const owner = await seedUser({ email: "owner@acme.test", workspaceId });
  return { workspaceId, owner };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((error: unknown) => {
    const data = (error as { data?: { code?: string } }).data;
    return data?.code === code || String(error).includes(code);
  });
}

const REASON = "Customer asked by e-mail";

function everyFunction(workspaceId: Id<"workspaces">) {
  return {
    queries: [
      [api.platformAdmin.listWorkspaces, { paginationOpts: { numItems: 10, cursor: null } }],
      [api.platformAdmin.getWorkspace, { workspaceId }],
      [api.platformAdmin.listRecentSignups, {}],
      [api.platformAdmin.getAlerts, {}],
      [api.platformAdmin.listAuditLog, {}],
    ] as const,
    mutations: [
      [api.platformAdmin.extendTrial, { workspaceId, days: 7, reason: REASON }],
      [api.platformAdmin.grantAICredits, { workspaceId, responses: 100, reason: REASON }],
      [api.platformAdmin.grantEmailCredits, { workspaceId, emails: 100, reason: REASON }],
      [api.platformAdmin.suspendWorkspace, { workspaceId, reason: REASON }],
      [api.platformAdmin.reactivateWorkspace, { workspaceId, reason: REASON }],
    ] as const,
  };
}

describe("platform admin identity", () => {
  it("parses the allowlist, lower-cased, ignoring junk", () => {
    expect([...getPlatformAdminEmails(" A@Kirako.ai;b@kirako.ai  not-an-email ,, ")]).toEqual([
      "a@kirako.ai",
      "b@kirako.ai",
    ]);
    expect(getPlatformAdminEmails("").size).toBe(0);
  });

  it("needs a listed address that sign-in has verified", () => {
    const allowed = getPlatformAdminEmails(ADMIN_EMAIL);
    expect(
      isPlatformAdminUser({ email: "Gauthier@Kirako.ai", emailVerificationTime: 1 }, allowed)
    ).toBe(true);
    expect(isPlatformAdminUser({ email: ADMIN_EMAIL }, allowed)).toBe(false);
    expect(isPlatformAdminUser({ email: "x@kirako.ai", emailVerificationTime: 1 }, allowed)).toBe(
      false
    );
    expect(
      isPlatformAdminUser(
        { email: ADMIN_EMAIL, emailVerificationTime: 1, isAnonymous: true },
        allowed
      )
    ).toBe(false);
  });

  it("tells the caller only whether they are an admin", async () => {
    const admin = await seedUser({ email: ADMIN_EMAIL });
    const other = await seedUser({ email: "someone@example.com" });
    expect(await admin.query(api.platformAdmin.amIPlatformAdmin, {})).toBe(true);
    expect(await other.query(api.platformAdmin.amIPlatformAdmin, {})).toBe(false);
    expect(await t.query(api.platformAdmin.amIPlatformAdmin, {})).toBe(false);
  });

  it("refuses every function to a signed-out caller, a member, an unverified address and when the list is empty", async () => {
    const { workspaceId, owner } = await seedCustomerWorkspace();
    const unverifiedAdmin = await seedUser({ email: ADMIN_EMAIL, verified: false });
    const { queries, mutations } = everyFunction(workspaceId);

    for (const [ref, args] of queries) {
      await expectCode(t.query(ref as never, args as never), "NOT_AUTHENTICATED");
      await expectCode(owner.query(ref as never, args as never), "PERMISSION_DENIED");
      await expectCode(unverifiedAdmin.query(ref as never, args as never), "PERMISSION_DENIED");
    }
    for (const [ref, args] of mutations) {
      await expectCode(t.mutation(ref as never, args as never), "NOT_AUTHENTICATED");
      await expectCode(owner.mutation(ref as never, args as never), "PERMISSION_DENIED");
      await expectCode(unverifiedAdmin.mutation(ref as never, args as never), "PERMISSION_DENIED");
    }

    const admin = await seedUser({ email: ADMIN_EMAIL });
    process.env.PLATFORM_ADMIN_EMAILS = "";
    for (const [ref, args] of queries) {
      await expectCode(admin.query(ref as never, args as never), "PERMISSION_DENIED");
    }

    // Nothing was written by the refused calls
    const logs = await t.run((ctx) => ctx.db.query("platformAuditLogs").collect());
    expect(logs).toHaveLength(0);
  });

  it("guards every export of the module with the platform admin wrappers", () => {
    const source = readFileSync(new URL("../convex/platformAdmin.ts", import.meta.url), "utf8");
    const exports = [...source.matchAll(/export const (\w+) = (\w+)\(/g)].map(
      ([, name, factory]) => ({ name, factory })
    );
    const functions = exports.filter(({ factory }) =>
      /^(query|mutation|action|internal\w+|platformAdmin\w+|auth\w+)$/.test(factory)
    );
    expect(functions.length).toBeGreaterThan(5);
    for (const { name, factory } of functions) {
      if (name === "amIPlatformAdmin") {
        continue;
      }
      expect([name, factory]).toEqual([
        name,
        expect.stringMatching(/^platformAdmin(Query|Mutation)$/),
      ]);
    }
  });
});

describe("platform admin reads", () => {
  it("lists workspaces with billing, members and usage, without any content", async () => {
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });

    const list = await admin.query(api.platformAdmin.listWorkspaces, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    const row = list.page.find((entry) => entry._id === workspaceId);
    expect(row).toMatchObject({
      name: "Acme",
      ownerEmail: "owner@acme.test",
      status: "trialing",
      members: 1,
      suspended: false,
      founder: false,
    });
    expect(row?.lastActivityAt).toEqual(expect.any(Number));

    const detail = await admin.query(api.platformAdmin.getWorkspace, { workspaceId });
    expect(detail?.memberList).toEqual([
      expect.objectContaining({ email: "owner@acme.test", role: "owner", emailVerified: true }),
    ]);
    expect(detail?.stripe).toEqual({ customerUrl: null, subscriptionUrl: null });

    const everything = JSON.stringify([
      list,
      detail,
      await admin.query(api.platformAdmin.listRecentSignups, {}),
      await admin.query(api.platformAdmin.getAlerts, {}),
    ]);
    expect(everything).not.toContain(SECRET_CONTENT);
  });

  it("lists recent sign-ups, newest first", async () => {
    await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    const signups = await admin.query(api.platformAdmin.listRecentSignups, {});
    expect(signups.map((signup) => signup.email)).toEqual([ADMIN_EMAIL, "owner@acme.test"]);
    expect(signups[1]).toMatchObject({ workspaceName: "Acme", emailVerified: true });
  });

  it("raises failed payments and used-up AI quotas", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const { workspaceId } = await seedCustomerWorkspace({ subscribed: true });
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await t.run(async (ctx) => {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, { status: "past_due", readOnlySince: Date.now() + 7 * DAY });
      const usage = await getAIUsage(ctx, workspaceId);
      await ctx.db.insert("aiUsagePeriods", {
        workspaceId,
        periodStart: usage.periodStart,
        periodEnd: usage.periodEnd,
        responses: 500,
        updatedAt: Date.now(),
      });
    });

    const alerts = await admin.query(api.platformAdmin.getAlerts, {});
    expect(alerts.failedPayments).toEqual([
      expect.objectContaining({
        workspaceId,
        subscriptionUrl: "https://dashboard.stripe.com/test/subscriptions/sub_Abc123",
      }),
    ]);
    expect(alerts.quota).toEqual([expect.objectContaining({ workspaceId, kind: "ai" })]);
  });

  it("raises campaigns with too many bounces or complaints", async () => {
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await t.run(async (ctx) => {
      await ctx.db.insert("emailCampaigns", {
        workspaceId,
        name: "Promo",
        subject: "Hello",
        content: "Body",
        status: "sent",
        sentAt: Date.now() - DAY,
        stats: {
          pending: 0,
          sent: 100,
          delivered: 90,
          opened: 0,
          clicked: 0,
          bounced: 10,
          unsubscribed: 0,
          complained: 0,
        },
        createdAt: Date.now() - DAY,
        updatedAt: Date.now() - DAY,
      });
    });
    const alerts = await admin.query(api.platformAdmin.getAlerts, {});
    expect(alerts.deliverability).toEqual([
      expect.objectContaining({ workspaceId, sent: 100, bounceRate: 0.1 }),
    ]);
  });

  it("links to the Stripe dashboard in live or test mode", () => {
    const ids = { stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" };
    expect(stripeDashboardLinks(ids, "sk_live_x")).toEqual({
      customerUrl: "https://dashboard.stripe.com/customers/cus_1",
      subscriptionUrl: "https://dashboard.stripe.com/subscriptions/sub_1",
    });
    expect(stripeDashboardLinks(ids, "rk_test_x").customerUrl).toBe(
      "https://dashboard.stripe.com/test/customers/cus_1"
    );
    expect(
      stripeDashboardLinks(
        { stripeCustomerId: "cus_1/../x", stripeSubscriptionId: undefined },
        "sk_live_x"
      )
    ).toEqual({ customerUrl: null, subscriptionUrl: null });
    expect(stripeDashboardLinks(ids, undefined).customerUrl).toBeNull();
  });
});

describe("platform admin actions", () => {
  async function auditLog() {
    return await t.run((ctx) => ctx.db.query("platformAuditLogs").collect());
  }

  it("extends a trial, within bounds, and records it", async () => {
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    const before = await t.run((ctx) =>
      ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique()
    );

    await expectCode(
      admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 31, reason: REASON }),
      "INVALID_INPUT"
    );
    await expectCode(
      admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 7, reason: " ok " }),
      "INVALID_INPUT"
    );

    const { trialEndsAt } = await admin.mutation(api.platformAdmin.extendTrial, {
      workspaceId,
      days: 7,
      reason: REASON,
    });
    expect(trialEndsAt).toBe(before!.trialEndsAt + 7 * DAY);

    // 14 + 7 + 30 days would end more than 60 days from now
    await admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 30, reason: REASON });
    await expectCode(
      admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 10, reason: REASON }),
      "INVALID_INPUT"
    );

    const log = await auditLog();
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({
      actorEmail: ADMIN_EMAIL,
      action: "trial.extended",
      workspaceId,
      reason: REASON,
      details: { days: 7, previousTrialEndsAt: before!.trialEndsAt, trialEndsAt },
    });
  });

  it("brings an expired trial back to full access", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await t.run(async (ctx) => {
      const sub = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .unique();
      await ctx.db.patch(sub!._id, {
        status: "trial_expired",
        trialEndsAt: Date.now() - DAY,
        readOnlySince: Date.now() - DAY,
        readOnlyStage: "first_reminder_sent",
      });
    });
    await admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 5, reason: REASON });
    const state = await t.run(async (ctx) => {
      const { access, subscription } = await getEffectiveWorkspaceAccess(ctx, workspaceId);
      return { access, subscription };
    });
    expect(state.access).toBe("full");
    expect(state.subscription).toMatchObject({ status: "trialing" });
    expect(state.subscription?.readOnlySince).toBeUndefined();
    expect(state.subscription?.readOnlyStage).toBeUndefined();
  });

  it("refuses to extend a Stripe subscription", async () => {
    const { workspaceId } = await seedCustomerWorkspace({ subscribed: true });
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await expectCode(
      admin.mutation(api.platformAdmin.extendTrial, { workspaceId, days: 7, reason: REASON }),
      "CONFLICT"
    );
  });

  it("grants AI replies as a 12-month pack, bounded", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await expectCode(
      admin.mutation(api.platformAdmin.grantAICredits, {
        workspaceId,
        responses: 5_001,
        reason: REASON,
      }),
      "INVALID_INPUT"
    );
    await expectCode(
      admin.mutation(api.platformAdmin.grantAICredits, {
        workspaceId,
        responses: 1.5,
        reason: REASON,
      }),
      "INVALID_INPUT"
    );
    await admin.mutation(api.platformAdmin.grantAICredits, {
      workspaceId,
      responses: 300,
      reason: REASON,
    });
    const usage = await t.run((ctx) => getAIUsage(ctx, workspaceId));
    expect(usage.packCredits).toBe(300);
    const [entry] = await auditLog();
    expect(entry).toMatchObject({ action: "ai_credits.granted", details: { responses: 300 } });
    const detail = await admin.query(api.platformAdmin.getWorkspace, { workspaceId });
    expect(detail?.credits).toEqual([
      expect.objectContaining({ kind: "ai", granted: true, amount: 300, remaining: 300 }),
    ]);
  });

  it("grants e-mails to a paying workspace, not to a trial without a card", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const trial = await seedCustomerWorkspace();
    const paying = await seedCustomerWorkspace({ subscribed: true });
    const admin = await seedUser({ email: ADMIN_EMAIL });
    await expectCode(
      admin.mutation(api.platformAdmin.grantEmailCredits, {
        workspaceId: trial.workspaceId,
        emails: 1_000,
        reason: REASON,
      }),
      "CONFLICT"
    );
    await admin.mutation(api.platformAdmin.grantEmailCredits, {
      workspaceId: paying.workspaceId,
      emails: 1_000,
      reason: REASON,
    });
    const usage = await t.run((ctx) => getEmailUsage(ctx, paying.workspaceId));
    expect(usage.packCredits).toBe(1_000);
    expect(await auditLog()).toEqual([
      expect.objectContaining({ action: "email_credits.granted", workspaceId: paying.workspaceId }),
    ]);
  });

  it("suspends a workspace: read-only, widget hidden, until reactivated", async () => {
    const { workspaceId, owner } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });

    await admin.mutation(api.platformAdmin.suspendWorkspace, { workspaceId, reason: REASON });
    await expectCode(
      admin.mutation(api.platformAdmin.suspendWorkspace, { workspaceId, reason: REASON }),
      "CONFLICT"
    );
    await t.run(async (ctx) => {
      expect(await isWidgetAvailable(ctx, workspaceId)).toBe(false);
      await expect(assertWorkspaceWritable(ctx, workspaceId)).rejects.toThrow(/suspended/);
    });
    const billing = await owner.query(api.billing.subscriptions.getBillingStatus, { workspaceId });
    expect(billing).toMatchObject({ suspended: true, access: "read_only" });
    const detail = await admin.query(api.platformAdmin.getWorkspace, { workspaceId });
    expect(detail).toMatchObject({ suspended: true, readOnly: true, suspendedReason: REASON });

    await admin.mutation(api.platformAdmin.reactivateWorkspace, { workspaceId, reason: REASON });
    await t.run(async (ctx) => {
      expect(await isWidgetAvailable(ctx, workspaceId)).toBe(true);
      await assertWorkspaceWritable(ctx, workspaceId);
    });
    expect((await auditLog()).map((entry) => entry.action)).toEqual([
      "workspace.suspended",
      "workspace.reactivated",
    ]);
    const log = await admin.query(api.platformAdmin.listAuditLog, {});
    expect(log[0]).toMatchObject({ action: "workspace.reactivated", workspaceName: "Acme" });
  });

  it("limits the actions of an admin per hour", async () => {
    const { workspaceId } = await seedCustomerWorkspace();
    const admin = await seedUser({ email: ADMIN_EMAIL });
    for (let i = 0; i < PLATFORM_ACTIONS_PER_HOUR / 2; i += 1) {
      await admin.mutation(api.platformAdmin.suspendWorkspace, { workspaceId, reason: REASON });
      await admin.mutation(api.platformAdmin.reactivateWorkspace, { workspaceId, reason: REASON });
    }
    await expectCode(
      admin.mutation(api.platformAdmin.suspendWorkspace, { workspaceId, reason: REASON }),
      "RATE_LIMITED"
    );
    expect(await auditLog()).toHaveLength(PLATFORM_ACTIONS_PER_HOUR);
  });
});
