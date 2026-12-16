import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { createError } from "../utils/errors";

export const DAY_MS = 24 * 60 * 60 * 1000;

export const TRIAL_DURATION_MS = 14 * DAY_MS;
// Data is kept 90 days after the workspace becomes read-only (decided 2026-12-06)
export const READ_ONLY_RETENTION_MS = 90 * DAY_MS;
// Second reminder e-mail on day 60, 30 days before the data can be deleted (decided 2026-12-08)
export const SECOND_REMINDER_AFTER_MS = 60 * DAY_MS;
// After a failed renewal, Stripe retries for 7 days before the workspace becomes read-only
// (decided 2026-12-08)
export const PAYMENT_GRACE_MS = 7 * DAY_MS;

// "Your trial ends in 3 days" e-mail (#391): sent once, between 3 days and 1 day before the end
export const TRIAL_ENDING_NOTICE_MS = 3 * DAY_MS;
export const TRIAL_ENDING_NOTICE_MIN_MS = DAY_MS;
// Stripe Checkout refuses a `trial_end` less than 48 hours ahead. One hour of margin covers
// the time the customer spends on the Checkout page.
export const MIN_CHECKOUT_TRIAL_MS = 49 * 60 * 60 * 1000;

/**
 * `subscription_data.trial_end` (Unix seconds) that keeps the remaining trial days when a
 * workspace subscribes during its trial. `undefined` when too little time is left: the
 * customer is then charged right away.
 */
export function checkoutTrialEnd(trialEndsAt: number | null, now: number): number | undefined {
  if (trialEndsAt === null || trialEndsAt - now < MIN_CHECKOUT_TRIAL_MS) {
    return undefined;
  }
  return Math.floor(trialEndsAt / 1000);
}

export type SubscriptionStatus =Doc<"workspaceSubscriptions">["status"];
export type WorkspaceAccess = "full" | "read_only";
type SubscriptionPatch = Partial<Omit<Doc<"workspaceSubscriptions">, "_id" | "_creationTime">>;

/**
 * Billing is enforced only on deployments where Stripe is configured. Development and test
 * deployments without `STRIPE_SECRET_KEY` never become read-only.
 */
