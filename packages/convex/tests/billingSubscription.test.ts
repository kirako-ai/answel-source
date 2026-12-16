import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  MIN_CHECKOUT_TRIAL_MS,
  PAYMENT_GRACE_MS,
  checkoutTrialEnd,
  READ_ONLY_RETENTION_MS,
  SECOND_REMINDER_AFTER_MS,
  TRIAL_DURATION_MS,
  startWorkspaceTrial,
} from "../convex/billing/access";
import { currencyForBillingCountry } from "../convex/billing/config";
import { keepsFounderPrice } from "../convex/billing/founder";

const modules = import.meta.glob("../convex/**/*.ts");

// Dummy values: no request ever reaches Stripe, `fetch` is stubbed where the SDK would call it.
const BILLING_ENV = {
  STRIPE_SECRET_KEY: "sk_test_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_dummy",
  STRIPE_PRICE_ID_MONTHLY: "price_monthly_dummy",
  STRIPE_PRICE_ID_YEARLY: "price_yearly_dummy",
  STRIPE_PRICE_ID_SEAT_MONTHLY: "price_seat_monthly_dummy",
  STRIPE_PRICE_ID_SEAT_YEARLY: "price_seat_yearly_dummy",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
} as const;
type BillingEnvKey = keyof typeof BILLING_ENV;
const ENV_KEYS = [...(Object.keys(BILLING_ENV) as BillingEnvKey[]), "RESEND_API_KEY"] as const;

const signer = new Stripe(BILLING_ENV.STRIPE_SECRET_KEY);

type TestConvex = ReturnType<typeof convexTest>;
type MemberRole = "owner" | "admin" | "agent";

let t: TestConvex;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  for (const [key, value] of Object.entries(BILLING_ENV)) {
    process.env[key] = value;
  }
  delete process.env.RESEND_API_KEY;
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
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function seedWorkspace(role: MemberRole = "admin") {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: `${role}@example.com`,
      workspaceId,
      role: role === "agent" ? "agent" : "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await startWorkspaceTrial(ctx, workspaceId, now);
    return { workspaceId, userId, sessionId };
  });
}

async function addMember(workspaceId: Id<"workspaces">, role: MemberRole) {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: `${role}-member@example.com`,
      workspaceId,
      role: role === "agent" ? "agent" : "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { userId, sessionId };
  });
  return t.withIdentity({ subject: `${ids.userId}|${ids.sessionId}` });
}

