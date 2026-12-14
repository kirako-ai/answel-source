// Founder pricing (#63, updated 2026-12-14): 19 per month or 190 per year for as long as the
// subscription stays active, instead of 29 and 290, for any workspace that subscribes on or before
// December 31, 2026 (23:59 UTC). A Checkout session opened before the deadline holds the offer
// until the session expires.

import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, query, type MutationCtx } from "../_generated/server";
import { READ_ONLY_RETENTION_MS, startWorkspaceTrial } from "./access";
import {
  FOUNDER_OFFER_ENDS_AT,
  isFounderOfferConfigured,
  isWithinFounderOfferWindow,
} from "./config";

// Lifetime of a Checkout session started near the deadline (Stripe accepts 30 minutes to 24 hours)
export const FOUNDER_CHECKOUT_TTL_MS = 60 * 60 * 1000;
// Hold the reservation slightly longer than Checkout so a payment in its last seconds still honors it
const FOUNDER_RESERVATION_MS = FOUNDER_CHECKOUT_TTL_MS + 5 * 60 * 1000;

/** Track total founder subscriptions claimed (telemetry only; no slot cap since 2026-12-14). */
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
  return isWithinFounderOfferWindow(now);
}

/**
 * Choose the base price of a new Checkout session: the founder price when the workspace keeps
 * it, or while the founder offer window is open (through Dec 31, 2026 UTC).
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
      return { founder: keepsFounderPrice(row, now) };
    }
    const holdsReservation =
      row.founderReservedUntil !== undefined && row.founderReservedUntil > now;
    if (!holdsReservation && !isWithinFounderOfferWindow(now)) {
      return { founder: false };
    }
    await ctx.db.patch(row._id, {
      founderReservedUntil: now + FOUNDER_RESERVATION_MS,
      updatedAt: now,
    });
    return { founder: true };
  },
});

export type FounderOffer = { available: boolean; endsAt: number };

/**
 * Founder offer status, public so answel.com can confirm availability through the Convex HTTP API
 * (`POST /api/query`, path `billing/founder:getFounderOffer`).
 */
export const getFounderOffer = query({
  args: {},
  handler: async (): Promise<FounderOffer> => {
    if (!isFounderOfferConfigured()) {
      return { available: false, endsAt: FOUNDER_OFFER_ENDS_AT };
    }
    return {
      available: isWithinFounderOfferWindow(Date.now()),
      endsAt: FOUNDER_OFFER_ENDS_AT,
    };
  },
});
