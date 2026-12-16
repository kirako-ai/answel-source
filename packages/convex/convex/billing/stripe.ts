"use node";

import Stripe from "stripe";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, type ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { authAction } from "../lib/authWrappers";
import { createError } from "../utils/errors";
import { checkoutTrialEnd } from "./access";
import { billingIntervalValidator } from "../schema/billingTables";
import {
  BILLING_MANAGE_PERMISSION,
  PLAN_PRICES,
  STRIPE_WORKSPACE_METADATA_KEY,
  billingSettingsUrl,
  currencyForBillingCountry,
  getFounderPriceId,
  findAIReplyPack,
  findEmailPack,
  getAIReplyPackPriceId,
  getEmailPackPriceId,
  getFounderPriceIds,
  getSeatPriceId,
  getSeatPriceIds,
  getStripePortalConfigurationId,
  getStripePriceId,
  getStripeSecretKey,
  getStripeWebhookSecret,
  getWebAppBaseUrl,
  type BillingCurrency,
  type BillingInterval,
} from "./config";
import type { CheckoutContext } from "./subscriptions";
import type { AIPackCheckoutContext } from "./aiPacks";
import type { EmailPackCheckoutContext } from "./emailPacks";
import { FOUNDER_CHECKOUT_TTL_MS } from "./founder";
import {
  STRIPE_PLAN_ITEM_ID_METADATA_KEY,
  STRIPE_PLAN_ITEM_NAME_METADATA_KEY,
  STRIPE_PLAN_VALUE_METADATA_KEY,
  buildCheckoutAnalyticsMetadata,
  checkoutAnalyticsValidator,
  isGa4MeasurementProtocolConfigured,
  parseCheckoutAnalyticsMetadata,
  sendGa4PurchaseMeasurementProtocol,
  type CheckoutAnalyticsInput,
  type Ga4PurchaseItem,
} from "./measurementProtocol";

// The fetch HTTP client keeps the SDK off Node's http module, and lets tests stub `fetch`.
function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, { httpClient: Stripe.createFetchHttpClient() });
}

function requireConfig<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    // Configuration error: stays a plain Error, masked in production (decision #85)
    throw new Error(`Billing is not configured: ${name} is missing`);
  }
  return value;
}

async function ensureStripeCustomer(
  ctx: ActionCtx,
  stripe: Stripe,
  workspaceId: Id<"workspaces">,
  context: CheckoutContext,
  email: string | undefined
): Promise<string> {
  if (context.stripeCustomerId) {
    return context.stripeCustomerId;
  }
  const customer = await stripe.customers.create(
    {
      name: context.workspaceName,
      email,
      metadata: { [STRIPE_WORKSPACE_METADATA_KEY]: workspaceId },
    },
    // A double click must not create two customers
    { idempotencyKey: `answel-customer-${workspaceId}` }
  );
  return await ctx.runMutation(internal.billing.subscriptions.setStripeCustomerId, {
    workspaceId,
    stripeCustomerId: customer.id,
  });
}

/**
 * Open a Stripe Checkout page to subscribe the workspace, monthly or yearly. `billingCountry`
 * is an ISO 3166-1 alpha-2 code, or `OTHER` for a country outside Europe: it sets the
 * currency (euros for the EEA, Switzerland and the United Kingdom, US dollars elsewhere).
 *
 * `withPromotionCode`: the customer has a promotion code to enter on the Checkout page (codes
 * offering the plan to friends, decided 2026-12-16). The rest of the trial is not kept, so
 * that Checkout knows what is due now, and no payment method is asked when nothing is due.
 * Without it, the Checkout page is unchanged.
 */
