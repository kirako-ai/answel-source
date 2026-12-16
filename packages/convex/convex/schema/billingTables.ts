import { defineTable } from "convex/server";
import { v } from "convex/values";

export const subscriptionStatusValidator = v.union(
  // 14-day trial without a card, started when the workspace is created
  v.literal("trialing"),
  // Paid Stripe subscription in good standing
  v.literal("active"),
  // Stripe payment failed (past_due, unpaid or paused on Stripe's side). Full access during
  // the 7-day retry period, read-only after it.
  v.literal("past_due"),
  // Stripe subscription ended
  v.literal("canceled"),
  // Trial ended without a subscription
  v.literal("trial_expired")
);

export const readOnlyStageValidator = v.union(
  v.literal("entered"),
  v.literal("first_reminder_sent"),
  v.literal("second_reminder_sent"),
  // Retention period over: the workspace data can be deleted (#60)
  v.literal("deletion_due")
);

export const billingIntervalValidator = v.union(v.literal("month"), v.literal("year"));

export const billingTables = {
  // One row per workspace. Kept apart from `workspaces` because Stripe webhooks update it
  // often. AI overage (#49) adds optional fields here.
  workspaceSubscriptions: defineTable({
    workspaceId: v.id("workspaces"),
    status: subscriptionStatusValidator,
    trialStartedAt: v.number(),
    trialEndsAt: v.number(),

    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    // Raw Stripe subscription status, kept for support and debugging
    stripeSubscriptionStatus: v.optional(v.string()),
    stripePriceId: v.optional(v.string()),
    billingInterval: v.optional(billingIntervalValidator),
    currency: v.optional(v.string()),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
    // `created` of the last Stripe event applied, in ms, to skip events delivered out of order
    lastStripeEventAt: v.optional(v.number()),

    // When the workspace becomes read-only: now for an ended trial or subscription, 7 days
    // after a failed payment (in the future during the retry period). Cleared when it pays.
    // `stripePriceId` above is kept after a cancellation: founder pricing (#63) can reuse it
    // when the workspace subscribes again within the 90 days.
    readOnlySince: v.optional(v.number()),
    readOnlyStage: v.optional(readOnlyStageValidator),
    // Stripe ended the subscription after the last failed payment retry, not at the customer's
    // request. A founder workspace that pays again within the 90 days keeps its price (#63).
    canceledForNonPayment: v.optional(v.boolean()),
    // A payment of this subscription was refunded or lost in a dispute (#137): the subscription
    // ended at once and the founder price is lost. Later Stripe events cannot reactivate it.
    paymentReversal: v.optional(
      v.object({
        stripeSubscriptionId: v.string(),
        reason: v.union(v.literal("refund"), v.literal("dispute_lost")),
        at: v.number(),
      })
    ),

    // Paid seats on the Stripe subscription, as last reported by Stripe (#48)
    seatQuantity: v.optional(v.number()),
    // Single-flight lock of the seat sync with Stripe: only one sync runs per workspace. A
    // membership change during a sync sets `seatSyncDirty`, and the running sync runs again.
    seatSyncLeaseUntil: v.optional(v.number()),
    seatSyncDirty: v.optional(v.boolean()),

    // Founder pricing (#63). `founderPricing`: the workspace took one of the founder slots
    // (kept even after a cancellation, the slot is not given back). `founderReservedUntil`: a
    // slot held while the customer is on the Checkout page.
    founderPricing: v.optional(v.boolean()),
    founderReservedUntil: v.optional(v.number()),
    // "Your trial ends in 3 days" e-mail (#391): set when it is scheduled, so it goes out once
    trialEndingReminderSentAt: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_status_and_trial_ends_at", ["status", "trialEndsAt"])
    .index("by_status_and_trial_ending_reminder_and_trial_ends_at", [
      "status",
      "trialEndingReminderSentAt",
      "trialEndsAt",
    ])
    .index("by_read_only_stage_and_read_only_since", ["readOnlyStage", "readOnlySince"])
    .index("by_stripe_subscription_id", ["stripeSubscriptionId"])
    .index("by_stripe_customer_id", ["stripeCustomerId"])
    .index("by_founder_reserved_until", ["founderReservedUntil"]),

  // Global billing counters, one row per key. `founder_slots`: founder slots taken so far.
  billingCounters: defineTable({
    key: v.literal("founder_slots"),
    value: v.number(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  // Server-side analytics dispatches (GA4 Measurement Protocol, #434), keyed by eventKey
  // (e.g. `ga4:purchase:<stripeCheckoutSessionId>`) so Stripe webhook retries never double-send.
  analyticsDispatches: defineTable({
    eventKey: v.string(),
    workspaceId: v.optional(v.id("workspaces")),
    sentAt: v.number(),
  })
    .index("by_event_key", ["eventKey"])
    .index("by_workspace", ["workspaceId"]),
};
