import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { getWorkspaceSubscription, isBillingEnforced } from "./access";

// AI replies included each month in the plan (decided 2026-12-06), counted per subscription
// period with 500 a month even on a yearly plan (decided 2026-12-08). Beyond them, replies come
// from prepaid packs (#49, decided 2026-12-09).
export const AI_RESPONSES_INCLUDED_PER_PERIOD = 500;

// Replies left when the workspace admins get a warning by e-mail (#49)
export const AI_LOW_CREDIT_THRESHOLD = 100;

export type UsageWindow = { periodStart: number; periodEnd: number };

/** `anchor` moved by whole months, the day clamped to the length of the target month. */
export function addMonths(anchor: number, months: number): number {
  const date = new Date(anchor);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(
    year,
    month,
    Math.min(date.getUTCDate(), lastDay),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  );
}

/** The one-month window, repeating from `anchor` in both directions, that contains `now`. */
export function monthlyWindow(anchor: number, now: number): UsageWindow {
  const a = new Date(anchor);
  const n = new Date(now);
  let months = (n.getUTCFullYear() - a.getUTCFullYear()) * 12 + (n.getUTCMonth() - a.getUTCMonth());
  if (addMonths(anchor, months) > now) {
    months -= 1;
  }
  return { periodStart: addMonths(anchor, months), periodEnd: addMonths(anchor, months + 1) };
}

/**
 * Anchor of the usage periods: the end of the Stripe billing period for a subscribed workspace
 * (its renewal day), the start of the trial otherwise, the first of the month without billing.
 */
export function usageAnchor(
  subscription: Pick<Doc<"workspaceSubscriptions">, "currentPeriodEnd" | "trialStartedAt"> | null
): number {
  if (subscription?.currentPeriodEnd !== undefined) {
    return subscription.currentPeriodEnd;
  }
  if (subscription) {
    return subscription.trialStartedAt;
  }
  return Date.UTC(2026, 0, 1);
}

export type AIUsage = UsageWindow & {
  responses: number;
  included: number;
  // Replies of the period beyond the included quota, taken from prepaid packs
  overage: number;
  // Replies left in unexpired prepaid packs (#49), and when the first of them expires
  packCredits: number;
  packCreditsExpireAt: number | null;
  // Included replies left this period plus pack credits. Null without billing: no limit.
  available: number | null;
  // The AI hands every new conversation to a human until the next period or a new pack
  quotaReached: boolean;
};

type ReaderCtx = { db: DatabaseReader };
type WriterCtx = { db: DatabaseWriter };

async function latestPeriod(ctx: ReaderCtx, workspaceId: Id<"workspaces">) {
  return await ctx.db
    .query("aiUsagePeriods")
    .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
}

/**
 * Window counting at `now`. The running period is kept until its end, even if the anchor
 * moved (a trial that subscribes): the count does not restart mid-period. The next period
 * starts no earlier than the end of the last one.
 */
export function currentWindow(
  last: UsageWindow | null,
  anchor: number,
  now: number
): UsageWindow {
  if (last && last.periodStart <= now && now < last.periodEnd) {
    return { periodStart: last.periodStart, periodEnd: last.periodEnd };
  }
  const window = monthlyWindow(anchor, now);
  if (last && window.periodStart < last.periodEnd) {
    return { periodStart: last.periodEnd, periodEnd: window.periodEnd };
  }
  return window;
}

/** Unexpired packs with replies left, the soonest to expire first. */
async function usablePacks(ctx: ReaderCtx, workspaceId: Id<"workspaces">, now: number) {
  const packs = await ctx.db
    .query("aiReplyPacks")
    .withIndex("by_workspace_and_expires_at", (q) =>
      q.eq("workspaceId", workspaceId).gt("expiresAt", now)
    )
    .take(100);
  return packs.filter((pack) => pack.remaining > 0);
}

export async function getAIUsage(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">,
  now: number = Date.now()
): Promise<AIUsage> {
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const last = await latestPeriod(ctx, workspaceId);
  const window = currentWindow(last, usageAnchor(subscription), now);
  const responses = last && last.periodStart === window.periodStart ? last.responses : 0;
  const packs = await usablePacks(ctx, workspaceId, now);
  const packCredits = packs.reduce((total, pack) => total + pack.remaining, 0);
  const available = isBillingEnforced()
    ? Math.max(0, AI_RESPONSES_INCLUDED_PER_PERIOD - responses) + packCredits
    : null;
  return {
    ...window,
    responses,
    included: AI_RESPONSES_INCLUDED_PER_PERIOD,
    overage: Math.max(0, responses - AI_RESPONSES_INCLUDED_PER_PERIOD),
    packCredits,
    packCreditsExpireAt: packs[0]?.expiresAt ?? null,
    available,
    quotaReached: available === 0,
  };
}

/**
 * Count one AI reply sent to a visitor. Beyond the included quota, the reply takes one credit
 * from the pack that expires first. Returns the count of the period after it.
 */
export async function recordAIResponse(
  ctx: WriterCtx,
  workspaceId: Id<"workspaces">,
  now: number = Date.now()
): Promise<number> {
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const last = await latestPeriod(ctx, workspaceId);
  const window = currentWindow(last, usageAnchor(subscription), now);
  let responses = 1;
  if (last && last.periodStart === window.periodStart) {
    responses = last.responses + 1;
    await ctx.db.patch(last._id, { responses, updatedAt: now });
  } else {
    await ctx.db.insert("aiUsagePeriods", { workspaceId, ...window, responses, updatedAt: now });
  }
  if (responses > AI_RESPONSES_INCLUDED_PER_PERIOD && isBillingEnforced()) {
    const [pack] = await usablePacks(ctx, workspaceId, now);
    if (pack) {
      await ctx.db.patch(pack._id, { remaining: pack.remaining - 1 });
    }
  }
  return responses;
}

/**
 * Count one automatic translation (#69) and its tokens. Outside the quota: it never takes
 * a reply or a pack credit, it only lets us follow the cost.
 */
export async function recordTranslationUsage(
  ctx: WriterCtx,
  workspaceId: Id<"workspaces">,
  tokens: { inputTokens: number; outputTokens: number },
  now: number = Date.now()
): Promise<void> {
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  const last = await latestPeriod(ctx, workspaceId);
  const window = currentWindow(last, usageAnchor(subscription), now);
  if (last && last.periodStart === window.periodStart) {
    await ctx.db.patch(last._id, {
      translations: (last.translations ?? 0) + 1,
      translationInputTokens: (last.translationInputTokens ?? 0) + tokens.inputTokens,
      translationOutputTokens: (last.translationOutputTokens ?? 0) + tokens.outputTokens,
      updatedAt: now,
    });
    return;
  }
  await ctx.db.insert("aiUsagePeriods", {
    workspaceId,
    ...window,
    responses: 0,
    translations: 1,
    translationInputTokens: tokens.inputTokens,
    translationOutputTokens: tokens.outputTokens,
    updatedAt: now,
  });
}