export const createCheckoutSession = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    interval: billingIntervalValidator,
    billingCountry: v.string(),
    analytics: v.optional(checkoutAnalyticsValidator),
    withPromotionCode: v.optional(v.boolean()),
  },
  permission: BILLING_MANAGE_PERMISSION,
  handler: async (ctx, args): Promise<{ url: string }> => {
    const interval = args.interval as BillingInterval;
    const withPromotionCode = args.withPromotionCode === true;
    const billingCountry = args.billingCountry.trim().toUpperCase();
    if (!/^([A-Z]{2}|OTHER)$/.test(billingCountry)) {
      throw createError("INVALID_INPUT", "Select a billing country.");
    }
    const secretKey = requireConfig(getStripeSecretKey(), "STRIPE_SECRET_KEY");
    const seatPriceId = requireConfig(
      getSeatPriceId(interval),
      interval === "year" ? "STRIPE_PRICE_ID_SEAT_YEARLY" : "STRIPE_PRICE_ID_SEAT_MONTHLY"
    );
    const baseUrl = requireConfig(getWebAppBaseUrl(), "ANSWEL_WEB_APP_URL");

    const context: CheckoutContext = await ctx.runQuery(
      internal.billing.subscriptions.getCheckoutContext,
      { workspaceId: args.workspaceId }
    );
    if (context.hasLiveSubscription) {
      throw createError(
        "CONFLICT",
        "This workspace already has a subscription. Manage it from the billing portal."
      );
    }

    // Founder price (#63) when the workspace keeps it or a founder slot is free. The slot is
    // then held until the Checkout session expires.
    const { founder } = await ctx.runMutation(internal.billing.founder.chooseCheckoutPrice, {
      workspaceId: args.workspaceId,
    });
    const priceId = founder
      ? requireConfig(getFounderPriceId(interval), "STRIPE_PRICE_ID_FOUNDER_*")
      : requireConfig(
          getStripePriceId(interval),
          interval === "year" ? "STRIPE_PRICE_ID_YEARLY" : "STRIPE_PRICE_ID_MONTHLY"
        );
    // Members beyond the 3 included seats are billed from the start (#48)
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: priceId, quantity: 1 },
    ];
    if (context.extraSeats > 0) {
      lineItems.push({ price: seatPriceId, quantity: context.extraSeats });
    }

    const stripe = createStripeClient(secretKey);
    const customerId = await ensureStripeCustomer(
      ctx,
      stripe,
      args.workspaceId,
      context,
      ctx.user.email ?? undefined
    );
    const subscriptionMetadata = { [STRIPE_WORKSPACE_METADATA_KEY]: args.workspaceId };
    const planTier = founder ? "founder" : "standard";
    const basePlanValue = PLAN_PRICES[planTier][interval];
    const seatUnitValue = interval === "year" ? 90 : 9;
    const committedValue = basePlanValue + context.extraSeats * seatUnitValue;
    const planItemId = `plan_${planTier}_${interval}`;
    const planItemName = `answel ${founder ? "Founder" : "Standard"} Plan (${interval === "year" ? "Yearly" : "Monthly"})`;
    const checkoutMetadata = {
      ...subscriptionMetadata,
      [STRIPE_PLAN_ITEM_ID_METADATA_KEY]: planItemId,
      [STRIPE_PLAN_ITEM_NAME_METADATA_KEY]: planItemName,
      [STRIPE_PLAN_VALUE_METADATA_KEY]: String(committedValue),
      ...buildCheckoutAnalyticsMetadata(args.analytics),
    };
    // With a trial, Checkout would ask for a card even when the code makes everything free
    const trialEnd = withPromotionCode
      ? undefined
      : checkoutTrialEnd(context.trialEndsAt, Date.now());
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      // Stripe Managed Payments: Stripe (Link) is the merchant of record and handles VAT,
      // invoices and reverse charge (decision of 2026-12-09). It forces Adaptive Pricing on.
      managed_payments: { enabled: true },
      // Multi-currency price (USD, EUR option). The currency follows the billing country
      // chosen in the app.
      currency: currencyForBillingCountry(billingCountry),
      line_items: lineItems,
      // A 100% code on the plan leaves only the extra seats to pay: no card when there are none
      ...(withPromotionCode
        ? { allow_promotion_codes: true, payment_method_collection: "if_required" as const }
        : {}),
      // A session holding a founder slot expires with the slot
      ...(founder
        ? { expires_at: Math.floor((Date.now() + FOUNDER_CHECKOUT_TTL_MS) / 1000) }
        : {}),
      client_reference_id: args.workspaceId,
      metadata: checkoutMetadata,
      // Subscribing during the trial keeps the remaining days: the first charge happens at
      // the end of the trial. Stripe reports the subscription as `trialing`, mapped to `active`.
      subscription_data: {
        metadata: subscriptionMetadata,
        ...(trialEnd !== undefined ? { trial_end: trialEnd } : {}),
      },
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
      customer_update: { address: "auto", name: "auto" },
      // Business buyers enter their VAT number: EU reverse charge applies.
      tax_id_collection: { enabled: true },
      success_url: billingSettingsUrl(baseUrl, "success"),
      cancel_url: billingSettingsUrl(baseUrl, "canceled"),
    });
    if (!session.url) {
      throw new Error("Stripe Checkout session has no URL");
    }
    return { url: session.url };
  },
});

