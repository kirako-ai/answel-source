import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { authQuery } from "../lib/authWrappers";
import { getWorkspaceMembership, hasPermission } from "../permissions";
import { createError } from "../utils/errors";
import { getEffectiveWorkspaceAccess, getWorkspaceSubscription } from "./access";
import { addMonths } from "./aiUsage";
import {
  AI_REPLY_PACKS,
  AI_REPLY_PACK_VALIDITY_MONTHS,
  BILLING_MANAGE_PERMISSION,
  EURO_BILLING_COUNTRIES,
  areAIReplyPacksConfigured,
  findAIReplyPack,
  getStripeSecretKey,
  getWebAppBaseUrl,
  type BillingCurrency,
} from "./config";

export type AIReplyPackOffer = {
  // Packs can be bought on this deployment, by this member, for this workspace
  canBuy: boolean;
  // Currency the workspace is already billed in. Null: the billing country is asked.
  currency: BillingCurrency | null;
  packs: { key: string; responses: number; amount: number }[];
  validityMonths: number;
  euroBillingCountries: readonly string[];
};

/** The packs of AI replies on sale, for the AI settings (#49). */
export const getPackOffer = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<AIReplyPackOffer> => {
    if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    const canManage = await hasPermission(ctx, ctx.user._id, args.workspaceId, BILLING_MANAGE_PERMISSION);
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    const currency = subscription?.currency;
    return {
      canBuy:
        canManage &&
        access === "full" &&
        Boolean(getStripeSecretKey() && getWebAppBaseUrl()) &&
        areAIReplyPacksConfigured(),
      currency: currency === "eur" || currency === "usd" ? currency : null,
      packs: AI_REPLY_PACKS.map(({ key, responses, amount }) => ({ key, responses, amount })),
      validityMonths: AI_REPLY_PACK_VALIDITY_MONTHS,
      euroBillingCountries: EURO_BILLING_COUNTRIES,
    };
  },
});

export type AIPackCheckoutContext = {
  readOnly: boolean;
  currency: BillingCurrency | null;
};

export const getPackCheckoutContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<AIPackCheckoutContext> => {
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    const currency = (await getWorkspaceSubscription(ctx, args.workspaceId))?.currency;
    return {
      readOnly: access !== "full",
      currency: currency === "eur" || currency === "usd" ? currency : null,
    };
  },
});

/**
 * Credit a paid pack to the workspace, once per Checkout session (Stripe may deliver the
 * webhook more than once). Valid 12 months from the payment.
 */
export const grantPack = internalMutation({
  args: {
    workspaceId: v.string(),
    packKey: v.string(),
    stripeCheckoutSessionId: v.string(),
  },
  handler: async (ctx, args): Promise<{ applied: boolean; reason?: string }> => {
    const workspaceId = ctx.db.normalizeId("workspaces", args.workspaceId);
    const pack = findAIReplyPack(args.packKey);
    if (!workspaceId || !(await ctx.db.get(workspaceId))) {
      return { applied: false, reason: "unknown_workspace" };
    }
    if (!pack) {
      return { applied: false, reason: "unknown_pack" };
    }
    const existing = await ctx.db
      .query("aiReplyPacks")
      .withIndex("by_stripe_checkout_session_id", (q) =>
        q.eq("stripeCheckoutSessionId", args.stripeCheckoutSessionId)
      )
      .unique();
    if (existing) {
      return { applied: false, reason: "already_granted" };
    }
    const now = Date.now();
    await ctx.db.insert("aiReplyPacks", {
      workspaceId: workspaceId as Id<"workspaces">,
      packKey: pack.key,
      responses: pack.responses,
      remaining: pack.responses,
      purchasedAt: now,
      expiresAt: addMonths(now, AI_REPLY_PACK_VALIDITY_MONTHS),
      stripeCheckoutSessionId: args.stripeCheckoutSessionId,
    });
    return { applied: true };
  },
});
