import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import {
  buildCheckoutAnalyticsMetadata,
  buildGa4PurchasePayload,
  parseCheckoutAnalyticsMetadata,
  sendGa4PurchaseMeasurementProtocol,
} from "../convex/billing/measurementProtocol";

const modules = import.meta.glob("../convex/**/*.ts");

const BILLING_ENV = {
  STRIPE_SECRET_KEY: "sk_test_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_dummy",
  STRIPE_PRICE_ID_MONTHLY: "price_monthly_dummy",
  STRIPE_PRICE_ID_YEARLY: "price_yearly_dummy",
  STRIPE_PRICE_ID_SEAT_MONTHLY: "price_seat_monthly_dummy",
  STRIPE_PRICE_ID_SEAT_YEARLY: "price_seat_yearly_dummy",
  STRIPE_PRICE_ID_AI_PACK_1000: "price_ai_pack_1000_dummy",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
  GA4_MEASUREMENT_ID: "G-TEST999999",
  GA4_MP_API_SECRET: "mp_test_secret_value",
} as const;

const ENV_KEYS = Object.keys(BILLING_ENV) as Array<keyof typeof BILLING_ENV>;
const signer = new Stripe(BILLING_ENV.STRIPE_SECRET_KEY);

let t: ReturnType<typeof convexTest>;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
    process.env[key] = BILLING_ENV[key];
  }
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
});

async function seedWorkspace() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: "founder@example.com",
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
    return { workspaceId, userId, sessionId };
  });
}