// Metadata keys naming the pack bought in a Checkout session: AI replies (#49), e-mails (#184)
const STRIPE_AI_PACK_METADATA_KEY = "answelAIPack";
const STRIPE_EMAIL_PACK_METADATA_KEY = "answelEmailPack";

type PackCheckoutArgs = {
  workspaceId: Id<"workspaces">;
  billingCountry?: string;
  // Currency the workspace is already billed in, if any
  currency: BillingCurrency | null;
  priceId: string;
  metadataKey: string;
  packKey: string;
  packItemId: string;
  packItemName: string;
  packAmount: number;
  analytics?: CheckoutAnalyticsInput;
  returnUrl: (checkout: "success" | "canceled") => string;
};

/**
 * Open a Stripe Checkout page for a prepaid pack. One-time payment through Managed Payments,
 * like the subscription. The currency is the one the workspace is already billed in, otherwise
 * the one of `billingCountry`. The pack is credited by the webhook once paid.
 */
async function openPackCheckout(
  ctx: ActionCtx & { user: { email?: string | null } },
  secretKey: string,
  args: PackCheckoutArgs
): Promise<{ url: string }> {
  let currency = args.currency;
  if (!currency) {
    const billingCountry = args.billingCountry?.trim().toUpperCase() ?? "";
    if (!/^([A-Z]{2}|OTHER)$/.test(billingCountry)) {
      throw createError("INVALID_INPUT", "Select a billing country.");
    }
    currency = currencyForBillingCountry(billingCountry);
  }

  const context: CheckoutContext = await ctx.runQuery(
    internal.billing.subscriptions.getCheckoutContext,
    { workspaceId: args.workspaceId }
  );
  const stripe = createStripeClient(secretKey);
  const customerId = await ensureStripeCustomer(
    ctx,
    stripe,
    args.workspaceId,
    context,
    ctx.user.email ?? undefined
  );
  const paymentMetadata = {
    [STRIPE_WORKSPACE_METADATA_KEY]: args.workspaceId,
    [args.metadataKey]: args.packKey,
  };
  const checkoutMetadata = {
    ...paymentMetadata,
    [STRIPE_PLAN_ITEM_ID_METADATA_KEY]: args.packItemId,
    [STRIPE_PLAN_ITEM_NAME_METADATA_KEY]: args.packItemName,
    [STRIPE_PLAN_VALUE_METADATA_KEY]: String(args.packAmount),
    ...buildCheckoutAnalyticsMetadata(args.analytics),
  };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    managed_payments: { enabled: true },
    currency,
    line_items: [{ price: args.priceId, quantity: 1 }],
    client_reference_id: args.workspaceId,
    metadata: checkoutMetadata,
    payment_intent_data: { metadata: paymentMetadata },
    automatic_tax: { enabled: true },
    billing_address_collection: "required",
    customer_update: { address: "auto", name: "auto" },
    tax_id_collection: { enabled: true },
    success_url: args.returnUrl("success"),
    cancel_url: args.returnUrl("canceled"),
  });
  if (!session.url) {
    throw new Error("Stripe Checkout session has no URL");
  }
  return { url: session.url };
}

