// Founder pricing (#63): 19 per month or 190 per year for life, instead of 29 and 290, for the
// first 100 paying workspaces. A slot is held while the customer is on the Checkout page, and
// taken for good when Stripe reports the subscription (paid, or running out the trial).

import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, query, type DatabaseReader, type MutationCtx } from "../_generated/server";
import { READ_ONLY_RETENTION_MS, startWorkspaceTrial } from "./access";
import { FOUNDER_SLOTS, isFounderOfferConfigured } from "./config";

// Lifetime of a Checkout session that holds a founder slot (Stripe accepts 30 minutes to 24 hours)
export const FOUNDER_CHECKOUT_TTL_MS = 60 * 60 * 1000;
// The slot is held a little longer than the Checkout session, so a payment made in its last
// seconds still finds it
const FOUNDER_RESERVATION_MS = FOUNDER_CHECKOUT_TTL_MS + 5 * 60 * 1000;

async function founderSlotsInUse(
  ctx: { db: DatabaseReader },
  now: number
): Promise<{ claimed: number; reserved: number }> {
  const counter = await ctx.db
    .query("billingCounters")
    .withIndex("by_key", (q) => q.eq("key", "founder_slots"))
    .unique();
  const reservations = await ctx.db
    .query("workspaceSubscriptions")
    .withIndex("by_founder_reserved_until", (q) => q.gt("founderReservedUntil", now))
    .take(FOUNDER_SLOTS + 1);
  return { claimed: counter?.value ?? 0, reserved: reservations.length };
}

/** Founder slots left, counting the ones held by open Checkout sessions. */
export async function founderSlotsRemaining(
  ctx: { db: DatabaseReader },
  now: number
): Promise<number> {
  const { claimed, reserved } = await founderSlotsInUse(ctx, now);
  return Math.max(0, FOUNDER_SLOTS - claimed - reserved);
}

/** Take a founder slot for good. Called once per workspace, when Stripe reports its subscription. */
export async function claimFounderSlot(ctx: MutationCtx, now: number): Promise<void> {
  const counter = await ctx.db
    .query("billingCounters")
    .withIndex("by_key", (q) => q.eq("key", "founder_slots"))
    .unique();
  if (counter) {
    await ctx.db.patch(counter._id, { value: counter.value + 1, updatedAt: now });
  } else {
    await ctx.db.insert("billingCounters", { key: "founder_slots", value: 1, updatedAt: now });
  }
}

/**
 * A founder workspace whose subscription Stripe ended after the last failed payment keeps its
 * price if it pays again within the 90 days (decided 2026-12-08). A cancellation asked by the
 * customer loses it (decided 2026-12-06).
 */
export function keepsFounderPrice(
  row: Pick<
    Doc<"workspaceSubscriptions">,
    "founderPricing" | "status" | "canceledForNonPayment" | "readOnlySince"
  >,
  now: number
): boolean {
  return (
    row.founderPricing === true &&
    row.status === "canceled" &&
    row.canceledForNonPayment === true &&
    row.readOnlySince !== undefined &&
    now - row.readOnlySince < READ_ONLY_RETENTION_MS
  );
}

/** Whether the next Checkout of a workspace would get the founder price. Read-only. */
export function founderPriceAtCheckout(
  row: Doc<"workspaceSubscriptions"> | null,
  remaining: number,
  now: number
): boolean {
  if (!isFounderOfferConfigured()) {
    return false;
  }
  if (row?.founderPricing) {
    return keepsFounderPrice(row, now);
  }
  if (row?.founderReservedUntil !== undefined && row.founderReservedUntil > now) {
    return true;
  }
  return remaining > 0;
}

/**
 * Choose the base price of a new Checkout session: the founder price when the workspace keeps
 * it, or when a slot is free (the slot is then held until the session expires).
 */
export const chooseCheckoutPrice = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ founder: boolean }> => {
    if (!isFounderOfferConfigured()) {
      return { founder: false };
    }
    const now = Date.now();
    const rowId = await startWorkspaceTrial(ctx, args.workspaceId, now);
    const row = await ctx.db.get(rowId);
    if (!row) {
      return { founder: false };
    }
    if (row.founderPricing) {
      // The slot was taken by an earlier subscription: never take a second one
      return { founder: keepsFounderPrice(row, now) };
    }
    const holdsSlot = row.founderReservedUntil !== undefined && row.founderReservedUntil > now;
    if (!holdsSlot && (await founderSlotsRemaining(ctx, now)) === 0) {
      return { founder: false };
    }
    await ctx.db.patch(row._id, { founderReservedUntil: now + FOUNDER_RESERVATION_MS, updatedAt: now });
    return { founder: true };
  },
});

export type FounderOffer = { available: boolean; total: number; remaining: number };

/**
 * Founder slots left, public so the answel.com site can show the counter. Readable without
 * signing in, through the Convex HTTP API (`POST /api/query`, path `billing/founder:getFounderOffer`).
 */
export const getFounderOffer = query({
  args: {},
  handler: async (ctx): Promise<FounderOffer> => {
    if (!isFounderOfferConfigured()) {
      return { available: false, total: FOUNDER_SLOTS, remaining: 0 };
    }
    const remaining = await founderSlotsRemaining(ctx, Date.now());
    return { available: remaining > 0, total: FOUNDER_SLOTS, remaining };
  },
});
