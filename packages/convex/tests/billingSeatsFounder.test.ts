import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { READ_ONLY_RETENTION_MS, startWorkspaceTrial } from "../convex/billing/access";
import { FOUNDER_OFFER_ENDS_AT, extraSeats } from "../convex/billing/config";

const modules = import.meta.glob("../convex/**/*.ts");

// Dummy values: no request ever reaches Stripe, `fetch` is stubbed where the SDK would call it.
const BILLING_ENV = {
  STRIPE_SECRET_KEY: "sk_test_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_dummy",
  STRIPE_PRICE_ID_MONTHLY: "price_monthly",
  STRIPE_PRICE_ID_YEARLY: "price_yearly",
  STRIPE_PRICE_ID_SEAT_MONTHLY: "price_seat_monthly",
  STRIPE_PRICE_ID_SEAT_YEARLY: "price_seat_yearly",
  STRIPE_PRICE_ID_FOUNDER_MONTHLY: "price_founder_monthly",
  STRIPE_PRICE_ID_FOUNDER_YEARLY: "price_founder_yearly",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
} as const;
const ENV_KEYS = [...Object.keys(BILLING_ENV), "RESEND_API_KEY"];

const signer = new Stripe(BILLING_ENV.STRIPE_SECRET_KEY);

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  Object.assign(process.env, BILLING_ENV);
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

let userCounter = 0;

async function seedWorkspace() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    userCounter += 1;
    const userId = await ctx.db.insert("users", {
      email: `admin${userCounter}@example.com`,
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", { userId, expirationTime: now + 3_600_000 });
    await startWorkspaceTrial(ctx, workspaceId, now);
    return { workspaceId, userId, sessionId };
  });
}