/** Open a Stripe Checkout page to buy a prepaid pack of AI replies (#49). */
export const createAIPackCheckoutSession = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    packKey: v.string(),
    billingCountry: v.optional(v.string()),
    analytics: v.optional(checkoutAnalyticsValidator),
  },
  permission: BILLING_MANAGE_PERMISSION,
  handler: async (ctx, args): Promise<{ url: string }> => {
    const pack = findAIReplyPack(args.packKey);
    if (!pack) {
      throw createError("INVALID_INPUT", "Unknown pack.");
    }
    const secretKey = requireConfig(getStripeSecretKey(), "STRIPE_SECRET_KEY");
    const priceId = requireConfig(
      getAIReplyPackPriceId(pack.key),
      `STRIPE_PRICE_ID_AI_PACK_${pack.key}`
    );
    const baseUrl = requireConfig(getWebAppBaseUrl(), "ANSWEL_WEB_APP_URL");

    const packContext: AIPackCheckoutContext = await ctx.runQuery(
      internal.billing.aiPacks.getPackCheckoutContext,
      { workspaceId: args.workspaceId }
    );
    if (packContext.readOnly) {
      throw createError("CONFLICT", "Subscribe to reactivate this workspace first.");
    }
    return await openPackCheckout(ctx, secretKey, {
      workspaceId: args.workspaceId,
      billingCountry: args.billingCountry,
      currency: packContext.currency,
      priceId,
      metadataKey: STRIPE_AI_PACK_METADATA_KEY,
      packKey: pack.key,
      packItemId: `ai_pack_${pack.key}`,
      packItemName: `answel AI Reply Pack (${pack.responses.toLocaleString("en-US")} replies)`,
      packAmount: pack.amount,
      analytics: args.analytics,
      // The pack offer lives in the AI Agent hub, Support agent tab, since the Terminal 2.0 redesign
      returnUrl: (checkout) =>
        checkout === "success"
          ? `${baseUrl}/ai-agent?tab=support&pack=success&session_id={CHECKOUT_SESSION_ID}`
          : `${baseUrl}/ai-agent?tab=support&pack=${checkout}`,
    });
  },
});

/** Open a Stripe Checkout page to buy a prepaid pack of campaign and series e-mails (#184). */
export const createEmailPackCheckoutSession = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    packKey: v.string(),
    billingCountry: v.optional(v.string()),
    analytics: v.optional(checkoutAnalyticsValidator),
  },
  permission: BILLING_MANAGE_PERMISSION,
  handler: async (ctx, args): Promise<{ url: string }> => {
    const pack = findEmailPack(args.packKey);
    if (!pack) {
      throw createError("INVALID_INPUT", "Unknown pack.");
    }
    const secretKey = requireConfig(getStripeSecretKey(), "STRIPE_SECRET_KEY");
    const priceId = requireConfig(
      getEmailPackPriceId(pack.key),
      `STRIPE_PRICE_ID_EMAIL_PACK_${pack.key}`
    );
    const baseUrl = requireConfig(getWebAppBaseUrl(), "ANSWEL_WEB_APP_URL");

    const packContext: EmailPackCheckoutContext = await ctx.runQuery(
      internal.billing.emailPacks.getPackCheckoutContext,
      { workspaceId: args.workspaceId }
    );
    if (packContext.readOnly) {
      throw createError("CONFLICT", "Subscribe to reactivate this workspace first.");
    }
    if (!packContext.packsAllowed) {
      throw createError("CONFLICT", "Subscribe to buy e-mail packs.");
    }
    return await openPackCheckout(ctx, secretKey, {
      workspaceId: args.workspaceId,
      billingCountry: args.billingCountry,
      currency: packContext.currency,
      priceId,
      metadataKey: STRIPE_EMAIL_PACK_METADATA_KEY,
      packKey: pack.key,
      packItemId: `email_pack_${pack.key}`,
      packItemName: `answel Email Pack (${pack.emails.toLocaleString("en-US")} emails)`,
      packAmount: pack.amount,
      analytics: args.analytics,
      returnUrl: (checkout) =>
        checkout === "success"
          ? `${baseUrl}/settings?section=email-domains&pack=success&session_id={CHECKOUT_SESSION_ID}`
          : `${baseUrl}/settings?section=email-domains&pack=${checkout}`,
    });
  },
});

/**
 * Send a server-side GA4 `purchase` event via Measurement Protocol for a completed Checkout
 * session, deduplicated by Stripe session ID (matching client-side `transaction_id`), and
 * strictly gated by the analytics consent captured when Checkout started (#434).
 */
