import { v } from "convex/values";
import { internal } from "../_generated/api";
import { startDataDeletion } from "../dataDeletion";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { authQuery } from "../lib/authWrappers";
import { getWorkspaceMembership, memberHasPermission, type Role } from "../permissions";
import { billingIntervalValidator } from "../schema/billingTables";
import { createError } from "../utils/errors";
import {
  READ_ONLY_RETENTION_MS,
  SECOND_REMINDER_AFTER_MS,
  TRIAL_ENDING_NOTICE_MIN_MS,
  TRIAL_ENDING_NOTICE_MS,
  getWorkspaceAccess,
  getWorkspaceSubscription,
  isBillingEnforced,
  mapStripeSubscriptionStatus,
  startWorkspaceTrial,
  statusTransitionPatch,
  type SubscriptionStatus,
  type WorkspaceAccess,
} from "./access";
import {
  BILLING_MANAGE_PERMISSION,
  EURO_BILLING_COUNTRIES,
  FOUNDER_OFFER_ENDS_AT,
  INCLUDED_SEATS,
  extraSeats,
  getFounderPriceIds,
  isBillingConfigured,
  isFounderOfferConfigured,
  type BillingInterval,
} from "./config";
import { claimFounderSlot, founderPriceAtCheckout } from "./founder";
import { countPendingInvitations, countWorkspaceMembers } from "./seats";
import { scheduleWorkspaceMemberContactSync } from "../kirakoContactSync";

const LIFECYCLE_BATCH_SIZE = 50;

export type BillingStatus = {
  status: SubscriptionStatus | "none";
  access: WorkspaceAccess;
  // Suspended by a platform admin (#416): read-only whatever the subscription
  suspended: boolean;
  enforced: boolean;
  configured: boolean;
  canManage: boolean;
  trialEndsAt: number | null;
  billingInterval: BillingInterval | null;
  currency: string | null;
  currentPeriodEnd: number | null;
  // The paid subscription is still in the free days kept from the trial (Stripe `trialing`):
  // nothing is charged before `currentPeriodEnd`, the end of that trial
  subscriptionTrialing: boolean;
  cancelAtPeriodEnd: boolean;
  hasBillingAccount: boolean;
  readOnlySince: number | null;
  dataDeletionAt: number | null;
  // Billing countries charged in euros, for the country picker of the settings page
  euroBillingCountries: string[];
  seats: {
    members: number;
    pendingInvitations: number;
    included: number;
    // Paid seats: members beyond the included ones
    paid: number;
  };
  founder: {
    // The current subscription is at the founder price
    current: boolean;
    // The next Checkout would get the founder price
    atCheckout: boolean;
    // Exclusive deadline timestamp (2027-01-01T00:00:00Z, i.e. valid through Dec 31, 2026 UTC),
    // or `null` when the offer is not configured on this deployment
    endsAt: number | null;
  };
};

/** Billing state of a workspace, for the settings page. Any member can read it. */
export const getBillingStatus = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<BillingStatus> => {
    const membership = await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    const now = Date.now();
    const enforced = isBillingEnforced();
    const workspace = await ctx.db.get(args.workspaceId);
    const suspended = workspace?.suspendedAt !== undefined;
    const access = suspended
      ? "read_only"
      : enforced
        ? getWorkspaceAccess(subscription, now)
        : "full";
    const members = await countWorkspaceMembers(ctx, args.workspaceId);
    const founderConfigured = isFounderOfferConfigured();
    return {
      status: subscription?.status ?? "none",
      access,
      suspended,
      enforced,
      configured: isBillingConfigured(),
      canManage: memberHasPermission(
        { role: membership.role as Role, permissions: membership.permissions },
        BILLING_MANAGE_PERMISSION
      ),
      trialEndsAt: subscription?.trialEndsAt ?? null,
      billingInterval: subscription?.billingInterval ?? null,
      currency: subscription?.currency ?? null,
      currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
      subscriptionTrialing:
        subscription?.status === "active" && subscription.stripeSubscriptionStatus === "trialing",
      cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
      hasBillingAccount: Boolean(subscription?.stripeCustomerId),
      readOnlySince: subscription?.readOnlySince ?? null,
      dataDeletionAt:
        subscription?.readOnlySince !== undefined
          ? subscription.readOnlySince + READ_ONLY_RETENTION_MS
          : null,
      euroBillingCountries: [...EURO_BILLING_COUNTRIES],
      seats: {
        members,
        pendingInvitations: await countPendingInvitations(ctx, args.workspaceId),
        included: INCLUDED_SEATS,
        paid: extraSeats(members),
      },
      founder: {
        current:
          subscription?.stripePriceId !== undefined &&
          getFounderPriceIds().includes(subscription.stripePriceId),
        atCheckout: founderPriceAtCheckout(subscription, now),
        endsAt: founderConfigured ? FOUNDER_OFFER_ENDS_AT : null,
      },
    };
  },
});