export function isBillingEnforced(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

/**
 * Whether a workspace can still be written to. A workspace without a subscription row was
 * created before billing existed: it keeps full access. After a failed payment, the workspace
 * keeps full access until `readOnlySince`, the end of the 7-day retry period.
 */
export function getWorkspaceAccess(
  subscription: Pick<
    Doc<"workspaceSubscriptions">,
    "status" | "trialEndsAt" | "readOnlySince"
  > | null,
  now: number
): WorkspaceAccess {
  if (!subscription) {
    return "full";
  }
  switch (subscription.status) {
    case "active":
      return "full";
    case "trialing":
      return now < subscription.trialEndsAt ? "full" : "read_only";
    case "past_due":
      return subscription.readOnlySince !== undefined && now < subscription.readOnlySince
        ? "full"
        : "read_only";
    default:
      return "read_only";
  }
}

type ReaderCtx = { db: DatabaseReader };
type WriterCtx = { db: DatabaseWriter };

export async function getWorkspaceSubscription(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">
): Promise<Doc<"workspaceSubscriptions"> | null> {
  return await ctx.db
    .query("workspaceSubscriptions")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique();
}

/** Start the 14-day trial of a new workspace. Does nothing if the workspace already has one. */
export async function startWorkspaceTrial(
  ctx: WriterCtx,
  workspaceId: Id<"workspaces">,
  now: number = Date.now()
): Promise<Id<"workspaceSubscriptions">> {
  const existing = await getWorkspaceSubscription(ctx, workspaceId);
  if (existing) {
    return existing._id;
  }
  return await ctx.db.insert("workspaceSubscriptions", {
    workspaceId,
    status: "trialing",
    trialStartedAt: now,
    trialEndsAt: now + TRIAL_DURATION_MS,
    createdAt: now,
    updatedAt: now,
  });
}

export const WORKSPACE_SUSPENDED_MESSAGE =
  "This workspace is suspended. Contact support@answel.com to restore it.";

/**
 * Effective access of a workspace, taking into account whether billing is enforced. A
 * workspace suspended by a platform admin (#416) is read-only whatever its subscription, even
 * where billing is not enforced.
 */
export async function getEffectiveWorkspaceAccess(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">,
  now: number = Date.now()
): Promise<{
  access: WorkspaceAccess;
  subscription: Doc<"workspaceSubscriptions"> | null;
  suspended: boolean;
}> {
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const workspace = await ctx.db.get(workspaceId);
  if (workspace?.suspendedAt !== undefined) {
    return { access: "read_only", subscription, suspended: true };
  }
  if (!isBillingEnforced()) {
    return { access: "full", subscription, suspended: false };
  }
  return { access: getWorkspaceAccess(subscription, now), subscription, suspended: false };
}

function readOnlyMessage(status: SubscriptionStatus): string {
  switch (status) {
    case "past_due":
      return "This workspace is read-only because the last payment failed. Update your payment method in Settings > Billing to continue.";
    case "canceled":
      return "This workspace is read-only because its subscription has ended. Subscribe in Settings > Billing to continue.";
    default:
      return "This workspace is read-only because its trial has ended. Subscribe in Settings > Billing to continue.";
  }
}

/** Refuse a member's write when the workspace is read-only. */
export async function assertWorkspaceWritable(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">
): Promise<void> {
  const { access, subscription, suspended } = await getEffectiveWorkspaceAccess(ctx, workspaceId);
  if (suspended) {
    throw createError("WORKSPACE_READ_ONLY", WORKSPACE_SUSPENDED_MESSAGE);
  }
  if (access === "read_only" && subscription) {
    throw createError("WORKSPACE_READ_ONLY", readOnlyMessage(subscription.status));
  }
}

/** The widget is hidden on the customer's site while the workspace is read-only. */
export async function isWidgetAvailable(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">
): Promise<boolean> {
  const { access } = await getEffectiveWorkspaceAccess(ctx, workspaceId);
  return access === "full";
}

/** Map a Stripe subscription status to the workspace status. `null` keeps the current one. */
export function mapStripeSubscriptionStatus(stripeStatus: string): SubscriptionStatus | null {
  switch (stripeStatus) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
    case "paused":
      return "past_due";
    case "canceled":
      return "canceled";
    default:
      // incomplete: first payment still pending. incomplete_expired: it never succeeded,
      // the workspace keeps the state it had before the checkout.
      return null;
  }
}

/**
 * Fields to write when a workspace moves to `status`. `readOnlySince` is when the workspace
 * loses (or lost) access: the end of the trial, the end of the subscription, or 7 days after
 * the first failed payment while Stripe retries. It is cleared when the workspace pays again.
 * The lifecycle job sends the reminders and flags the deletion counting from that date.
 *
 * `retriesExhausted`: Stripe stopped retrying (`unpaid`, `paused`), no grace period is left.
 * A voluntary cancellation stays `active` on Stripe's side until the end of the paid period,
 * then arrives as `canceled`: the workspace becomes read-only at that moment.
 */
export function statusTransitionPatch(
  current: Pick<Doc<"workspaceSubscriptions">, "readOnlySince" | "trialEndsAt">,
  status: SubscriptionStatus,
  now: number,
  options: { readOnlyFrom?: number; retriesExhausted?: boolean } = {}
): SubscriptionPatch {
  if (status === "active" || (status === "trialing" && now < current.trialEndsAt)) {
    return { status, readOnlySince: undefined, readOnlyStage: undefined, updatedAt: now };
  }
  const readOnlyFrom =
    status === "past_due"
      ? options.retriesExhausted
        ? now
        : now + PAYMENT_GRACE_MS
      : (options.readOnlyFrom ?? now);
  if (current.readOnlySince !== undefined) {
    // Already counting down: keep the earliest date, so a later event never delays it
    return {
      status,
      readOnlySince: Math.min(current.readOnlySince, readOnlyFrom),
      updatedAt: now,
    };
  }
  return { status, readOnlySince: readOnlyFrom, readOnlyStage: "entered", updatedAt: now };
}