async function dispatchStripePurchaseToGa4(
  ctx: ActionCtx,
  session: Stripe.Checkout.Session,
  eventCreatedSeconds: number
): Promise<void> {
  if (!isGa4MeasurementProtocolConfigured()) {
    return;
  }
  const analytics = parseCheckoutAnalyticsMetadata(session.metadata);
  if (!analytics.analyticsConsent || !analytics.clientId) {
    return;
  }
  const { claimed } = await ctx.runMutation(internal.billing.subscriptions.claimAnalyticsDispatch, {
    eventKey: `ga4:purchase:${session.id}`,
    workspaceId: session.metadata?.[STRIPE_WORKSPACE_METADATA_KEY] ?? undefined,
  });
  if (!claimed) {
    return;
  }

  const currency = (session.currency ?? "usd").toUpperCase();
  const taxCents = session.total_details?.amount_tax ?? 0;
  const subtotalCents = session.amount_subtotal ?? session.amount_total ?? 0;
  // A promotion code lowers what was really bought (to 0 for a plan offered to a friend)
  const discountCents = session.total_details?.amount_discount ?? 0;
  const fallbackValue = Number(session.metadata?.[STRIPE_PLAN_VALUE_METADATA_KEY]);
  const value =
    subtotalCents > 0
      ? Math.max(0, subtotalCents - discountCents) / 100
      : Number.isFinite(fallbackValue) && fallbackValue > 0
        ? fallbackValue
        : 0;
  const itemId =
    session.metadata?.[STRIPE_PLAN_ITEM_ID_METADATA_KEY] ??
    (isPackSession(session) ? "answel_pack" : "answel_plan");
  const itemName =
    session.metadata?.[STRIPE_PLAN_ITEM_NAME_METADATA_KEY] ??
    (isPackSession(session) ? "answel Prepaid Pack" : "answel Plan");
  const items: Ga4PurchaseItem[] = [
    {
      item_id: itemId,
      item_name: itemName,
      price: value,
      quantity: 1,
      item_category: isPackSession(session) ? "pack" : "subscription",
    },
  ];

  const result = await sendGa4PurchaseMeasurementProtocol({
    analyticsConsent: analytics.analyticsConsent,
    adUserDataConsent: analytics.adUserDataConsent,
    adPersonalizationConsent: analytics.adPersonalizationConsent,
    clientId: analytics.clientId,
    sessionId: analytics.sessionId,
    transactionId: session.id,
    value,
    currency,
    tax: taxCents > 0 ? taxCents / 100 : undefined,
    timestampMicros: eventCreatedSeconds * 1_000_000,
    items,
    utmSource: analytics.utmSource,
    utmMedium: analytics.utmMedium,
    utmCampaign: analytics.utmCampaign,
  });
  if (!result.sent && result.reason !== "consent_denied" && result.reason !== "not_configured") {
    console.warn(`[analytics] GA4 Measurement Protocol purchase dispatch skipped (${result.reason})`);
  }
}

/** Credit a paid pack from a Checkout session, once paid (#49, #184). */
async function grantPaidPack(
  ctx: ActionCtx,
  session: Stripe.Checkout.Session,
  eventCreatedSeconds: number
): Promise<StripeWebhookResult> {
  if (session.payment_status !== "paid") {
    return { status: "ignored", reason: "not_paid" };
  }
  const workspaceId = session.metadata?.[STRIPE_WORKSPACE_METADATA_KEY] ?? "";
  const emailPackKey = session.metadata?.[STRIPE_EMAIL_PACK_METADATA_KEY];
  const result = emailPackKey
    ? await ctx.runMutation(internal.billing.emailPacks.grantPack, {
        workspaceId,
        packKey: emailPackKey,
        stripeCheckoutSessionId: session.id,
      })
    : await ctx.runMutation(internal.billing.aiPacks.grantPack, {
        workspaceId,
        packKey: session.metadata?.[STRIPE_AI_PACK_METADATA_KEY] ?? "",
        stripeCheckoutSessionId: session.id,
      });
  if (result.applied) {
    await dispatchStripePurchaseToGa4(ctx, session, eventCreatedSeconds);
    return { status: "processed" };
  }
  return { status: "ignored", reason: result.reason ?? "not_applied" };
}

/** A one-time Checkout session for a prepaid pack (AI replies or e-mails). */
function isPackSession(session: Stripe.Checkout.Session): boolean {
  return (
    session.mode === "payment" &&
    Boolean(
      session.metadata?.[STRIPE_AI_PACK_METADATA_KEY] ||
        session.metadata?.[STRIPE_EMAIL_PACK_METADATA_KEY]
    )
  );
}

