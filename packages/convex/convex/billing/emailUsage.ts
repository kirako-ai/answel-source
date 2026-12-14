// Campaign and series e-mails counted per subscription period, with prepaid packs beyond the
// included ones (#184, decided 2026-12-11). Same model as AI replies (billing/aiUsage.ts).

import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  EMAIL_LOW_CREDIT_THRESHOLD,
  EMAIL_PERIOD_CAP,
  includedEmailsPerPeriod,
  isTrialWithoutCard,
} from "../lib/emailDelivery";
import { getWorkspaceSubscription, isBillingEnforced } from "./access";
import { currentWindow, usageAnchor, type UsageWindow } from "./aiUsage";

export type EmailUsage = UsageWindow & {
  // E-mails counted this period (sent, or queued and not yet released)
  used: number;
  included: number;
  // E-mails left in unexpired prepaid packs, and when the first of them expires
  packCredits: number;
  packCreditsExpireAt: number | null;
  // Included e-mails left this period plus pack credits
  credits: number;
  // Ceiling of the period, packs included
  cap: number;
  // E-mails that can still go out this period: the credits, within the ceiling
  remaining: number;
  // Packs can extend the included e-mails: billing on, and not a trial without a card
  packsAllowed: boolean;
  trialWithoutCard: boolean;
};

type ReaderCtx = { db: DatabaseReader };

async function latestPeriod(ctx: ReaderCtx, workspaceId: Id<"workspaces">) {
  return await ctx.db
    .query("emailUsagePeriods")
    .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
}

/** Unexpired packs, the soonest to expire first. */
async function unexpiredPacks(ctx: ReaderCtx, workspaceId: Id<"workspaces">, now: number) {
  return await ctx.db
    .query("emailCreditPacks")
    .withIndex("by_workspace_and_expires_at", (q) =>
      q.eq("workspaceId", workspaceId).gt("expiresAt", now)
    )
    .take(100);
}

export async function getEmailUsage(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">,
  now: number = Date.now()
): Promise<EmailUsage> {
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const last = await latestPeriod(ctx, workspaceId);
  const window = currentWindow(last, usageAnchor(subscription), now);
  const used = last && last.periodStart === window.periodStart ? last.count : 0;
  const included = includedEmailsPerPeriod(subscription);
  const trialWithoutCard = isTrialWithoutCard(subscription);
  const packsAllowed = isBillingEnforced() && !trialWithoutCard;
  const packs = packsAllowed
    ? (await unexpiredPacks(ctx, workspaceId, now)).filter((pack) => pack.remaining > 0)
    : [];
  const packCredits = packs.reduce((total, pack) => total + pack.remaining, 0);
  const credits = Math.max(0, included - used) + packCredits;
  return {
    ...window,
    used,
    included,
    packCredits,
    packCreditsExpireAt: packs[0]?.expiresAt ?? null,
    credits,
    cap: EMAIL_PERIOD_CAP,
    remaining: Math.min(credits, Math.max(0, EMAIL_PERIOD_CAP - used)),
    packsAllowed,
    trialWithoutCard,
  };
}

/**
 * Add `count` e-mails to the period, or release them with a negative count (not sent after
 * all). Beyond the included e-mails, credits are taken from the pack that expires first, and
 * given back, on release, to the pack that expires last among those already used. The admins
 * get an e-mail when the credits fall to the threshold, then to zero, once per period.
 */
export async function recordEmailUsage(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  count: number,
  now: number = Date.now()
): Promise<void> {
  if (count === 0) {
    return;
  }
  const before = await getEmailUsage(ctx, workspaceId, now);
  const last = await latestPeriod(ctx, workspaceId);
  const used = Math.max(0, before.used + count);
  let period = last && last.periodStart === before.periodStart ? last : null;
  if (period) {
    await ctx.db.patch(period._id, { count: used, updatedAt: now });
  } else if (count > 0) {
    const id = await ctx.db.insert("emailUsagePeriods", {
      workspaceId,
      periodStart: before.periodStart,
      periodEnd: before.periodEnd,
      count: used,
      updatedAt: now,
    });
    period = await ctx.db.get(id);
  }

  if (before.packsAllowed) {
    const overageBefore = Math.max(0, before.used - before.included);
    const overageAfter = Math.max(0, used - before.included);
    if (overageAfter > overageBefore) {
      await debitPacks(ctx, workspaceId, overageAfter - overageBefore, now);
    } else if (overageAfter < overageBefore) {
      await creditPacks(ctx, workspaceId, overageBefore - overageAfter, now);
    }
  }

  if (count < 0 || !period || !before.packsAllowed) {
    return;
  }
  const creditsAfter = Math.max(0, before.credits - count);
  let kind: "low" | "exhausted" | null = null;
  if (creditsAfter === 0 && before.credits > 0 && !period.exhaustedAlertSent) {
    kind = "exhausted";
    await ctx.db.patch(period._id, { exhaustedAlertSent: true, lowCreditAlertSent: true });
  } else if (
    creditsAfter > 0 &&
    creditsAfter <= EMAIL_LOW_CREDIT_THRESHOLD &&
    before.credits > EMAIL_LOW_CREDIT_THRESHOLD &&
    !period.lowCreditAlertSent
  ) {
    kind = "low";
    await ctx.db.patch(period._id, { lowCreditAlertSent: true });
  }
  if (kind) {
    await ctx.scheduler.runAfter(0, internal.billing.reminders.sendEmailUsageAlert, {
      workspaceId,
      kind,
    });
  }
}

async function debitPacks(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  amount: number,
  now: number
): Promise<void> {
  let left = amount;
  for (const pack of await unexpiredPacks(ctx, workspaceId, now)) {
    if (left <= 0) {
      break;
    }
    const taken = Math.min(pack.remaining, left);
    if (taken > 0) {
      await ctx.db.patch(pack._id, { remaining: pack.remaining - taken });
      left -= taken;
    }
  }
}

async function creditPacks(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  amount: number,
  now: number
): Promise<void> {
  let left = amount;
  const packs = await unexpiredPacks(ctx, workspaceId, now);
  for (const pack of packs.reverse()) {
    if (left <= 0) {
      break;
    }
    const given = Math.min(pack.emails - pack.remaining, left);
    if (given > 0) {
      await ctx.db.patch(pack._id, { remaining: pack.remaining + given });
      left -= given;
    }
  }
}

/** A pack was bought: the alerts of the running period can be sent again. */
export async function resetEmailUsageAlerts(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">
): Promise<void> {
  const last = await latestPeriod(ctx, workspaceId);
  if (last && (last.lowCreditAlertSent || last.exhaustedAlertSent)) {
    await ctx.db.patch(last._id, { lowCreditAlertSent: false, exhaustedAlertSent: false });
  }
}
