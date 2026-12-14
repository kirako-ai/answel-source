import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { authQuery } from "../lib/authWrappers";
import { getWorkspaceMembership, hasPermission } from "../permissions";
import { createError } from "../utils/errors";
import { getEffectiveWorkspaceAccess, getWorkspaceSubscription } from "./access";
import { addMonths } from "./aiUsage";
import { getEmailUsage, resetEmailUsageAlerts } from "./emailUsage";
import {
  BILLING_MANAGE_PERMISSION,
  EMAIL_PACKS,
  EMAIL_PACK_VALIDITY_MONTHS,
  EURO_BILLING_COUNTRIES,
  areEmailPacksConfigured,
  findEmailPack,
  getStripeSecretKey,
  getWebAppBaseUrl,
  type BillingCurrency,
} from "./config";

export type EmailPackOffer = {
  // Packs can be bought on this deployment, by this member, for this workspace
  canBuy: boolean;
  // Currency the workspace is already billed in. Null: the billing country is asked.
  currency: BillingCurrency | null;
  packs: { key: string; emails: number; amount: number }[];
  validityMonths: number;
  euroBillingCountries: readonly string[];
};

/** The packs of campaign and series e-mails on sale, for the e-mail settings (#184). */
export const getPackOffer = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<EmailPackOffer> => {
    if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    const canManage = await hasPermission(ctx, ctx.user._id, args.workspaceId, BILLING_MANAGE_PERMISSION);
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    const { packsAllowed } = await getEmailUsage(ctx, args.workspaceId);
    const currency = subscription?.currency;
    return {
      canBuy:
        canManage &&
        access === "full" &&
        packsAllowed &&
        Boolean(getStripeSecretKey() && getWebAppBaseUrl()) &&
        areEmailPacksConfigured(),
      currency: currency === "eur" || currency === "usd" ? currency : null,
      packs: EMAIL_PACKS.map(({ key, emails, amount }) => ({ key, emails, amount })),
      validityMonths: EMAIL_PACK_VALIDITY_MONTHS,
      euroBillingCountries: EURO_BILLING_COUNTRIES,
    };
  },
});

export type EmailPackCheckoutContext = {
  readOnly: boolean;
  // A trial without a card buys no pack (decided 2026-12-11)
  packsAllowed: boolean;
  currency: BillingCurrency | null;
};

export const getPackCheckoutContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<EmailPackCheckoutContext> => {
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    const currency = (await getWorkspaceSubscription(ctx, args.workspaceId))?.currency;
    const { packsAllowed } = await getEmailUsage(ctx, args.workspaceId);
    return {
      readOnly: access !== "full",
      packsAllowed,
      currency: currency === "eur" || currency === "usd" ? currency : null,
    };
  },
});

/**
 * Credit a paid e-mail pack to the workspace, once per Checkout session (Stripe may deliver
 * the webhook more than once). Valid 12 months from the payment.
 */
export const grantPack = internalMutation({
  args: {
    workspaceId: v.string(),
    packKey: v.string(),
    stripeCheckoutSessionId: v.string(),
  },
  handler: async (ctx, args): Promise<{ applied: boolean; reason?: string }> => {
    const workspaceId = ctx.db.normalizeId("workspaces", args.workspaceId);
    const pack = findEmailPack(args.packKey);
    if (!workspaceId || !(await ctx.db.get(workspaceId))) {
      return { applied: false, reason: "unknown_workspace" };
    }
    if (!pack) {
      return { applied: false, reason: "unknown_pack" };
    }
    const existing = await ctx.db
      .query("emailCreditPacks")
      .withIndex("by_stripe_checkout_session_id", (q) =>
        q.eq("stripeCheckoutSessionId", args.stripeCheckoutSessionId)
      )
      .unique();
    if (existing) {
      return { applied: false, reason: "already_granted" };
    }
    const now = Date.now();
    await ctx.db.insert("emailCreditPacks", {
      workspaceId: workspaceId as Id<"workspaces">,
      packKey: pack.key,
      emails: pack.emails,
      remaining: pack.emails,
      purchasedAt: now,
      expiresAt: addMonths(now, EMAIL_PACK_VALIDITY_MONTHS),
      stripeCheckoutSessionId: args.stripeCheckoutSessionId,
    });
    await resetEmailUsageAlerts(ctx, workspaceId as Id<"workspaces">);
    return { applied: true };
  },
});