/** Open the Stripe customer portal: payment method, invoices, cancellation. */
export const createPortalSession = authAction({
  args: { workspaceId: v.id("workspaces") },
  permission: BILLING_MANAGE_PERMISSION,
  handler: async (ctx, args): Promise<{ url: string }> => {
    const secretKey = requireConfig(getStripeSecretKey(), "STRIPE_SECRET_KEY");
    const baseUrl = requireConfig(getWebAppBaseUrl(), "ANSWEL_WEB_APP_URL");
    const context: CheckoutContext = await ctx.runQuery(
      internal.billing.subscriptions.getCheckoutContext,
      { workspaceId: args.workspaceId }
    );
    if (!context.stripeCustomerId) {
      throw createError("NOT_FOUND", "This workspace has no billing account yet. Subscribe first.");
    }
    const stripe = createStripeClient(secretKey);
    const configuration = getStripePortalConfigurationId();
    const session = await stripe.billingPortal.sessions.create({
      customer: context.stripeCustomerId,
      return_url: billingSettingsUrl(baseUrl),
      ...(configuration ? { configuration } : {}),
    });
    return { url: session.url };
  },
});

export type StripeWebhookResult =
  | { status: "processed" }
  | { status: "ignored"; reason: string }
  | { status: "invalid_signature" }
  | { status: "not_configured" };

function toBillingInterval(interval: string | undefined): BillingInterval | undefined {
  if (interval === "month") {
    return "month";
  }
  return interval === "year" ? "year" : undefined;
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  return typeof value === "string" ? value : value.id;
}

/**
 * Split a subscription's items: the base plan, and the paid seats (#48).
 */
function describeSubscriptionItems(subscription: Stripe.Subscription): {
  baseItem: Stripe.SubscriptionItem | undefined;
  seatItem: Stripe.SubscriptionItem | undefined;
  seatQuantity: number;
} {
  const seatPriceIds = getSeatPriceIds();
  const items = subscription.items.data;
  const seatItem = items.find((item) => seatPriceIds.includes(item.price.id));
  const baseItem =
    items.find(
      (item) => item !== seatItem && item.price.recurring?.usage_type !== "metered"
    ) ?? items[0];
  return { baseItem, seatItem, seatQuantity: seatItem?.quantity ?? 0 };
}

/**
 * Set the paid seats of a Stripe subscription to `extraSeats`. Adding seats to a paying
 * subscription charges the prorated amount right away; removing seats gives no credit, like a
 * cancellation (no refund, decided 2026-12-08). During a trial nothing is billed yet. Returns
 * the quantity now on the subscription.
 */
async function applySeatQuantity(
  stripe: Stripe,
  subscriptionId: string,
  desired: number
): Promise<number> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const { baseItem, seatItem } = describeSubscriptionItems(subscription);
  const current = seatItem?.quantity ?? 0;
  if (current === desired) {
    return current;
  }
  const prorationBehavior =
    desired > current && subscription.status !== "trialing" ? "always_invoice" : "none";
  if (!seatItem) {
    const interval = toBillingInterval(baseItem?.price.recurring?.interval) ?? "month";
    await stripe.subscriptionItems.create({
      subscription: subscriptionId,
      price: requireConfig(getSeatPriceId(interval), "STRIPE_PRICE_ID_SEAT_*"),
      quantity: desired,
      proration_behavior: prorationBehavior,
    });
  } else if (desired === 0) {
    await stripe.subscriptionItems.del(seatItem.id, { proration_behavior: "none" });
  } else {
    await stripe.subscriptionItems.update(seatItem.id, {
      quantity: desired,
      proration_behavior: prorationBehavior,
    });
  }
  return desired;
}

const SEAT_SYNC_RETRY_MS = 15 * 60 * 1000;
const SEAT_SYNC_MAX_RETRIES = 3;
const SEAT_SYNC_MAX_ROUNDS = 5;

/**
 * Bring the paid seats of a workspace's Stripe subscription in line with its members.
 * Scheduled after each membership change (`scheduleSeatSync`). Only one sync runs per
 * workspace at a time; a change during a sync makes it run again with the new count.
 */