function asMember(seed: { userId: Id<"users">; sessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${seed.userId}|${seed.sessionId}` });
}

/** Create users that are not yet members of the workspace. */
async function createUsers(workspaceId: Id<"workspaces">, count: number): Promise<Id<"users">[]> {
  return await t.run(async (ctx) => {
    const ids: Id<"users">[] = [];
    for (let i = 0; i < count; i += 1) {
      userCounter += 1;
      ids.push(
        await ctx.db.insert("users", {
          email: `user${userCounter}@example.com`,
          workspaceId,
          role: "agent",
          createdAt: Date.now(),
        })
      );
    }
    return ids;
  });
}

/** Add members directly, without going through the mutations (no seat sync). */
async function insertMembers(workspaceId: Id<"workspaces">, count: number): Promise<void> {
  const userIds = await createUsers(workspaceId, count);
  await t.run(async (ctx) => {
    for (const userId of userIds) {
      await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "agent", createdAt: Date.now() });
    }
  });
}

async function getSubscription(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .unique()
  );
}

async function patchSubscription(workspaceId: Id<"workspaces">, patch: Record<string, unknown>) {
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    await ctx.db.patch(row!._id, patch);
  });
}

async function setFounderSlotsTaken(value: number): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.db.insert("billingCounters", { key: "founder_slots", value, updatedAt: Date.now() });
  });
}

async function founderSlotsTaken(): Promise<number> {
  return await t.run(async (ctx) => {
    const counter = await ctx.db
      .query("billingCounters")
      .withIndex("by_key", (q) => q.eq("key", "founder_slots"))
      .unique();
    return counter?.value ?? 0;
  });
}

type StripeRequest = { method: string; path: string; query: URLSearchParams; body: URLSearchParams };

/** Stub the Stripe API. `responses` is keyed by "METHOD /path". */
function stubStripeApi(responses: Record<string, unknown | (() => unknown)>): StripeRequest[] {
  const requests: StripeRequest[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";
    const parsed = new URL(url);
    const path = parsed.pathname;
    requests.push({ method, path, query: parsed.searchParams, body: new URLSearchParams(typeof init?.body === "string" ? init.body : "") });
    const response = responses[`${method} ${path}`];
    if (response === undefined) {
      return new Response(JSON.stringify({ error: { message: `unexpected ${method} ${path}` } }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    const body = typeof response === "function" ? (response as () => unknown)() : response;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json", "request-id": "req_test" },
    });
  });
  return requests;
}

type Item = { id: string; price: string; quantity: number; interval?: "month" | "year" };

function subscriptionObject(options: {
  status: string;
  items: Item[];
  workspaceId?: Id<"workspaces">;
  cancellationReason?: string;
}) {
  const created = Math.floor(Date.now() / 1000);
  return {
    id: "sub_answel",
    object: "subscription",
    customer: "cus_answel",
    status: options.status,
    currency: "eur",
    cancel_at_period_end: false,
    cancel_at: null,
    cancellation_details: { reason: options.cancellationReason ?? null },
    metadata: options.workspaceId ? { answelWorkspaceId: options.workspaceId } : {},
    items: {
      object: "list",
      data: options.items.map((item) => ({
        id: item.id,
        object: "subscription_item",
        quantity: item.quantity,
        current_period_end: created + 30 * 24 * 3600,
        price: {
          id: item.price,
          object: "price",
          recurring: { interval: item.interval ?? "month", interval_count: 1, usage_type: "licensed" },
        },
      })),
    },
  };
}

let eventCounter = 0;

async function postSubscriptionEvent(type: string, subscription: unknown) {
  eventCounter += 1;
  const event = {
    id: `evt_${eventCounter}`,
    object: "event",
    type,
    created: Math.floor(Date.now() / 1000) + eventCounter,
    api_version: Stripe.API_VERSION,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    data: { object: subscription },
  };
  const payload = JSON.stringify(event);
  const signature = signer.webhooks.generateTestHeaderString({
    payload,
    secret: BILLING_ENV.STRIPE_WEBHOOK_SECRET,
  });
  const response = await t.fetch("/api/stripe/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": signature },
    body: payload,
  });
  expect(response.status).toBe(200);
}

const CHECKOUT_RESPONSES = {
  "POST /v1/customers": { id: "cus_answel", object: "customer" },
  "POST /v1/checkout/sessions": {
    id: "cs_test",
    object: "checkout.session",
    url: "https://checkout.stripe.com/c/pay/cs_test",
  },
};

async function checkout(seed: Awaited<ReturnType<typeof seedWorkspace>>, interval: "month" | "year" = "month") {
  const requests = stubStripeApi(CHECKOUT_RESPONSES);
  await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
    workspaceId: seed.workspaceId,
    interval,
    billingCountry: "FR",
  });
  vi.restoreAllMocks();
  const session = requests.find((request) => request.path === "/v1/checkout/sessions");
  return session!.body;
}

describe("seats beyond the 3 included", () => {
  it("counts paid seats from the 4th member", () => {
    expect(extraSeats(1)).toBe(0);
    expect(extraSeats(3)).toBe(0);
    expect(extraSeats(4)).toBe(1);
    expect(extraSeats(6)).toBe(3);
  });

  it("bills members beyond 3 at checkout, as a second line", async () => {
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 2);
    let body = await checkout(seed);
    expect(body.get("line_items[1][price]")).toBeNull();

    await insertMembers(seed.workspaceId, 2);
    body = await checkout(seed, "year");
    expect(body.get("line_items[0][price]")).toBe("price_founder_yearly");
    expect(body.get("line_items[1][price]")).toBe("price_seat_yearly");
    expect(body.get("line_items[1][quantity]")).toBe("2");
    expect(body.get("managed_payments[enabled]")).toBe("true");
    expect(body.get("tax_id_collection[enabled]")).toBe("true");
  });

  it("shows members, pending invitations and paid seats on the billing status", async () => {
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 3);
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaceInvitations", {
        workspaceId: seed.workspaceId,
        email: "new@example.com",
        role: "agent",
        invitedBy: seed.userId,
        status: "pending",
        createdAt: Date.now(),
      });
    });
    const status = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status.seats).toEqual({ members: 4, pendingInvitations: 1, included: 3, paid: 1 });
  });

  it("adds a seat to the subscription when a 4th member joins, and removes it when they leave", async () => {
    vi.useFakeTimers();
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 2);
    await patchSubscription(seed.workspaceId, {
      status: "active",
      stripeCustomerId: "cus_answel",
      stripeSubscriptionId: "sub_answel",
    });
    const [newcomer] = await createUsers(seed.workspaceId, 1);

    // 4th member: the subscription has no seat item yet
    let requests = stubStripeApi({
      "GET /v1/subscriptions/sub_answel": subscriptionObject({
        status: "active",
        items: [{ id: "si_base", price: "price_monthly", quantity: 1 }],
      }),
      "POST /v1/subscription_items": { id: "si_seat", object: "subscription_item", quantity: 1 },
    });
    const membershipId = await asMember(seed).mutation(api.workspaceMembers.add, {
      workspaceId: seed.workspaceId,
      userId: newcomer,
      role: "agent",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const create = requests.find((request) => request.method === "POST");
    expect(create?.path).toBe("/v1/subscription_items");
    expect(create?.body.get("subscription")).toBe("sub_answel");
    expect(create?.body.get("price")).toBe("price_seat_monthly");
    expect(create?.body.get("quantity")).toBe("1");
    // Charged right away, prorated
    expect(create?.body.get("proration_behavior")).toBe("always_invoice");
    expect((await getSubscription(seed.workspaceId))?.seatQuantity).toBe(1);
    vi.restoreAllMocks();

    // They leave: the seat item goes, without credit
    requests = stubStripeApi({
      "GET /v1/subscriptions/sub_answel": subscriptionObject({
        status: "active",
        items: [
          { id: "si_base", price: "price_monthly", quantity: 1 },
          { id: "si_seat", price: "price_seat_monthly", quantity: 1 },
        ],
      }),
      "DELETE /v1/subscription_items/si_seat": { id: "si_seat", object: "subscription_item", deleted: true },
    });
    await asMember(seed).mutation(api.workspaceMembers.remove, { membershipId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const removal = requests.find((request) => request.method === "DELETE");
    expect(removal?.path).toBe("/v1/subscription_items/si_seat");
    expect(
      removal?.query.get("proration_behavior") ?? removal?.body.get("proration_behavior")
    ).toBe("none");
    expect((await getSubscription(seed.workspaceId))?.seatQuantity).toBe(0);
  });

  it("changes the quantity of the seat item, without charge during the trial", async () => {
    vi.useFakeTimers();
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 4);
    await patchSubscription(seed.workspaceId, {
      status: "active",
      stripeCustomerId: "cus_answel",
      stripeSubscriptionId: "sub_answel",
    });
    const requests = stubStripeApi({
      "GET /v1/subscriptions/sub_answel": subscriptionObject({
        status: "trialing",
        items: [
          { id: "si_base", price: "price_yearly", quantity: 1, interval: "year" },
          { id: "si_seat", price: "price_seat_yearly", quantity: 1, interval: "year" },
        ],
      }),
      "POST /v1/subscription_items/si_seat": { id: "si_seat", object: "subscription_item", quantity: 2 },
    });
    await t.action(internal.billing.stripe.syncSeats, { workspaceId: seed.workspaceId });
    const update = requests.find((request) => request.method === "POST");
    expect(update?.path).toBe("/v1/subscription_items/si_seat");
    expect(update?.body.get("quantity")).toBe("2");
    expect(update?.body.get("proration_behavior")).toBe("none");
  });

  it("does nothing without a subscription: Checkout will count the seats", async () => {
    vi.useFakeTimers();
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 3);
    const requests = stubStripeApi({});
    const [newcomer] = await createUsers(seed.workspaceId, 1);
    await asMember(seed).mutation(api.workspaceMembers.add, {
      workspaceId: seed.workspaceId,
      userId: newcomer,
      role: "agent",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(requests).toHaveLength(0);
  });

  it("runs one sync at a time, and runs again when members change during it", async () => {
    const seed = await seedWorkspace();
    await patchSubscription(seed.workspaceId, { status: "active", stripeSubscriptionId: "sub_answel" });
    const first = await t.mutation(internal.billing.seats.beginSeatSync, { workspaceId: seed.workspaceId });
    expect(first).toEqual({ stripeSubscriptionId: "sub_answel", extraSeats: 0 });
    const second = await t.mutation(internal.billing.seats.beginSeatSync, { workspaceId: seed.workspaceId });
    expect(second).toBeNull();
    const end = await t.mutation(internal.billing.seats.endSeatSync, {
      workspaceId: seed.workspaceId,
      seatQuantity: 0,
    });
    expect(end.runAgain).toBe(true);
    const third = await t.mutation(internal.billing.seats.beginSeatSync, { workspaceId: seed.workspaceId });
    expect(third).not.toBeNull();
  });

  it("reads the base plan and the seats from the webhook, whatever the item order", async () => {
    const seed = await seedWorkspace();
    await postSubscriptionEvent(
      "customer.subscription.created",
      subscriptionObject({
        status: "active",
        workspaceId: seed.workspaceId,
        items: [
          { id: "si_seat", price: "price_seat_monthly", quantity: 3 },
          { id: "si_base", price: "price_monthly", quantity: 1 },
        ],
      })
    );
    expect(await getSubscription(seed.workspaceId)).toMatchObject({
      status: "active",
      stripePriceId: "price_monthly",
      seatQuantity: 3,
    });
  });
});

describe("founder price", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is offered to any paying workspace through Dec 31, 2026 UTC, then ends on Jan 1, 2027", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(Date.UTC(2026, 11, 14, 18, 0, 0));

    const offer = await t.query(api.billing.founder.getFounderOffer, {});
    expect(offer).toEqual({ available: true, endsAt: FOUNDER_OFFER_ENDS_AT });

    // Even well past 100 founder workspaces, the offer stays open before Dec 31, 2026
    await setFounderSlotsTaken(250);
    const beforeDeadline = await seedWorkspace();
    let body = await checkout(beforeDeadline);
    expect(body.get("line_items[0][price]")).toBe("price_founder_monthly");
    expect(Number(body.get("expires_at"))).toBeGreaterThan(Date.now() / 1000 + 30 * 60);

    await postSubscriptionEvent(
      "customer.subscription.created",
      subscriptionObject({
        status: "active",
        workspaceId: beforeDeadline.workspaceId,
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    expect(await founderSlotsTaken()).toBe(251);
    const row = await getSubscription(beforeDeadline.workspaceId);
    expect(row?.founderPricing).toBe(true);
    expect(row?.founderReservedUntil).toBeUndefined();
    const activeStatus = await asMember(beforeDeadline).query(
      api.billing.subscriptions.getBillingStatus,
      { workspaceId: beforeDeadline.workspaceId }
    );
    expect(activeStatus.founder).toMatchObject({ current: true, endsAt: FOUNDER_OFFER_ENDS_AT });

    // An update of the same subscription does not double-count
    await postSubscriptionEvent(
      "customer.subscription.updated",
      subscriptionObject({
        status: "active",
        workspaceId: beforeDeadline.workspaceId,
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    expect(await founderSlotsTaken()).toBe(251);

    // Once 2027-01-01T00:00:00Z arrives, new workspaces pay the regular price (29)
    vi.setSystemTime(FOUNDER_OFFER_ENDS_AT);
    expect(await t.query(api.billing.founder.getFounderOffer, {})).toEqual({
      available: false,
      endsAt: FOUNDER_OFFER_ENDS_AT,
    });
    const late = await seedWorkspace();
    const lateStatus = await asMember(late).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: late.workspaceId,
    });
    expect(lateStatus.founder).toMatchObject({ atCheckout: false, endsAt: FOUNDER_OFFER_ENDS_AT });
    body = await checkout(late);
    expect(body.get("line_items[0][price]")).toBe("price_monthly");
    expect(body.get("expires_at")).toBeNull();
  });

  it("honors a checkout reservation opened just before midnight on Dec 31, 2026 until it expires", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(FOUNDER_OFFER_ENDS_AT - 10 * 60 * 1000);
    const seed = await seedWorkspace();
    await checkout(seed);

    // Cross midnight into 2027: the open reservation still qualifies
    vi.setSystemTime(FOUNDER_OFFER_ENDS_AT + 5 * 60 * 1000);
    const statusHeld = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(statusHeld.founder.atCheckout).toBe(true);

    // Once the reservation expires after the deadline, the offer is gone
    await patchSubscription(seed.workspaceId, { founderReservedUntil: Date.now() - 1000 });
    const statusExpired = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(statusExpired.founder.atCheckout).toBe(false);
  });

  it("is given back at the new Checkout after an unpaid subscription settled within 90 days, even after Dec 31, 2026", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 12, 0, 0));
    const seed = await seedWorkspace();
    await checkout(seed);
    await postSubscriptionEvent(
      "customer.subscription.created",
      subscriptionObject({
        status: "active",
        workspaceId: seed.workspaceId,
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    // Move past the Dec 31, 2026 deadline; Stripe ends the subscription after failed retries
    vi.setSystemTime(Date.UTC(2027, 0, 15, 12, 0, 0));
    await postSubscriptionEvent(
      "customer.subscription.deleted",
      subscriptionObject({
        status: "canceled",
        workspaceId: seed.workspaceId,
        cancellationReason: "payment_failed",
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    expect(await getSubscription(seed.workspaceId)).toMatchObject({
      status: "canceled",
      canceledForNonPayment: true,
    });
    let body = await checkout(seed);
    expect(body.get("line_items[0][price]")).toBe("price_founder_monthly");

    // After the 90 days, the founder price is lost
    await patchSubscription(seed.workspaceId, {
      readOnlySince: Date.now() - READ_ONLY_RETENTION_MS - 1000,
    });
    body = await checkout(seed);
    expect(body.get("line_items[0][price]")).toBe("price_monthly");
  });

  it("is lost after a cancellation asked by the customer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 12, 0, 0));
    const seed = await seedWorkspace();
    await checkout(seed);
    await postSubscriptionEvent(
      "customer.subscription.created",
      subscriptionObject({
        status: "active",
        workspaceId: seed.workspaceId,
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    await postSubscriptionEvent(
      "customer.subscription.deleted",
      subscriptionObject({
        status: "canceled",
        workspaceId: seed.workspaceId,
        cancellationReason: "cancellation_requested",
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      })
    );
    const body = await checkout(seed);
    expect(body.get("line_items[0][price]")).toBe("price_monthly");
    expect(await founderSlotsTaken()).toBe(1);
  });

  it("is not offered when the founder prices are not configured", async () => {
    delete process.env.STRIPE_PRICE_ID_FOUNDER_MONTHLY;
    delete process.env.STRIPE_PRICE_ID_FOUNDER_YEARLY;
    expect(await t.query(api.billing.founder.getFounderOffer, {})).toEqual({
      available: false,
      endsAt: FOUNDER_OFFER_ENDS_AT,
    });
    const seed = await seedWorkspace();
    const body = await checkout(seed);
    expect(body.get("line_items[0][price]")).toBe("price_monthly");
  });
});

describe("promotion codes (plan offered to friends)", () => {
  async function checkoutWithCode(seed: Awaited<ReturnType<typeof seedWorkspace>>) {
    const requests = stubStripeApi(CHECKOUT_RESPONSES);
    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
      withPromotionCode: true,
    });
    vi.restoreAllMocks();
    return requests.find((request) => request.path === "/v1/checkout/sessions")!.body;
  }

  it("leaves the usual Checkout unchanged: no code field, card asked, trial kept", async () => {
    const seed = await seedWorkspace();
    const body = await checkout(seed);
    expect(body.get("allow_promotion_codes")).toBeNull();
    expect(body.get("payment_method_collection")).toBeNull();
    expect(body.get("subscription_data[trial_end]")).not.toBeNull();
  });

  it("opens Checkout with the code field, without the trial, and without a card when nothing is due", async () => {
    const seed = await seedWorkspace();
    const body = await checkoutWithCode(seed);
    expect(body.get("allow_promotion_codes")).toBe("true");
    expect(body.get("payment_method_collection")).toBe("if_required");
    expect(body.get("subscription_data[trial_end]")).toBeNull();
    // Still Managed Payments, at the price the workspace would get anyway
    expect(body.get("managed_payments[enabled]")).toBe("true");
    expect(body.get("line_items[0][price]")).toMatch(/^price_(founder_)?monthly$/);
  });

  it("bills the extra seats: the code covers the plan only, so a card is asked for them", async () => {
    const seed = await seedWorkspace();
    await insertMembers(seed.workspaceId, 4);
    const body = await checkoutWithCode(seed);
    expect(body.get("line_items[1][price]")).toBe("price_seat_monthly");
    expect(body.get("line_items[1][quantity]")).toBe("2");
    expect(body.get("payment_method_collection")).toBe("if_required");
  });

  it("activates the workspace for a subscription fully discounted, without a payment method", async () => {
    const seed = await seedWorkspace();
    await checkoutWithCode(seed);
    // What Stripe sends for a plan at 0: an active subscription, no payment method, a discount
    await postSubscriptionEvent("customer.subscription.created", {
      ...subscriptionObject({
        status: "active",
        workspaceId: seed.workspaceId,
        items: [{ id: "si_base", price: "price_founder_monthly", quantity: 1 }],
      }),
      default_payment_method: null,
      discounts: ["di_friend"],
    });
    const row = await getSubscription(seed.workspaceId);
    expect(row).toMatchObject({ status: "active", founderPricing: true, seatQuantity: 0 });
    expect(row?.readOnlySince).toBeUndefined();
    expect(row?.founderReservedUntil).toBeUndefined();
    const status = await asMember(seed).query(api.billing.subscriptions.getBillingStatus, {
      workspaceId: seed.workspaceId,
    });
    expect(status.access).toBe("full");
  });
});