function asMember(seed: { userId: Id<"users">; sessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${seed.userId}|${seed.sessionId}` });
}

async function getSubscription(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .unique()
  );
}

async function patchSubscription(
  workspaceId: Id<"workspaces">,
  patch: Record<string, unknown>
): Promise<void> {
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    await ctx.db.patch(row!._id, patch);
  });
}

async function endTrial(workspaceId: Id<"workspaces">): Promise<void> {
  await patchSubscription(workspaceId, { trialEndsAt: Date.now() - 1000 });
}

async function seedConversation(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("conversations", {
      workspaceId,
      status: "open",
      createdAt: now,
      updatedAt: now,
      unreadByAgent: 3,
    });
  });
}

describe("trial", () => {
  it("a new workspace starts a 14-day trial", async () => {
    const seed = await seedWorkspace("admin");
    const before = Date.now();
    const workspaceId = await asMember(seed).mutation(api.workspaces.create, { name: "Second" });

    const subscription = await getSubscription(workspaceId);
    expect(subscription?.status).toBe("trialing");
    expect(subscription!.trialEndsAt - subscription!.trialStartedAt).toBe(TRIAL_DURATION_MS);
    expect(subscription!.trialStartedAt).toBeGreaterThanOrEqual(before);
  });

  it("billing status shows the running trial with full access", async () => {
    const seed = await seedWorkspace("admin");
    const status = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status).toMatchObject({
      status: "trialing",
      access: "full",
      enforced: true,
      configured: true,
      canManage: true,
      hasBillingAccount: false,
    });
    expect(status.trialEndsAt).toBeGreaterThan(Date.now());
  });

  it("an agent sees the billing status but cannot manage it", async () => {
    const seed = await seedWorkspace("admin");
    const agent = await addMember(seed.workspaceId, "agent");
    const status = await agent.query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status.canManage).toBe(false);
  });
});

describe("read-only workspace", () => {
  it("refuses member writes with a readable error once the trial is over", async () => {
    const seed = await seedWorkspace("admin");
    const member = asMember(seed);
    await member.mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "before" });

    await endTrial(seed.workspaceId);

    await expect(
      member.mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "after" })
    ).rejects.toThrow(/read-only because its trial has ended/);
    const status = await member.query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status.access).toBe("read_only");
  });

  it("still lets members read and mark conversations as read", async () => {
    const seed = await seedWorkspace("admin");
    const conversationId = await seedConversation(seed.workspaceId);
    await endTrial(seed.workspaceId);

    await asMember(seed).mutation(api.conversations.markAsRead, {
      id: conversationId,
      readerType: "agent",
    });
    const conversation = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect(conversation?.unreadByAgent).toBe(0);
  });

  it("hides the widget and refuses new widget sessions", async () => {
    const seed = await seedWorkspace("admin");
    const visible = await t.query(api.workspaces.validateOrigin, {
      workspaceId: seed.workspaceId,
      origin: "https://customer.example.com",
    });
    expect(visible.valid).toBe(true);

    await endTrial(seed.workspaceId);

    const hidden = await t.query(api.workspaces.validateOrigin, {
      workspaceId: seed.workspaceId,
      origin: "https://customer.example.com",
    });
    expect(hidden).toEqual({ valid: false, reason: "Workspace subscription is inactive" });
    await expect(
      t.mutation(api.widgetSessions.boot, {
        workspaceId: seed.workspaceId,
        sessionId: "session-1",
        origin: "https://customer.example.com",
      })
    ).rejects.toThrow(/Widget unavailable/);
  });

  it("is not enforced on deployments without Stripe", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const seed = await seedWorkspace("admin");
    await endTrial(seed.workspaceId);

    await asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "ok" });
    const status = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status).toMatchObject({ access: "full", enforced: false, configured: false });
  });

  it("leaves workspaces created before billing untouched", async () => {
    const seed = await seedWorkspace("admin");
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", seed.workspaceId))
        .unique();
      await ctx.db.delete(row!._id);
    });
    await asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "ok" });
  });

  it("opens a trial for existing workspaces by hand, in batches and only once", async () => {
    vi.useFakeTimers();
    const paying = await seedWorkspace("owner");
    await patchSubscription(paying.workspaceId, { status: "active" });
    const legacyIds = await t.run(async (ctx) => {
      const now = Date.now();
      return await Promise.all(
        ["Old 1", "Old 2", "Old 3"].map((name) =>
          ctx.db.insert("workspaces", { name, createdAt: now })
        )
      );
    });

    const first = await t.mutation(
      internal.billing.subscriptions.startTrialsForExistingWorkspaces,
      { batchSize: 2 }
    );
    expect(first.isDone).toBe(false);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    for (const workspaceId of legacyIds) {
      const subscription = await getSubscription(workspaceId);
      expect(subscription).toMatchObject({ status: "trialing" });
      expect(subscription!.trialEndsAt - subscription!.trialStartedAt).toBe(TRIAL_DURATION_MS);
    }
    expect((await getSubscription(paying.workspaceId))?.status).toBe("active");

    // A second run changes nothing
    const again = await t.mutation(
      internal.billing.subscriptions.startTrialsForExistingWorkspaces,
      { batchSize: 10 }
    );
    expect(again).toEqual({ started: 0, isDone: true });
  });
});

describe("lifecycle job", () => {
  it("expires trials, sends two reminders, then deletes the workspace", async () => {
    vi.useFakeTimers();
    const seed = await seedWorkspace("admin");
    const trialEndsAt = (await getSubscription(seed.workspaceId))!.trialEndsAt;

    vi.setSystemTime(trialEndsAt + 60 * 60 * 1000);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    let subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({
      status: "trial_expired",
      readOnlySince: trialEndsAt,
      readOnlyStage: "first_reminder_sent",
    });
    const scheduled = await t.run(async (ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.map((job) => job.args[0])).toContainEqual({
      workspaceId: seed.workspaceId,
      kind: "first",
    });

    // Nothing more until day 60, 30 days before the end of the retention period
    expect(SECOND_REMINDER_AFTER_MS).toBe(60 * 24 * 60 * 60 * 1000);
    vi.setSystemTime(trialEndsAt + SECOND_REMINDER_AFTER_MS - 1000);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.readOnlyStage).toBe("first_reminder_sent");

    vi.setSystemTime(trialEndsAt + SECOND_REMINDER_AFTER_MS);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.readOnlyStage).toBe("second_reminder_sent");

    vi.setSystemTime(trialEndsAt + READ_ONLY_RETENTION_MS);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    subscription = await getSubscription(seed.workspaceId);
    expect(subscription?.readOnlyStage).toBe("deletion_due");

    // Reminder jobs run without e-mail configuration and without throwing
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // 90 days without payment: the workspace and its data are deleted (#60), the
    // subscription row stays as an accounting record
    const after = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(seed.workspaceId),
      members: await ctx.db
        .query("workspaceMembers")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", seed.workspaceId))
        .collect(),
      job: await ctx.db
        .query("dataDeletionJobs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", seed.workspaceId))
        .first(),
    }));
    expect(after.workspace).toBeNull();
    expect(after.members).toEqual([]);
    expect(after.job).toMatchObject({ reason: "retention_expired" });
    expect(after.job?.completedAt).toBeDefined();
    expect(await getSubscription(seed.workspaceId)).not.toBeNull();
  });

  it("waits for the end of the payment retry period before the first reminder", async () => {
    vi.useFakeTimers();
    const seed = await seedWorkspace("admin");
    const failedAt = Date.now();
    await patchSubscription(seed.workspaceId, {
      status: "past_due",
      readOnlySince: failedAt + PAYMENT_GRACE_MS,
      readOnlyStage: "entered",
    });

    vi.setSystemTime(failedAt + PAYMENT_GRACE_MS - 1000);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.readOnlyStage).toBe("entered");

    vi.setSystemTime(failedAt + PAYMENT_GRACE_MS);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.readOnlyStage).toBe("first_reminder_sent");

    vi.setSystemTime(failedAt + PAYMENT_GRACE_MS + SECOND_REMINDER_AFTER_MS);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.readOnlyStage).toBe("second_reminder_sent");

    await t.finishAllScheduledFunctions(vi.runAllTimers);
  });

  it("does not touch running trials or paying workspaces", async () => {
    const trialing = await seedWorkspace("admin");
    const paying = await seedWorkspace("owner");
    await patchSubscription(paying.workspaceId, { status: "active", trialEndsAt: Date.now() - 1 });

    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(trialing.workspaceId))?.status).toBe("trialing");
    expect((await getSubscription(paying.workspaceId))).toMatchObject({ status: "active" });
    expect((await getSubscription(paying.workspaceId))?.readOnlySince).toBeUndefined();
  });

  it("does nothing on deployments without Stripe", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const seed = await seedWorkspace("admin");
    await endTrial(seed.workspaceId);
    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    expect((await getSubscription(seed.workspaceId))?.status).toBe("trialing");
  });
});

type SubscriptionEventOptions = {
  workspaceId?: Id<"workspaces">;
  subscriptionId?: string;
  customerId?: string;
  status: string;
  created: number;
  interval?: "month" | "year";
  cancelAtPeriodEnd?: boolean;
  cancelAt?: number;
};

function subscriptionEvent(type: string, options: SubscriptionEventOptions) {
  return {
    id: `evt_${options.created}_${options.status}`,
    object: "event",
    type,
    created: options.created,
    api_version: Stripe.API_VERSION,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    data: {
      object: {
        id: options.subscriptionId ?? "sub_answel",
        object: "subscription",
        customer: options.customerId ?? "cus_answel",
        status: options.status,
        currency: "eur",
        cancel_at_period_end: options.cancelAtPeriodEnd ?? false,
        cancel_at: options.cancelAt ?? null,
        metadata: options.workspaceId ? { answelWorkspaceId: options.workspaceId } : {},
        items: {
          object: "list",
          data: [
            {
              id: "si_answel",
              object: "subscription_item",
              current_period_end: options.created + 30 * 24 * 3600,
              price: {
                id: options.interval === "year" ? "price_yearly_dummy" : "price_monthly_dummy",
                object: "price",
                recurring: { interval: options.interval ?? "month", interval_count: 1 },
              },
            },
          ],
        },
      },
    },
  };
}

async function postWebhook(event: unknown, secret: string = BILLING_ENV.STRIPE_WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const signature = signer.webhooks.generateTestHeaderString({ payload, secret });
  return await t.fetch("/api/stripe/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": signature },
    body: payload,
  });
}

describe("Stripe webhook", () => {
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  it("rejects a delivery without signature or with a wrong one", async () => {
    const seed = await seedWorkspace("admin");
    const event = subscriptionEvent("customer.subscription.created", {
      workspaceId: seed.workspaceId,
      status: "active",
      created: nowSeconds(),
    });

    const unsigned = await t.fetch("/api/stripe/webhook", {
      method: "POST",
      body: JSON.stringify(event),
    });
    expect(unsigned.status).toBe(400);

    const forged = await postWebhook(event, "whsec_other");
    expect(forged.status).toBe(400);
    expect((await getSubscription(seed.workspaceId))?.status).toBe("trialing");
  });

  it("returns 500 while the webhook secret is not configured", async () => {
    const seed = await seedWorkspace("admin");
    delete process.env.STRIPE_WEBHOOK_SECRET;
    const response = await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "active",
        created: nowSeconds(),
      })
    );
    expect(response.status).toBe(500);
  });

  it("activates the subscription, then follows a failed payment and the cancellation", async () => {
    const seed = await seedWorkspace("admin");
    await patchSubscription(seed.workspaceId, {
      status: "trial_expired",
      trialEndsAt: Date.now() - 1000,
      readOnlySince: Date.now() - 1000,
      readOnlyStage: "first_reminder_sent",
    });

    const created = nowSeconds();
    const activated = await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "active",
        created,
        interval: "year",
      })
    );
    expect(activated.status).toBe(200);
    let subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({
      status: "active",
      stripeCustomerId: "cus_answel",
      stripeSubscriptionId: "sub_answel",
      stripePriceId: "price_yearly_dummy",
      billingInterval: "year",
      currency: "eur",
      currentPeriodEnd: (created + 30 * 24 * 3600) * 1000,
    });
    expect(subscription?.readOnlySince).toBeUndefined();
    expect(subscription?.readOnlyStage).toBeUndefined();
    await asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "paid" });

    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "past_due",
        created: created + 10,
      })
    );
    subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({ status: "past_due", readOnlyStage: "entered" });
    // Stripe retries for 7 days: full access until then
    expect(subscription!.readOnlySince!).toBeGreaterThan(Date.now() + PAYMENT_GRACE_MS - 60_000);
    await asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "retry" });
    const widget = await t.query(api.workspaces.validateOrigin, {
      workspaceId: seed.workspaceId,
      origin: "https://customer.example.com",
    });
    expect(widget.valid).toBe(true);

    // Another update during the retries does not push the date back
    const graceEnd = subscription!.readOnlySince!;
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "past_due",
        created: created + 15,
      })
    );
    expect((await getSubscription(seed.workspaceId))?.readOnlySince).toBe(graceEnd);

    // Retry period over
    await patchSubscription(seed.workspaceId, { readOnlySince: Date.now() - 1000 });
    await expect(
      asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "unpaid" })
    ).rejects.toThrow(/last payment failed/);

    await postWebhook(
      subscriptionEvent("customer.subscription.deleted", {
        workspaceId: seed.workspaceId,
        status: "canceled",
        created: created + 20,
      })
    );
    subscription = await getSubscription(seed.workspaceId);
    expect(subscription?.status).toBe("canceled");
    await expect(
      asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "gone" })
    ).rejects.toThrow(/subscription has ended/);
  });

  it("ignores events delivered out of order", async () => {
    const seed = await seedWorkspace("admin");
    const created = nowSeconds();
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "active",
        created,
      })
    );
    const late = await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "incomplete",
        created: created - 60,
      })
    );
    expect(late.status).toBe(200);
    expect((await getSubscription(seed.workspaceId))?.stripeSubscriptionStatus).toBe("active");
  });

  it("finds the workspace from the subscription id when metadata is missing", async () => {
    const seed = await seedWorkspace("admin");
    const created = nowSeconds();
    await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "active",
        created,
      })
    );
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", { status: "unpaid", created: created + 5 })
    );
    const subscription = await getSubscription(seed.workspaceId);
    expect(subscription?.status).toBe("past_due");
    // `unpaid`: Stripe has stopped retrying, read-only right away
    expect(subscription!.readOnlySince!).toBeLessThanOrEqual(Date.now());
  });

  it("keeps full access after a cancellation until the end of the paid period", async () => {
    const seed = await seedWorkspace("admin");
    const created = nowSeconds();
    await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "active",
        created,
      })
    );
    // Cancellation requested in the portal: Stripe keeps the subscription active
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "active",
        created: created + 5,
        cancelAtPeriodEnd: true,
      })
    );
    let subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
    expect(subscription?.readOnlySince).toBeUndefined();
    await asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "still" });

    // End of the paid period
    await postWebhook(
      subscriptionEvent("customer.subscription.deleted", {
        workspaceId: seed.workspaceId,
        status: "canceled",
        created: created + 10,
        cancelAtPeriodEnd: true,
      })
    );
    subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({
      status: "canceled",
      readOnlyStage: "entered",
      // Kept so founder pricing (#63) can reuse it
      stripePriceId: "price_monthly_dummy",
    });
    expect(subscription!.readOnlySince!).toBeLessThanOrEqual(Date.now());
    await expect(
      asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "ended" })
    ).rejects.toThrow(/subscription has ended/);
  });

  it("treats a portal cancellation stored in cancel_at as ending at the period end", async () => {
    const seed = await seedWorkspace("admin");
    const created = nowSeconds();
    await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        workspaceId: seed.workspaceId,
        status: "active",
        created,
      })
    );
    // Flexible billing mode: the portal sets `cancel_at` and leaves `cancel_at_period_end` false
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "active",
        created: created + 5,
        cancelAt: created + 30 * 24 * 3600,
      })
    );
    const subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
    expect(subscription?.readOnlySince).toBeUndefined();
  });

  it("ignores Stripe events that do not belong to an answel workspace", async () => {
    const seed = await seedWorkspace("admin");
    const response = await postWebhook(
      subscriptionEvent("customer.subscription.created", {
        subscriptionId: "sub_unknown",
        customerId: "cus_unknown",
        status: "active",
        created: nowSeconds(),
      })
    );
    expect(response.status).toBe(200);
    expect((await getSubscription(seed.workspaceId))?.status).toBe("trialing");
  });

  it("keeps the trial when the first payment never succeeds", async () => {
    const seed = await seedWorkspace("admin");
    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "incomplete_expired",
        created: nowSeconds(),
      })
    );
    const subscription = await getSubscription(seed.workspaceId);
    expect(subscription?.status).toBe("trialing");
    expect(subscription?.stripeSubscriptionStatus).toBe("incomplete_expired");
  });

  it("links the customer and subscription when Checkout completes", async () => {
    const seed = await seedWorkspace("admin");
    const response = await postWebhook({
      id: "evt_checkout",
      object: "event",
      type: "checkout.session.completed",
      created: nowSeconds(),
      api_version: Stripe.API_VERSION,
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: {
        object: {
          id: "cs_test_answel",
          object: "checkout.session",
          mode: "subscription",
          customer: "cus_checkout",
          subscription: "sub_checkout",
          client_reference_id: seed.workspaceId,
          metadata: { answelWorkspaceId: seed.workspaceId },
        },
      },
    });
    expect(response.status).toBe(200);
    expect(await getSubscription(seed.workspaceId)).toMatchObject({
      status: "trialing",
      stripeCustomerId: "cus_checkout",
      stripeSubscriptionId: "sub_checkout",
    });
  });
});

type StripeRequest = { url: string; method: string; body: URLSearchParams };

function stubStripeApi(responses: Record<string, unknown>): StripeRequest[] {
  const requests: StripeRequest[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url).pathname;
    requests.push({
      url,
      method: init?.method ?? "GET",
      body: new URLSearchParams(typeof init?.body === "string" ? init.body : ""),
    });
    const body = responses[path];
    if (!body) {
      return new Response(JSON.stringify({ error: { message: `unexpected ${path}` } }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json", "request-id": "req_test" },
    });
  });
  return requests;
}

describe("Stripe Checkout and portal", () => {
  it("creates the customer once and opens a monthly Checkout session", async () => {
    const seed = await seedWorkspace("admin");
    const requests = stubStripeApi({
      "/v1/customers": { id: "cus_new", object: "customer" },
      "/v1/checkout/sessions": {
        id: "cs_test_1",
        object: "checkout.session",
        url: "https://checkout.stripe.com/c/pay/cs_test_1",
      },
    });

    const result = await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
    });

    expect(result.url).toBe("https://checkout.stripe.com/c/pay/cs_test_1");
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      "/v1/customers",
      "/v1/checkout/sessions",
    ]);
    expect(requests[0].body.get("metadata[answelWorkspaceId]")).toBe(seed.workspaceId);
    const checkout = requests[1].body;
    expect(checkout.get("mode")).toBe("subscription");
    expect(checkout.get("customer")).toBe("cus_new");
    expect(checkout.get("line_items[0][price]")).toBe(BILLING_ENV.STRIPE_PRICE_ID_MONTHLY);
    expect(checkout.get("automatic_tax[enabled]")).toBe("true");
    expect(checkout.get("currency")).toBe("eur");
    expect(checkout.get("managed_payments[enabled]")).toBe("true");
    expect(checkout.get("tax_id_collection[enabled]")).toBe("true");
    expect(checkout.get("subscription_data[metadata][answelWorkspaceId]")).toBe(seed.workspaceId);
    expect(checkout.get("success_url")).toBe(
      "https://app.example.com/settings?section=billing&checkout=success&session_id={CHECKOUT_SESSION_ID}"
    );
    expect((await getSubscription(seed.workspaceId))?.stripeCustomerId).toBe("cus_new");

    // A second checkout reuses the customer
    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "year",
      billingCountry: "other",
    });
    expect(requests.slice(2).map((request) => new URL(request.url).pathname)).toEqual([
      "/v1/checkout/sessions",
    ]);
    expect(requests[2].body.get("line_items[0][price]")).toBe(BILLING_ENV.STRIPE_PRICE_ID_YEARLY);
    expect(requests[2].body.get("currency")).toBe("usd");
  });

  it("keeps the remaining trial days, unless less than 48 hours are left", async () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    expect(checkoutTrialEnd(now + 10 * 24 * 3_600_000, now)).toBe((now + 10 * 24 * 3_600_000) / 1000);
    expect(checkoutTrialEnd(now + 47 * 3_600_000, now)).toBeUndefined();
    expect(checkoutTrialEnd(now + MIN_CHECKOUT_TRIAL_MS, now)).toBe((now + MIN_CHECKOUT_TRIAL_MS) / 1000);
    expect(checkoutTrialEnd(null, now)).toBeUndefined();

    const seed = await seedWorkspace("admin");
    const requests = stubStripeApi({
      "/v1/customers": { id: "cus_trial", object: "customer" },
      "/v1/checkout/sessions": { id: "cs_t", object: "checkout.session", url: "https://checkout.stripe.com/t" },
    });
    const trialEndsAt = (await getSubscription(seed.workspaceId))!.trialEndsAt;
    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
    });
    expect(requests[1].body.get("subscription_data[trial_end]")).toBe(
      String(Math.floor(trialEndsAt / 1000))
    );

    // One day left: the customer is charged right away
    await patchSubscription(seed.workspaceId, { trialEndsAt: Date.now() + 24 * 3_600_000 });
    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
    });
    expect(requests[2].body.get("subscription_data[trial_end]")).toBeNull();

    // Trial over: no trial either
    await endTrial(seed.workspaceId);
    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
    });
    expect(requests[3].body.get("subscription_data[trial_end]")).toBeNull();
  });

  it("charges in euros for the EEA, Switzerland and the UK, in dollars elsewhere", async () => {
    expect(currencyForBillingCountry("FR")).toBe("eur");
    expect(currencyForBillingCountry("no")).toBe("eur");
    expect(currencyForBillingCountry("CH")).toBe("eur");
    expect(currencyForBillingCountry("GB")).toBe("eur");
    expect(currencyForBillingCountry("US")).toBe("usd");
    expect(currencyForBillingCountry("CA")).toBe("usd");
    expect(currencyForBillingCountry("OTHER")).toBe("usd");

    const seed = await seedWorkspace("admin");
    stubStripeApi({});
    await expect(
      asMember(seed).action(api.billing.stripe.createCheckoutSession, {
        workspaceId: seed.workspaceId,
        interval: "month",
        billingCountry: "",
      })
    ).rejects.toThrow(/Select a billing country/);
  });

  it("works while the workspace is read-only, so it can pay", async () => {
    const seed = await seedWorkspace("admin");
    await endTrial(seed.workspaceId);
    stubStripeApi({
      "/v1/customers": { id: "cus_new", object: "customer" },
      "/v1/checkout/sessions": { id: "cs_2", object: "checkout.session", url: "https://checkout.stripe.com/x" },
    });
    const result = await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
    });
    expect(result.url).toBe("https://checkout.stripe.com/x");
  });

  it("refuses a second subscription and members without the permission", async () => {
    const seed = await seedWorkspace("admin");
    const agent = await addMember(seed.workspaceId, "agent");
    stubStripeApi({});

    await expect(
      agent.action(api.billing.stripe.createCheckoutSession, {
        workspaceId: seed.workspaceId,
        interval: "month",
        billingCountry: "FR",
      })
    ).rejects.toThrow(/Permission denied/);

    await patchSubscription(seed.workspaceId, {
      status: "active",
      stripeCustomerId: "cus_paid",
      stripeSubscriptionId: "sub_paid",
    });
    await expect(
      asMember(seed).action(api.billing.stripe.createCheckoutSession, {
        workspaceId: seed.workspaceId,
        interval: "month",
        billingCountry: "FR",
      })
    ).rejects.toThrow(/already has a subscription/);
  });

  it("opens the customer portal only once a billing account exists", async () => {
    const seed = await seedWorkspace("admin");
    const requests = stubStripeApi({
      "/v1/billing_portal/sessions": {
        id: "bps_1",
        object: "billing_portal.session",
        url: "https://billing.stripe.com/p/session/test",
      },
    });

    await expect(
      asMember(seed).action(api.billing.stripe.createPortalSession, {
        workspaceId: seed.workspaceId,
      })
    ).rejects.toThrow(/no billing account yet/);

    await patchSubscription(seed.workspaceId, { stripeCustomerId: "cus_portal" });
    const result = await asMember(seed).action(api.billing.stripe.createPortalSession, {
      workspaceId: seed.workspaceId,
    });
    expect(result.url).toBe("https://billing.stripe.com/p/session/test");
    expect(requests[0].body.get("customer")).toBe("cus_portal");
    expect(requests[0].body.get("return_url")).toBe(
      "https://app.example.com/settings?section=billing"
    );
  });
});


describe("prepaid packs of AI replies (#49)", () => {
  const PACK_ENV = {
    STRIPE_PRICE_ID_AI_PACK_1000: "price_pack_1000",
    STRIPE_PRICE_ID_AI_PACK_5000: "price_pack_5000",
    STRIPE_PRICE_ID_AI_PACK_20000: "price_pack_20000",
  };

  beforeEach(() => {
    Object.assign(process.env, PACK_ENV);
  });

  afterEach(() => {
    for (const key of Object.keys(PACK_ENV)) {
      delete process.env[key];
    }
  });

  function packSessionEvent(
    type: string,
    workspaceId: Id<"workspaces">,
    paymentStatus: "paid" | "unpaid"
  ) {
    return {
      id: `evt_pack_${type}_${paymentStatus}`,
      object: "event",
      type,
      created: Math.floor(Date.now() / 1000),
      api_version: Stripe.API_VERSION,
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: {
        object: {
          id: "cs_pack",
          object: "checkout.session",
          mode: "payment",
          payment_status: paymentStatus,
          customer: "cus_answel",
          metadata: { answelWorkspaceId: workspaceId, answelAIPack: "5000" },
        },
      },
    };
  }

  async function packCount(workspaceId: Id<"workspaces">) {
    return await t.run(async (ctx) =>
      (
        await ctx.db
          .query("aiReplyPacks")
          .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspaceId))
          .collect()
      ).map((pack) => pack.remaining)
    );
  }

  it("opens a one-time Managed Payments Checkout in the workspace currency", async () => {
    const seed = await seedWorkspace("admin");
    await patchSubscription(seed.workspaceId, { stripeCustomerId: "cus_answel", currency: "usd" });
    const requests = stubStripeApi({
      "/v1/checkout/sessions": {
        id: "cs_pack",
        object: "checkout.session",
        url: "https://checkout.stripe.com/c/pay/cs_pack",
      },
    });
    const result = await asMember(seed).action(api.billing.stripe.createAIPackCheckoutSession, {
      workspaceId: seed.workspaceId,
      packKey: "5000",
      billingCountry: "FR",
    });
    expect(result.url).toBe("https://checkout.stripe.com/c/pay/cs_pack");
    const body = requests.find((request) => request.url.endsWith("/v1/checkout/sessions"))!.body;
    expect(body.get("mode")).toBe("payment");
    expect(body.get("managed_payments[enabled]")).toBe("true");
    // Already billed in dollars: the country chosen does not change it
    expect(body.get("currency")).toBe("usd");
    expect(body.get("line_items[0][price]")).toBe("price_pack_5000");
    expect(body.get("metadata[answelAIPack]")).toBe("5000");
    // Back to the AI Agent hub, where the pack offer and its confirmation are shown
    expect(body.get("success_url")).toContain("/ai-agent?tab=support&pack=success");
  });

  it("refuses an agent without the billing permission", async () => {
    const seed = await seedWorkspace("agent");
    stubStripeApi({});
    await expect(
      asMember(seed).action(api.billing.stripe.createAIPackCheckoutSession, {
        workspaceId: seed.workspaceId,
        packKey: "1000",
        billingCountry: "FR",
      })
    ).rejects.toThrow();
  });

  it("credits the pack once it is paid, once", async () => {
    const seed = await seedWorkspace("admin");
    await postWebhook(packSessionEvent("checkout.session.completed", seed.workspaceId, "unpaid"));
    expect(await packCount(seed.workspaceId)).toEqual([]);

    await postWebhook(
      packSessionEvent("checkout.session.async_payment_succeeded", seed.workspaceId, "paid")
    );
    await postWebhook(packSessionEvent("checkout.session.completed", seed.workspaceId, "paid"));
    expect(await packCount(seed.workspaceId)).toEqual([5000]);
  });
});

describe("prepaid e-mail packs (#184)", () => {
  const PACK_ENV = {
    STRIPE_PRICE_ID_EMAIL_PACK_10000: "price_email_10000",
    STRIPE_PRICE_ID_EMAIL_PACK_50000: "price_email_50000",
    STRIPE_PRICE_ID_EMAIL_PACK_200000: "price_email_200000",
  };

  beforeEach(() => {
    Object.assign(process.env, PACK_ENV);
  });

  afterEach(() => {
    for (const key of Object.keys(PACK_ENV)) {
      delete process.env[key];
    }
  });

  async function emailPacks(workspaceId: Id<"workspaces">) {
    return await t.run(async (ctx) =>
      (
        await ctx.db
          .query("emailCreditPacks")
          .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspaceId))
          .collect()
      ).map((pack) => pack.remaining)
    );
  }

  it("opens a one-time Checkout for a subscribed workspace, in its currency", async () => {
    const seed = await seedWorkspace("admin");
    await patchSubscription(seed.workspaceId, {
      status: "active",
      stripeSubscriptionId: "sub_answel",
      stripeCustomerId: "cus_answel",
      currency: "eur",
    });
    const requests = stubStripeApi({
      "/v1/checkout/sessions": {
        id: "cs_email",
        object: "checkout.session",
        url: "https://checkout.stripe.com/c/pay/cs_email",
      },
    });
    const result = await asMember(seed).action(api.billing.stripe.createEmailPackCheckoutSession, {
      workspaceId: seed.workspaceId,
      packKey: "50000",
    });
    expect(result.url).toBe("https://checkout.stripe.com/c/pay/cs_email");
    const body = requests.find((request) => request.url.endsWith("/v1/checkout/sessions"))!.body;
    expect(body.get("mode")).toBe("payment");
    expect(body.get("currency")).toBe("eur");
    expect(body.get("line_items[0][price]")).toBe("price_email_50000");
    expect(body.get("metadata[answelEmailPack]")).toBe("50000");
    expect(body.get("success_url")).toContain("section=email-domains");
  });

  it("refuses a trial without a card", async () => {
    const seed = await seedWorkspace("admin");
    stubStripeApi({});
    await expect(
      asMember(seed).action(api.billing.stripe.createEmailPackCheckoutSession, {
        workspaceId: seed.workspaceId,
        packKey: "10000",
        billingCountry: "FR",
      })
    ).rejects.toThrow("Subscribe to buy e-mail packs.");
  });

  it("credits the e-mail pack once it is paid, once", async () => {
    const seed = await seedWorkspace("admin");
    const event = {
      id: "evt_email_pack",
      object: "event",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      api_version: Stripe.API_VERSION,
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: {
        object: {
          id: "cs_email",
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          customer: "cus_answel",
          metadata: { answelWorkspaceId: seed.workspaceId, answelEmailPack: "10000" },
        },
      },
    };
    await postWebhook(event);
    await postWebhook({ ...event, id: "evt_email_pack_again" });
    expect(await emailPacks(seed.workspaceId)).toEqual([10_000]);
  });
});

describe("refund or lost dispute on a subscription payment (#137)", () => {
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  function chargeEvent(
    type: "charge.refunded" | "charge.dispute.closed",
    options: { created: number; refunded?: boolean; disputeStatus?: string; paymentIntent?: string }
  ) {
    const object =
      type === "charge.refunded"
        ? {
            id: "ch_answel",
            object: "charge",
            customer: "cus_answel",
            payment_intent: options.paymentIntent ?? "pi_subscription",
            refunded: options.refunded ?? true,
          }
        : {
            id: "dp_answel",
            object: "dispute",
            charge: "ch_answel",
            payment_intent: options.paymentIntent ?? "pi_subscription",
            status: options.disputeStatus ?? "lost",
          };
    return {
      id: `evt_${type}_${options.created}`,
      object: "event",
      type,
      created: options.created,
      api_version: Stripe.API_VERSION,
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: { object },
    };
  }

  function invoicePayments(subscriptionId: string | null) {
    return {
      object: "list",
      has_more: false,
      data: [
        {
          id: "inpay_answel",
          object: "invoice_payment",
          invoice: {
            id: "in_answel",
            object: "invoice",
            parent: subscriptionId
              ? { type: "subscription_details", subscription_details: { subscription: subscriptionId } }
              : null,
          },
        },
      ],
    };
  }

  async function seedFounderSubscriber() {
    const seed = await seedWorkspace("admin");
    await patchSubscription(seed.workspaceId, {
      status: "active",
      stripeCustomerId: "cus_answel",
      stripeSubscriptionId: "sub_answel",
      founderPricing: true,
      lastStripeEventAt: (nowSeconds() - 100) * 1000,
    });
    return seed;
  }

  it("ends the subscription at once after a full refund, in answel and in Stripe", async () => {
    const seed = await seedFounderSubscriber();
    const requests = stubStripeApi({
      "/v1/invoice_payments": invoicePayments("sub_answel"),
      "/v1/subscriptions/sub_answel": { id: "sub_answel", object: "subscription", status: "active" },
    });

    const response = await postWebhook(chargeEvent("charge.refunded", { created: nowSeconds() }));
    expect(response.status).toBe(200);

    const subscription = await getSubscription(seed.workspaceId);
    expect(subscription).toMatchObject({
      status: "canceled",
      canceledForNonPayment: false,
      paymentReversal: { stripeSubscriptionId: "sub_answel", reason: "refund" },
    });
    expect(subscription!.readOnlySince!).toBeLessThanOrEqual(Date.now());
    expect(keepsFounderPrice(subscription!, Date.now())).toBe(false);
    await expect(
      asMember(seed).mutation(api.tags.create, { workspaceId: seed.workspaceId, name: "refunded" })
    ).rejects.toThrow(/subscription has ended/);

    const lookup = requests.find((request) => request.url.includes("/v1/invoice_payments"));
    expect(new URL(lookup!.url).searchParams.get("payment[payment_intent]")).toBe("pi_subscription");
    const cancel = requests.find(
      (request) => request.method === "DELETE" && request.url.includes("/v1/subscriptions/sub_answel")
    );
    expect(cancel).toBeDefined();
  });

  it("ends the subscription after a lost dispute, not after a won one", async () => {
    const seed = await seedFounderSubscriber();
    stubStripeApi({
      "/v1/invoice_payments": invoicePayments("sub_answel"),
      "/v1/subscriptions/sub_answel": { id: "sub_answel", object: "subscription", status: "active" },
    });

    await postWebhook(
      chargeEvent("charge.dispute.closed", { created: nowSeconds(), disputeStatus: "won" })
    );
    expect((await getSubscription(seed.workspaceId))?.status).toBe("active");

    await postWebhook(chargeEvent("charge.dispute.closed", { created: nowSeconds() }));
    expect(await getSubscription(seed.workspaceId)).toMatchObject({
      status: "canceled",
      paymentReversal: { reason: "dispute_lost" },
    });
  });

  it("ignores a partial refund and a payment that is not a subscription invoice", async () => {
    const seed = await seedFounderSubscriber();
    const requests = stubStripeApi({ "/v1/invoice_payments": invoicePayments(null) });

    await postWebhook(chargeEvent("charge.refunded", { created: nowSeconds(), refunded: false }));
    expect(requests).toHaveLength(0);

    // An AI reply pack is paid without an invoice of the subscription
    await postWebhook(chargeEvent("charge.refunded", { created: nowSeconds() }));
    expect((await getSubscription(seed.workspaceId))?.status).toBe("active");
  });

  it("does not let a later Stripe snapshot reactivate the ended subscription", async () => {
    const seed = await seedFounderSubscriber();
    stubStripeApi({
      "/v1/invoice_payments": invoicePayments("sub_answel"),
      "/v1/subscriptions/sub_answel": { id: "sub_answel", object: "subscription", status: "canceled" },
    });
    const created = nowSeconds();
    await postWebhook(chargeEvent("charge.refunded", { created }));

    await postWebhook(
      subscriptionEvent("customer.subscription.updated", {
        workspaceId: seed.workspaceId,
        status: "active",
        created: created + 5,
      })
    );
    expect((await getSubscription(seed.workspaceId))?.status).toBe("canceled");

    // Stripe's own cancellation event then keeps it ended, founder price lost
    await postWebhook(
      subscriptionEvent("customer.subscription.deleted", {
        workspaceId: seed.workspaceId,
        status: "canceled",
        created: created + 10,
      })
    );
    const subscription = await getSubscription(seed.workspaceId);
    expect(subscription?.status).toBe("canceled");
    expect(keepsFounderPrice(subscription!, Date.now())).toBe(false);
  });

  it("leaves the current subscription alone when an older one's payment is refunded", async () => {
    const seed = await seedFounderSubscriber();
    stubStripeApi({ "/v1/invoice_payments": invoicePayments("sub_old") });
    await postWebhook(chargeEvent("charge.refunded", { created: nowSeconds() }));
    expect((await getSubscription(seed.workspaceId))?.status).toBe("active");
  });
});