export const syncSeats = internalAction({
  args: { workspaceId: v.id("workspaces"), retry: v.optional(v.number()) },
  handler: async (ctx, args): Promise<void> => {
    const secretKey = getStripeSecretKey();
    if (!secretKey) {
      return;
    }
    const stripe = createStripeClient(secretKey);
    for (let round = 0; round < SEAT_SYNC_MAX_ROUNDS; round += 1) {
      const start = await ctx.runMutation(internal.billing.seats.beginSeatSync, {
        workspaceId: args.workspaceId,
      });
      if (!start) {
        return;
      }
      let seatQuantity: number;
      try {
        seatQuantity = await applySeatQuantity(stripe, start.stripeSubscriptionId, start.extraSeats);
      } catch (error) {
        await ctx.runMutation(internal.billing.seats.endSeatSync, { workspaceId: args.workspaceId });
        const retry = args.retry ?? 0;
        console.error(
          `[billing] seat sync failed for workspace ${args.workspaceId} (attempt ${retry + 1})`,
          error instanceof Error ? error.message : error
        );
        if (retry < SEAT_SYNC_MAX_RETRIES) {
          await ctx.scheduler.runAfter(SEAT_SYNC_RETRY_MS, internal.billing.stripe.syncSeats, {
            workspaceId: args.workspaceId,
            retry: retry + 1,
          });
        }
        return;
      }
      const { runAgain } = await ctx.runMutation(internal.billing.seats.endSeatSync, {
        workspaceId: args.workspaceId,
        seatQuantity,
      });
      if (!runAgain) {
        return;
      }
    }
  },
});

/**
 * The subscription a payment belongs to, through the invoice it paid. A charge no longer
 * carries its invoice: Stripe links them by an invoice payment. `undefined` for a payment
 * that is not a subscription invoice (an AI reply pack, for example).
 */
async function subscriptionOfPayment(
  stripe: Stripe,
  paymentIntentId: string | undefined
): Promise<string | undefined> {
  if (!paymentIntentId) {
    return undefined;
  }
  const payments = await stripe.invoicePayments.list({
    payment: { type: "payment_intent", payment_intent: paymentIntentId },
    expand: ["data.invoice"],
    limit: 1,
  });
  const invoice = payments.data[0]?.invoice;
  if (!invoice || typeof invoice === "string" || invoice.deleted) {
    return undefined;
  }
  return idOf(invoice.parent?.subscription_details?.subscription);
}

/**
 * A subscription payment refunded in full, or a dispute lost on one (#137): end the
 * subscription in answel at once, then in Stripe. Stripe does not cancel it by itself.
 */
async function endSubscriptionForPaymentReversal(
  ctx: ActionCtx,
  stripe: Stripe,
  event: Stripe.Event,
  paymentIntentId: string | undefined,
  reason: "refund" | "dispute_lost"
): Promise<StripeWebhookResult> {
  const subscriptionId = await subscriptionOfPayment(stripe, paymentIntentId);
  if (!subscriptionId) {
    return { status: "ignored", reason: "not_a_subscription_payment" };
  }
  const result = await ctx.runMutation(
    internal.billing.subscriptions.endSubscriptionForPaymentReversal,
    { eventCreatedAt: event.created * 1000, stripeSubscriptionId: subscriptionId, reason }
  );
  if (!result.applied) {
    return { status: "ignored", reason: result.reason ?? "not_applied" };
  }
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") {
    // No proration credit: the payment has already been given back
    await stripe.subscriptions.cancel(subscriptionId, { prorate: false, invoice_now: false });
  }
  return { status: "processed" };
}

/**
 * A deleted workspace (#60) must not be billed again: cancel its Stripe subscription now,
 * without refund or proration credit (no refund on cancellation, terms section 12).
 */
export const cancelSubscriptionOfDeletedWorkspace = internalAction({
  args: { stripeSubscriptionId: v.string() },
  handler: async (_ctx, args): Promise<void> => {
    const secretKey = getStripeSecretKey();
    if (!secretKey) {
      return;
    }
    const stripe = createStripeClient(secretKey);
    const subscription = await stripe.subscriptions.retrieve(args.stripeSubscriptionId);
    if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") {
      await stripe.subscriptions.cancel(args.stripeSubscriptionId, {
        prorate: false,
        invoice_now: false,
      });
    }
  },
});

