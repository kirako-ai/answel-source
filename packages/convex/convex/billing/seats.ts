// Paid seats (#48): 3 seats are included, each member beyond them is billed as a quantity of
// the seat price on the workspace's Stripe subscription. The Stripe side lives in
// `billing/stripe.ts` (`syncSeats`).

import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type DatabaseReader, type MutationCtx } from "../_generated/server";
import { getWorkspaceSubscription, isBillingEnforced } from "./access";
import { extraSeats } from "./config";

// A sync holding the lock longer than this is considered dead (action crashed or timed out)
const SEAT_SYNC_LEASE_MS = 2 * 60 * 1000;
// Upper bound on the members read to count seats
const MEMBER_COUNT_LIMIT = 1000;

export async function countWorkspaceMembers(
  ctx: { db: DatabaseReader },
  workspaceId: Id<"workspaces">
): Promise<number> {
  const members = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(MEMBER_COUNT_LIMIT);
  return members.length;
}

export async function countPendingInvitations(
  ctx: { db: DatabaseReader },
  workspaceId: Id<"workspaces">
): Promise<number> {
  const invitations = await ctx.db
    .query("workspaceInvitations")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(MEMBER_COUNT_LIMIT);
  return invitations.filter((invitation) => invitation.status === "pending").length;
}

/**
 * Call after a member joins or leaves a workspace: brings the paid seats of its Stripe
 * subscription in line with the member count. Without a subscription, nothing to do: Checkout
 * counts the seats when the workspace subscribes.
 */
export async function scheduleSeatSync(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">
): Promise<void> {
  if (!isBillingEnforced()) {
    return;
  }
  const subscription = await getWorkspaceSubscription(ctx, workspaceId);
  if (!subscription?.stripeSubscriptionId) {
    return;
  }
  await ctx.scheduler.runAfter(0, internal.billing.stripe.syncSeats, { workspaceId });
}

export type SeatSyncStart = { stripeSubscriptionId: string; extraSeats: number } | null;

/**
 * Take the seat sync lock of a workspace and return the seats to bill. `null` when there is
 * nothing to sync (no live subscription) or when another sync holds the lock: that sync is then
 * told to run again, so the latest member count always reaches Stripe.
 */
export const beginSeatSync = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<SeatSyncStart> => {
    const row = await getWorkspaceSubscription(ctx, args.workspaceId);
    if (!row?.stripeSubscriptionId || (row.status !== "active" && row.status !== "past_due")) {
      return null;
    }
    const now = Date.now();
    if (row.seatSyncLeaseUntil !== undefined && row.seatSyncLeaseUntil > now) {
      await ctx.db.patch(row._id, { seatSyncDirty: true });
      return null;
    }
    await ctx.db.patch(row._id, { seatSyncLeaseUntil: now + SEAT_SYNC_LEASE_MS, seatSyncDirty: false });
    return {
      stripeSubscriptionId: row.stripeSubscriptionId,
      extraSeats: extraSeats(await countWorkspaceMembers(ctx, args.workspaceId)),
    };
  },
});

/** Release the seat sync lock. `runAgain`: members changed during the sync. */
export const endSeatSync = internalMutation({
  args: { workspaceId: v.id("workspaces"), seatQuantity: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ runAgain: boolean }> => {
    const row = await getWorkspaceSubscription(ctx, args.workspaceId);
    if (!row) {
      return { runAgain: false };
    }
    await ctx.db.patch(row._id, {
      seatSyncLeaseUntil: undefined,
      seatSyncDirty: undefined,
      ...(args.seatQuantity !== undefined ? { seatQuantity: args.seatQuantity } : {}),
    });
    return { runAgain: row.seatSyncDirty === true };
  },
});