function asMember(seed: { userId: Id<"users">; sessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${seed.userId}|${seed.sessionId}` });
}

async function signWebhook(event: Record<string, unknown>): Promise<{ payload: string; signature: string }> {
  const payload = JSON.stringify(event);
  const signature = await signer.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: BILLING_ENV.STRIPE_WEBHOOK_SECRET,
  });
  return { payload, signature };
}

describe("GA4 Measurement Protocol helpers", () => {
  it("builds a spec-compliant purchase payload with consent signals and deduplication transaction_id", () => {
    const payload = buildGa4PurchasePayload({
      analyticsConsent: true,
      adUserDataConsent: true,
      adPersonalizationConsent: false,
      clientId: "123456789.1712345678",
      sessionId: "1712345678",
      transactionId: "cs_live_123",
      value: 19,
      currency: "eur",
      tax: 3.8,
      timestampMicros: 1712345678000000,
      items: [{ item_id: "plan_founder_month", item_name: "answel Founder Plan (Monthly)", price: 19, quantity: 1 }],
      utmSource: "google",
      utmMedium: "cpc",
      utmCampaign: "launch",
    });

    expect(payload).toEqual({
      client_id: "123456789.1712345678",
      timestamp_micros: "1712345678000000",
      consent: {
        ad_user_data: "GRANTED",
        ad_personalization: "DENIED",
      },
      events: [
        {
          name: "purchase",
          params: {
            transaction_id: "cs_live_123",
            value: 19,
            currency: "EUR",
            tax: 3.8,
            engagement_time_msec: 100,
            session_id: 1712345678,
            items: [
              {
                item_id: "plan_founder_month",
                item_name: "answel Founder Plan (Monthly)",
                price: 19,
                quantity: 1,
              },
            ],
            utm_source: "google",
            utm_medium: "cpc",
            utm_campaign: "launch",
          },
        },
      ],
    });
  });

  it("no-ops when analytics consent is denied, client_id is missing, or secret is unset", async () => {
    expect(
      await sendGa4PurchaseMeasurementProtocol(
        {
          analyticsConsent: true,
          adUserDataConsent: true,
          adPersonalizationConsent: false,
          clientId: "123.456",
          transactionId: "cs_ok",
          value: 19,
          currency: "USD",
          items: [{ item_id: "plan_founder_month", item_name: "Founder", price: 19, quantity: 1 }],
        },
        {
          measurementId: "G-TEST999999",
          apiSecret: "mp_test_secret_value",
          fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 })),
        }
      )
    ).toEqual({ sent: true, status: 204 });

    const fetchSpy = vi.fn<typeof fetch>();

    const denied = await sendGa4PurchaseMeasurementProtocol(
      {
        analyticsConsent: false,
        adUserDataConsent: false,
        adPersonalizationConsent: false,
        clientId: "123.456",
        transactionId: "cs_1",
        value: 19,
        currency: "USD",
        items: [],
      },
      { fetchImpl: fetchSpy }
    );
    expect(denied).toEqual({ sent: false, reason: "consent_denied" });

    const missingClient = await sendGa4PurchaseMeasurementProtocol(
      {
        analyticsConsent: true,
        adUserDataConsent: false,
        adPersonalizationConsent: false,
        transactionId: "cs_2",
        value: 19,
        currency: "USD",
        items: [],
      },
      { fetchImpl: fetchSpy }
    );
    expect(missingClient).toEqual({ sent: false, reason: "missing_client_id" });

    delete process.env.GA4_MP_API_SECRET;
    const unconfigured = await sendGa4PurchaseMeasurementProtocol(
      {
        analyticsConsent: true,
        adUserDataConsent: false,
        adPersonalizationConsent: false,
        clientId: "123.456",
        transactionId: "cs_3",
        value: 19,
        currency: "USD",
        items: [],
      },
      { fetchImpl: fetchSpy }
    );
    expect(unconfigured).toEqual({ sent: false, reason: "not_configured" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("never stores client_id or UTMs in Stripe metadata when consent is refused", () => {
    const deniedMeta = buildCheckoutAnalyticsMetadata({
      analyticsConsent: false,
      adUserDataConsent: true,
      clientId: "123.456",
      sessionId: "999",
      utmSource: "google",
    });
    expect(deniedMeta).toEqual({ answelAnalyticsConsent: "0" });
    expect(parseCheckoutAnalyticsMetadata(deniedMeta)).toEqual({
      analyticsConsent: false,
      adUserDataConsent: false,
      adPersonalizationConsent: false,
    });
  });
});

describe("Stripe Checkout and webhook GA4 Measurement Protocol integration", () => {
  it("stores consent-gated metadata at Checkout and sends a deduplicated purchase hit on webhook", async () => {
    const seed = await seedWorkspace();
    const stripeCalls: Array<{ url: string; body: URLSearchParams }> = [];
    const gaCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("https://www.google-analytics.com/mp/collect")) {
        gaCalls.push({
          url,
          body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
        });
        return new Response(null, { status: 204 });
      }
      const pathname = new URL(url).pathname;
      stripeCalls.push({ url, body: new URLSearchParams(String(init?.body ?? "")) });
      if (pathname === "/v1/customers") {
        return new Response(JSON.stringify({ id: "cus_mp_1", object: "customer" }), { status: 200 });
      }
      if (pathname === "/v1/checkout/sessions") {
        return new Response(
          JSON.stringify({
            id: "cs_mp_1",
            object: "checkout.session",
            url: "https://checkout.stripe.com/c/pay/cs_mp_1",
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    await asMember(seed).action(api.billing.stripe.createCheckoutSession, {
      workspaceId: seed.workspaceId,
      interval: "month",
      billingCountry: "FR",
      analytics: {
        analyticsConsent: true,
        adUserDataConsent: true,
        adPersonalizationConsent: true,
        clientId: "555555.1712345678",
        sessionId: "1712345678",
        utmSource: "x",
        utmMedium: "paid_social",
        utmCampaign: "launch",
      },
    });

    const checkoutBody = stripeCalls[1]?.body;
    expect(checkoutBody?.get("metadata[answelAnalyticsConsent]")).toBe("1");
    expect(checkoutBody?.get("metadata[answelGaClientId]")).toBe("555555.1712345678");
    expect(checkoutBody?.get("metadata[answelUtmSource]")).toBe("x");

    const webhookEvent = {
      id: "evt_mp_1",
      object: "event",
      type: "checkout.session.completed",
      created: 1712345700,
      data: {
        object: {
          id: "cs_mp_1",
          object: "checkout.session",
          mode: "subscription",
          customer: "cus_mp_1",
          subscription: "sub_mp_1",
          currency: "eur",
          amount_subtotal: 1900,
          amount_total: 2280,
          total_details: { amount_tax: 380 },
          metadata: {
            answelWorkspaceId: seed.workspaceId,
            answelAnalyticsConsent: "1",
            answelAdUserData: "1",
            answelAdPersonalization: "1",
            answelGaClientId: "555555.1712345678",
            answelGaSessionId: "1712345678",
            answelUtmSource: "x",
            answelUtmMedium: "paid_social",
            answelUtmCampaign: "launch",
            answelPlanItemId: "plan_founder_month",
            answelPlanItemName: "answel Founder Plan (Monthly)",
            answelPlanValue: "19",
          },
        },
      },
    };

    const signed = await signWebhook(webhookEvent);
    const first = await t.action(internal.billing.stripe.handleStripeWebhook, signed);
    expect(first).toEqual({ status: "processed" });
    expect(gaCalls).toHaveLength(1);
    expect(gaCalls[0]?.url).toContain("measurement_id=G-TEST999999");
    expect(gaCalls[0]?.url).toContain("api_secret=mp_test_secret_value");
    expect(gaCalls[0]?.body).toMatchObject({
      client_id: "555555.1712345678",
      consent: { ad_user_data: "GRANTED", ad_personalization: "GRANTED" },
      events: [
        {
          name: "purchase",
          params: {
            transaction_id: "cs_mp_1",
            value: 19,
            currency: "EUR",
            tax: 3.8,
            session_id: 1712345678,
            utm_source: "x",
          },
        },
      ],
    });

    // Replayed Stripe webhook delivery must NOT send a duplicate GA4 Measurement Protocol event.
    const second = await t.action(internal.billing.stripe.handleStripeWebhook, signed);
    expect(second).toEqual({ status: "processed" });
    expect(gaCalls).toHaveLength(1);
  });

  it("reports the price really paid when a promotion code applies: 0 for a plan offered", async () => {
    const seed = await seedWorkspace();
    const gaCalls: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("https://www.google-analytics.com/mp/collect")) {
        gaCalls.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const signed = await signWebhook({
      id: "evt_mp_promo",
      object: "event",
      type: "checkout.session.completed",
      created: 1712345700,
      data: {
        object: {
          id: "cs_mp_promo",
          object: "checkout.session",
          mode: "subscription",
          customer: "cus_promo",
          subscription: "sub_promo",
          currency: "eur",
          amount_subtotal: 1900,
          amount_total: 0,
          total_details: { amount_discount: 1900, amount_tax: 0 },
          metadata: {
            answelWorkspaceId: seed.workspaceId,
            answelAnalyticsConsent: "1",
            answelGaClientId: "555555.1712345678",
            answelPlanValue: "19",
          },
        },
      },
    });

    const result = await t.action(internal.billing.stripe.handleStripeWebhook, signed);
    expect(result).toEqual({ status: "processed" });
    expect(gaCalls).toHaveLength(1);
    expect(gaCalls[0]).toMatchObject({
      events: [{ name: "purchase", params: { transaction_id: "cs_mp_promo", value: 0 } }],
    });
  });

  it("sends zero GA4 requests when analytics consent was refused at Checkout", async () => {
    const seed = await seedWorkspace();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const signed = await signWebhook({
      id: "evt_mp_denied",
      object: "event",
      type: "checkout.session.completed",
      created: 1712345700,
      data: {
        object: {
          id: "cs_mp_denied",
          object: "checkout.session",
          mode: "subscription",
          customer: "cus_denied",
          subscription: "sub_denied",
          currency: "usd",
          amount_subtotal: 2900,
          amount_total: 2900,
          metadata: {
            answelWorkspaceId: seed.workspaceId,
            answelAnalyticsConsent: "0",
          },
        },
      },
    });

    const result = await t.action(internal.billing.stripe.handleStripeWebhook, signed);
    expect(result).toEqual({ status: "processed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("no-ops cleanly without GA4_MP_API_SECRET on prepaid pack purchase webhook", async () => {
    delete process.env.GA4_MP_API_SECRET;
    const seed = await seedWorkspace();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const signed = await signWebhook({
      id: "evt_pack_nosecret",
      object: "event",
      type: "checkout.session.completed",
      created: 1712345800,
      data: {
        object: {
          id: "cs_pack_nosecret",
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          customer: "cus_pack",
          currency: "usd",
          amount_subtotal: 900,
          amount_total: 900,
          metadata: {
            answelWorkspaceId: seed.workspaceId,
            answelAIPack: "1000",
            answelAnalyticsConsent: "1",
            answelGaClientId: "111.222",
          },
        },
      },
    });

    const result = await t.action(internal.billing.stripe.handleStripeWebhook, signed);
    expect(result).toEqual({ status: "processed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