export type CheckoutContext = {
  workspaceName: string;
  status: SubscriptionStatus | "none";
  stripeCustomerId: string | null;
  hasLiveSubscription: boolean;
  // End of the running trial, kept when the workspace subscribes before it ends
  trialEndsAt: number | null;
  // Members beyond the included seats, billed from the start of the subscription
  extraSeats: number;
};

export const getCheckoutContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<CheckoutContext> => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    return {
      workspaceName: workspace.name,
      status: subscription?.status ?? "none",
      stripeCustomerId: subscription?.stripeCustomerId ?? null,
      // A failed payment is fixed in the portal, not with a second subscription
      hasLiveSubscription:
        Boolean(subscription?.stripeSubscriptionId) &&
        (subscription?.status === "active" || subscription?.status === "past_due"),
      trialEndsAt: subscription?.status === "trialing" ? subscription.trialEndsAt : null,
      extraSeats: extraSeats(await countWorkspaceMembers(ctx, args.workspaceId)),
    };
  },
});

/** Record the Stripe customer of a workspace. Returns the one to use if another call won. */
export const setStripeCustomerId = internalMutation({
  args: { workspaceId: v.id("workspaces"), stripeCustomerId: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const subscriptionId = await startWorkspaceTrial(ctx, args.workspaceId);
    const subscription = await ctx.db.get(subscriptionId);
    if (subscription?.stripeCustomerId) {
      return subscription.stripeCustomerId;
    }
    await ctx.db.patch(subscriptionId, {
      stripeCustomerId: args.stripeCustomerId,
      updatedAt: Date.now(),
    });
    return args.stripeCustomerId;
  },
});

type WebhookApplyResult = { applied: boolean; reason?: string };

async function findSubscriptionRow(
  ctx: MutationCtx,
  refs: { workspaceId?: string; stripeSubscriptionId?: string; stripeCustomerId?: string }
): Promise<Doc<"workspaceSubscriptions"> | null> {
  if (refs.workspaceId) {
    const workspaceId = ctx.db.normalizeId("workspaces", refs.workspaceId);
    const workspace = workspaceId ? await ctx.db.get(workspaceId) : null;
    if (workspace) {
      const subscriptionId = await startWorkspaceTrial(ctx, workspace._id);
      return await ctx.db.get(subscriptionId);
    }
  }
  if (refs.stripeSubscriptionId) {
    const bySubscription = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_stripe_subscription_id", (q) =>
        q.eq("stripeSubscriptionId", refs.stripeSubscriptionId)
      )
      .first();
    if (bySubscription) {
      return bySubscription;
    }
  }
  if (refs.stripeCustomerId) {
    return await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_stripe_customer_id", (q) => q.eq("stripeCustomerId", refs.stripeCustomerId))
      .first();
  }
  return null;
}

/**
 * Claim a server-side analytics event key once (e.g. `ga4:purchase:<sessionId>`) so Stripe
 * webhook retries never dispatch duplicate GA4 Measurement Protocol events (#434).
 */
export const claimAnalyticsDispatch = internalMutation({
  args: {
    eventKey: v.string(),
    workspaceId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ claimed: boolean }> => {
    const existing = await ctx.db
      .query("analyticsDispatches")
      .withIndex("by_event_key", (q) => q.eq("eventKey", args.eventKey))
      .first();
    if (existing) {
      return { claimed: false };
    }
    const workspaceId = args.workspaceId
      ? ctx.db.normalizeId("workspaces", args.workspaceId) ?? undefined
      : undefined;
    await ctx.db.insert("analyticsDispatches", {
      eventKey: args.eventKey,
      workspaceId,
      sentAt: Date.now(),
    });
    return { claimed: true };
  },
});