/** Verify a Stripe webhook delivery and apply it. Called by the HTTP route `/api/stripe/webhook`. */
export const handleStripeWebhook = internalAction({
  args: { payload: v.string(), signature: v.string() },
  handler: async (ctx, args): Promise<StripeWebhookResult> => {
    const secretKey = getStripeSecretKey();
    const webhookSecret = getStripeWebhookSecret();
    if (!secretKey || !webhookSecret) {
      console.error("[billing] Stripe webhook received but STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing");
      return { status: "not_configured" };
    }

    let event: Stripe.Event;
    try {
      event = await createStripeClient(secretKey).webhooks.constructEventAsync(
        args.payload,
        args.signature,
        webhookSecret
      );
    } catch {
      return { status: "invalid_signature" };
    }

    const stripe = createStripeClient(secretKey);
    switch (event.type) {
      case "charge.refunded": {
        const charge = event.data.object;
        // A partial refund (a seat, a goodwill gesture) does not end the subscription
        if (!charge.refunded) {
          return { status: "ignored", reason: "partial_refund" };
        }
        return await endSubscriptionForPaymentReversal(
          ctx,
          stripe,
          event,
          idOf(charge.payment_intent),
          "refund"
        );
      }
      case "charge.dispute.closed": {
        const dispute = event.data.object;
        if (dispute.status !== "lost") {
          return { status: "ignored", reason: "dispute_not_lost" };
        }
        return await endSubscriptionForPaymentReversal(
          ctx,
          stripe,
          event,
          idOf(dispute.payment_intent),
          "dispute_lost"
        );
      }
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        if (isPackSession(session)) {
          return await grantPaidPack(ctx, session, event.created);
        }
        return { status: "ignored", reason: "not_a_pack" };
      }
      case "checkout.session.completed": {
        const session = event.data.object;
        if (isPackSession(session)) {
          return await grantPaidPack(ctx, session, event.created);
        }
        if (session.mode !== "subscription") {
          return { status: "ignored", reason: "not_a_subscription" };
        }
        const result = await ctx.runMutation(internal.billing.subscriptions.linkCheckoutSession, {
          workspaceId: session.metadata?.[STRIPE_WORKSPACE_METADATA_KEY] ?? undefined,
          stripeCustomerId: idOf(session.customer),
          stripeSubscriptionId: idOf(session.subscription),
        });
        if (result.applied) {
          await dispatchStripePurchaseToGa4(ctx, session, event.created);
          return { status: "processed" };
        }
        return { status: "ignored", reason: result.reason ?? "not_applied" };
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        const subscription = event.data.object;
        const { baseItem: item, seatQuantity } = describeSubscriptionItems(subscription);
        const interval = item?.price.recurring?.interval;
        const customerId = idOf(subscription.customer);
        if (!customerId) {
          return { status: "ignored", reason: "no_customer" };
        }
        const result = await ctx.runMutation(
          internal.billing.subscriptions.applyStripeSubscription,
          {
            eventCreatedAt: event.created * 1000,
            workspaceId: subscription.metadata?.[STRIPE_WORKSPACE_METADATA_KEY] ?? undefined,
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscription.id,
            stripeStatus: subscription.status,
            stripePriceId: item?.price.id,
            billingInterval: toBillingInterval(interval),
            currency: subscription.currency,
            currentPeriodEnd: item ? item.current_period_end * 1000 : undefined,
            // With flexible billing mode, a cancellation from the portal sets `cancel_at` and
            // leaves `cancel_at_period_end` false
            cancelAtPeriodEnd:
              subscription.cancel_at_period_end || subscription.cancel_at !== null,
            seatQuantity,
            founderPrice: item !== undefined && getFounderPriceIds().includes(item.price.id),
            canceledForNonPayment:
              subscription.cancellation_details?.reason === "payment_failed",
          }
        );
        return result.applied
          ? { status: "processed" }
          : { status: "ignored", reason: result.reason ?? "not_applied" };
      }
      default:
        return { status: "ignored", reason: "unhandled_event_type" };
    }
  },
});