/** `checkout.session.completed`: link the Stripe customer and subscription to the workspace. */
export const linkCheckoutSession = internalMutation({
  args: {
    workspaceId: v.optional(v.string()),
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<WebhookApplyResult> => {
    if (!args.workspaceId) {
      return { applied: false, reason: "not_answel" };
    }
    const row = await findSubscriptionRow(ctx, { workspaceId: args.workspaceId });
    if (!row) {
      return { applied: false, reason: "unknown_workspace" };
    }
    await ctx.db.patch(row._id, {
      stripeCustomerId: row.stripeCustomerId ?? args.stripeCustomerId,
      stripeSubscriptionId: row.stripeSubscriptionId ?? args.stripeSubscriptionId,
      updatedAt: Date.now(),
    });
    return { applied: true };
  },
});

/** `customer.subscription.*`: apply the subscription snapshot carried by the event. */
export const applyStripeSubscription = internalMutation({
  args: {
    eventCreatedAt: v.number(),
    workspaceId: v.optional(v.string()),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    stripeStatus: v.string(),
    stripePriceId: v.optional(v.string()),
    billingInterval: v.optional(billingIntervalValidator),
    currency: v.optional(v.string()),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.boolean(),
    // Quantity of the seat item, 0 without one
    seatQuantity: v.number(),
    // The base item is at a founder price
    founderPrice: v.boolean(),
    // Stripe ended the subscription after the last failed payment (`cancellation_details.reason`)
    canceledForNonPayment: v.boolean(),
  },
  handler: async (ctx, args): Promise<WebhookApplyResult> => {
    const row = await findSubscriptionRow(ctx, args);
    if (!row) {
      return { applied: false, reason: "not_answel" };
    }
    if (row.lastStripeEventAt !== undefined && args.eventCreatedAt < row.lastStripeEventAt) {
      return { applied: false, reason: "stale_event" };
    }

    const mappedStatus = mapStripeSubscriptionStatus(args.stripeStatus);
    // A subscription ended by a refund or a lost dispute stays ended (#137)
    if (
      row.paymentReversal?.stripeSubscriptionId === args.stripeSubscriptionId &&
      mappedStatus !== "canceled"
    ) {
      return { applied: false, reason: "payment_reversed" };
    }
    // An older subscription ending must not override the workspace's current one
    if (
      row.stripeSubscriptionId &&
      row.stripeSubscriptionId !== args.stripeSubscriptionId &&
      mappedStatus !== "active"
    ) {
      return { applied: false, reason: "other_subscription" };
    }

    const now = Date.now();
    const founderPatch: Partial<Doc<"workspaceSubscriptions">> = {};
    if (mappedStatus === "active") {
      // The checkout is over: release the slot held during it, take it for good if founder
      founderPatch.founderReservedUntil = undefined;
      founderPatch.canceledForNonPayment = undefined;
      if (args.founderPrice && !row.founderPricing) {
        await claimFounderSlot(ctx, now);
        founderPatch.founderPricing = true;
      }
    } else if (mappedStatus === "canceled") {
      founderPatch.canceledForNonPayment = args.canceledForNonPayment;
    }
    await ctx.db.patch(row._id, {
      ...founderPatch,
      seatQuantity: args.seatQuantity,
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      stripeSubscriptionStatus: args.stripeStatus,
      stripePriceId: args.stripePriceId,
      billingInterval: args.billingInterval,
      currency: args.currency,
      currentPeriodEnd: args.currentPeriodEnd,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd,
      lastStripeEventAt: args.eventCreatedAt,
      updatedAt: now,
      ...(mappedStatus
        ? statusTransitionPatch(row, mappedStatus, now, {
            // `past_due`: Stripe is still retrying. `unpaid` or `paused`: it has stopped.
            retriesExhausted: args.stripeStatus !== "past_due",
          })
        : {}),
    });
    await scheduleWorkspaceMemberContactSync(ctx, row.workspaceId);
    return { applied: true };
  },
});

/**
 * `charge.refunded` (full refund) or `charge.dispute.closed` (lost) on a payment of the
 * workspace's current subscription: the subscription ends now, the workspace is read-only at
 * once and the founder price is lost (decided 2026-12-09, #137). Returns whether the Stripe
 * subscription must still be canceled.
 */
export const endSubscriptionForPaymentReversal = internalMutation({
  args: {
    eventCreatedAt: v.number(),
    stripeSubscriptionId: v.string(),
    stripeCustomerId: v.optional(v.string()),
    reason: v.union(v.literal("refund"), v.literal("dispute_lost")),
  },
  handler: async (ctx, args): Promise<WebhookApplyResult> => {
    const row = await findSubscriptionRow(ctx, args);
    if (!row) {
      return { applied: false, reason: "not_answel" };
    }
    // A payment of an older subscription does not end the current one
    if (row.stripeSubscriptionId !== args.stripeSubscriptionId) {
      return { applied: false, reason: "other_subscription" };
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      ...statusTransitionPatch(row, "canceled", now),
      // The customer did not keep the payment: the founder price is not kept (#63)
      canceledForNonPayment: false,
      cancelAtPeriodEnd: false,
      paymentReversal: row.paymentReversal ?? {
        stripeSubscriptionId: args.stripeSubscriptionId,
        reason: args.reason,
        at: now,
      },
      lastStripeEventAt: Math.max(row.lastStripeEventAt ?? 0, args.eventCreatedAt),
    });
    await scheduleWorkspaceMemberContactSync(ctx, row.workspaceId);
    return { applied: true };
  },
});

/**
 * One-off migration for the launch: open a 14-day trial for every workspace created before
 * billing existed (no subscription row). Idempotent, runs in batches and reschedules itself
 * until every workspace has been seen. Never scheduled automatically: run it by hand (see
 * docs/facturation-stripe.md).
 */
export const startTrialsForExistingWorkspaces = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ started: number; isDone: boolean }> => {
    const batchSize = args.batchSize ?? 100;
    const page = await ctx.db
      .query("workspaces")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });
    const now = Date.now();
    let started = 0;
    for (const workspace of page.page) {
      if (!(await getWorkspaceSubscription(ctx, workspace._id))) {
        await startWorkspaceTrial(ctx, workspace._id, now);
        await scheduleWorkspaceMemberContactSync(ctx, workspace._id);
        started += 1;
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.billing.subscriptions.startTrialsForExistingWorkspaces,
        { cursor: page.continueCursor, batchSize }
      );
    }
    console.info(`[billing] trials started for ${started} existing workspace(s) in this batch`);
    return { started, isDone: page.isDone };
  },
});

/**
 * Hourly billing lifecycle: an e-mail 3 days before the end of a trial, trials that ended become
 * read-only, then two reminder e-mails,
 * then the workspace is flagged for data deletion 90 days after it became read-only.
 */
export const runLifecycle = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ processed: number }> => {
    if (!isBillingEnforced()) {
      return { processed: 0 };
    }
    const now = Date.now();
    let processed = 0;
    let hasMore = false;

    // Trials ending within 3 days get one e-mail, at most (#391). Trials subscribed in the
    // meantime are `active` (Stripe keeps the remaining days) and lose nothing: no e-mail
    const endingTrials = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_status_and_trial_ending_reminder_and_trial_ends_at", (q) =>
        q
          .eq("status", "trialing")
          .eq("trialEndingReminderSentAt", undefined)
          .gt("trialEndsAt", now + TRIAL_ENDING_NOTICE_MIN_MS)
          .lte("trialEndsAt", now + TRIAL_ENDING_NOTICE_MS)
      )
      .take(LIFECYCLE_BATCH_SIZE);
    hasMore ||= endingTrials.length === LIFECYCLE_BATCH_SIZE;
    for (const row of endingTrials) {
      await ctx.db.patch(row._id, { trialEndingReminderSentAt: now, updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.billing.reminders.sendTrialEndingReminder, {
        workspaceId: row.workspaceId,
      });
      processed += 1;
    }

    const expiredTrials = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_status_and_trial_ends_at", (q) =>
        q.eq("status", "trialing").lte("trialEndsAt", now)
      )
      .take(LIFECYCLE_BATCH_SIZE);
    hasMore ||= expiredTrials.length === LIFECYCLE_BATCH_SIZE;
    for (const row of expiredTrials) {
      // The read-only countdown starts at the end of the trial, not when this job runs
      await ctx.db.patch(
        row._id,
        statusTransitionPatch(row, "trial_expired", now, { readOnlyFrom: row.trialEndsAt })
      );
      await scheduleWorkspaceMemberContactSync(ctx, row.workspaceId);
      processed += 1;
    }

    const needFirstReminder = await ctx.db
      .query("workspaceSubscriptions")
      // A failed payment sets `readOnlySince` 7 days ahead: wait until it is reached
      .withIndex("by_read_only_stage_and_read_only_since", (q) =>
        q.eq("readOnlyStage", "entered").lte("readOnlySince", now)
      )
      .take(LIFECYCLE_BATCH_SIZE);
    hasMore ||= needFirstReminder.length === LIFECYCLE_BATCH_SIZE;
    for (const row of needFirstReminder) {
      await ctx.db.patch(row._id, { readOnlyStage: "first_reminder_sent", updatedAt: now });
      await scheduleReminder(ctx, row.workspaceId, "first");
      processed += 1;
    }

    const needSecondReminder = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_read_only_stage_and_read_only_since", (q) =>
        q.eq("readOnlyStage", "first_reminder_sent").lte("readOnlySince", now - SECOND_REMINDER_AFTER_MS)
      )
      .take(LIFECYCLE_BATCH_SIZE);
    hasMore ||= needSecondReminder.length === LIFECYCLE_BATCH_SIZE;
    for (const row of needSecondReminder) {
      await ctx.db.patch(row._id, { readOnlyStage: "second_reminder_sent", updatedAt: now });
      await scheduleReminder(ctx, row.workspaceId, "second");
      processed += 1;
    }

    const retentionOver = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_read_only_stage_and_read_only_since", (q) =>
        q.eq("readOnlyStage", "second_reminder_sent").lte("readOnlySince", now - READ_ONLY_RETENTION_MS)
      )
      .take(LIFECYCLE_BATCH_SIZE);
    hasMore ||= retentionOver.length === LIFECYCLE_BATCH_SIZE;
    for (const row of retentionOver) {
      await ctx.db.patch(row._id, { readOnlyStage: "deletion_due", updatedAt: now });
      // 90 days without payment: the workspace and all its data are deleted (#60)
      await startDataDeletion(ctx, {
        scope: "workspace",
        workspaceId: row.workspaceId,
        reason: "retention_expired",
      });
      processed += 1;
    }

    if (hasMore) {
      await ctx.scheduler.runAfter(0, internal.billing.subscriptions.runLifecycle, {});
    }
    return { processed };
  },
});

async function scheduleReminder(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  kind: "first" | "second"
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.billing.reminders.sendReadOnlyReminder, {
    workspaceId,
    kind,
  });
}

export type ReminderContext = {
  workspaceName: string;
  recipients: string[];
  dataDeletionAt: number | null;
  stillReadOnly: boolean;
};

async function loadReminderContext(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<ReminderContext | null> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    return null;
  }
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const members = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(200);
  const recipients: string[] = [];
  for (const member of members) {
    if (member.role !== "owner" && member.role !== "admin") {
      continue;
    }
    const user = await ctx.db.get(member.userId);
    if (user?.email) {
      recipients.push(user.email);
    }
  }
  return {
    workspaceName: workspace.name,
    recipients,
    dataDeletionAt:
      subscription?.readOnlySince !== undefined
        ? subscription.readOnlySince + READ_ONLY_RETENTION_MS
        : null,
    stillReadOnly: getWorkspaceAccess(subscription, Date.now()) === "read_only",
  };
}

export const getReminderContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<ReminderContext | null> =>
    await loadReminderContext(ctx, args.workspaceId),
});

export type TrialEndingContext = {
  workspaceName: string;
  recipients: string[];
  trialEndsAt: number;
  // Still in the trial without a subscription, and not over yet
  stillTrialing: boolean;
  // A subscription started now would get the founder price
  founderAtCheckout: boolean;
};

export const getTrialEndingContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<TrialEndingContext | null> => {
    const reminder = await loadReminderContext(ctx, args.workspaceId);
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    if (!reminder || !subscription) {
      return null;
    }
    const now = Date.now();
    return {
      workspaceName: reminder.workspaceName,
      recipients: reminder.recipients,
      trialEndsAt: subscription.trialEndsAt,
      stillTrialing: subscription.status === "trialing" && subscription.trialEndsAt > now,
      founderAtCheckout: founderPriceAtCheckout(subscription, now),
    };
  },
});
