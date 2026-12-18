// Platform admin area (#416): the view of every workspace reserved to Kirako, and the few
// actions it allows. Every function goes through `platformAdminQuery` or
// `platformAdminMutation` (lib/platformAdmin.ts), which check the caller on the server.
//
// Metadata only (DPA): no conversation, message, ticket, article or contact content is read or
// returned here. Counts, dates, statuses and the account addresses of members.

import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import {
  DAY_MS,
  getEffectiveWorkspaceAccess,
  getWorkspaceSubscription,
  statusTransitionPatch,
} from "./billing/access";
import {
  AI_RESPONSES_INCLUDED_PER_PERIOD,
  addMonths,
  getAIUsage,
  type AIUsage,
} from "./billing/aiUsage";
import {
  AI_REPLY_PACK_VALIDITY_MONTHS,
  EMAIL_PACK_VALIDITY_MONTHS,
  getFounderPriceIds,
  getStripeSecretKey,
} from "./billing/config";
import { getEmailUsage, resetEmailUsageAlerts, type EmailUsage } from "./billing/emailUsage";
import { countPendingInvitations } from "./billing/seats";
import { TRIAL_EMAILS_INCLUDED } from "./lib/emailDelivery";
import {
  getPlatformAdmin,
  logPlatformAction,
  normalizePlatformReason,
  platformAdminMutation,
  platformAdminQuery,
} from "./lib/platformAdmin";
import { createError, throwNotFound } from "./utils/errors";
import { scheduleWorkspaceMemberContactSync } from "./kirakoContactSync";

// Bounds of the actions (#416)
export const MAX_TRIAL_EXTENSION_DAYS = 30;
// A trial never ends more than this far ahead, however many extensions
export const MAX_TRIAL_HORIZON_DAYS = 60;
export const MAX_AI_CREDIT_GRANT = 5_000;
export const MAX_EMAIL_CREDIT_GRANT = 50_000;
// `packKey` of the credits given by a platform admin, next to the paid packs
export const PLATFORM_GRANT_PACK_KEY = "platform_grant";

const MEMBER_READ_LIMIT = 200;
const ALERT_PERIOD_READ_LIMIT = 2_000;
const ALERT_CAMPAIGN_READ_LIMIT = 1_000;
const DELIVERABILITY_WINDOW_MS = 30 * DAY_MS;
// Thresholds of the deliverability alert, from the SES review levels
const BOUNCE_RATE_ALERT = 0.05;
const COMPLAINT_RATE_ALERT = 0.001;
const DELIVERABILITY_MIN_SENT = 20;

type SubscriptionStatusOrNone = Doc<"workspaceSubscriptions">["status"] | "none";

export type PlatformWorkspaceRow = {
  _id: Id<"workspaces">;
  name: string;
  createdAt: number;
  ownerEmail: string | null;
  status: SubscriptionStatusOrNone;
  trialEndsAt: number | null;
  readOnly: boolean;
  suspended: boolean;
  founder: boolean;
  members: number;
  ai: { responses: number; included: number; packCredits: number; quotaReached: boolean };
  email: { used: number; included: number; remaining: number };
  lastActivityAt: number | null;
};

type StripeLinks = { customerUrl: string | null; subscriptionUrl: string | null };

export type PlatformWorkspaceDetail = PlatformWorkspaceRow & {
  suspendedAt: number | null;
  suspendedReason: string | null;
  subscription: {
    status: Doc<"workspaceSubscriptions">["status"];
    trialStartedAt: number;
    trialEndsAt: number;
    stripeSubscriptionStatus: string | null;
    billingInterval: "month" | "year" | null;
    currency: string | null;
    currentPeriodEnd: number | null;
    cancelAtPeriodEnd: boolean;
    readOnlySince: number | null;
    readOnlyStage: string | null;
    seatQuantity: number | null;
    canceledForNonPayment: boolean;
    paymentReversal: string | null;
    hasStripeSubscription: boolean;
  } | null;
  stripe: StripeLinks;
  memberList: Array<{
    email: string | null;
    role: Doc<"workspaceMembers">["role"];
    joinedAt: number;
    emailVerified: boolean;
  }>;
  pendingInvitations: number;
  aiUsage: AIUsage;
  emailUsage: EmailUsage;
  credits: Array<{
    kind: "ai" | "email";
    granted: boolean;
    amount: number;
    remaining: number;
    purchasedAt: number;
    expiresAt: number;
  }>;
  suppressions: { bounced: number; complained: number; unsubscribed: number; capped: boolean };
  campaigns: Array<{ sentAt: number; sent: number; bounced: number; complained: number }>;
  auditLog: PlatformAuditEntry[];
};

export type PlatformAuditEntry = {
  _id: Id<"platformAuditLogs">;
  actorEmail: string;
  action: Doc<"platformAuditLogs">["action"];
  workspaceId: Id<"workspaces">;
  workspaceName: string | null;
  reason: string;
  details: Record<string, string | number | boolean | null> | null;
  createdAt: number;
};

// ---------------------------------------------------------------------------------------------
// Reads

function isFounder(subscription: Doc<"workspaceSubscriptions"> | null): boolean {
  if (!subscription) {
    return false;
  }
  const founderPrice =
    subscription.stripePriceId !== undefined &&
    getFounderPriceIds().includes(subscription.stripePriceId);
  return founderPrice || subscription.founderPricing === true;
}

async function ownerEmail(
  ctx: QueryCtx,
  members: Array<Doc<"workspaceMembers">>
): Promise<string | null> {
  const rank = (role: Doc<"workspaceMembers">["role"]) =>
    role === "owner" ? 0 : role === "admin" ? 1 : 2;
  const [first] = [...members].sort(
    (a, b) => rank(a.role) - rank(b.role) || a.createdAt - b.createdAt
  );
  if (!first) {
    return null;
  }
  return (await ctx.db.get(first.userId))?.email ?? null;
}

/** Latest sign of life: a conversation message or a workspace audit event. Dates only. */
async function lastActivityAt(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<number | null> {
  const conversation = await ctx.db
    .query("conversations")
    .withIndex("by_last_message", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
  const audit = await ctx.db
    .query("auditLogs")
    .withIndex("by_workspace_timestamp", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
  const dates = [conversation?.lastMessageAt ?? conversation?.createdAt, audit?.timestamp].filter(
    (date): date is number => typeof date === "number"
  );
  return dates.length > 0 ? Math.max(...dates) : null;
}

async function buildRow(
  ctx: QueryCtx,
  workspace: Doc<"workspaces">,
  now: number
): Promise<{
  row: PlatformWorkspaceRow;
  subscription: Doc<"workspaceSubscriptions"> | null;
  members: Array<Doc<"workspaceMembers">>;
  aiUsage: AIUsage;
  emailUsage: EmailUsage;
}> {
  const members = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
    .take(MEMBER_READ_LIMIT);
  const { access, subscription, suspended } = await getEffectiveWorkspaceAccess(
    ctx,
    workspace._id,
    now
  );
  const aiUsage = await getAIUsage(ctx, workspace._id, now);
  const emailUsage = await getEmailUsage(ctx, workspace._id, now);
  return {
    row: {
      _id: workspace._id,
      name: workspace.name,
      createdAt: workspace.createdAt,
      ownerEmail: await ownerEmail(ctx, members),
      status: subscription?.status ?? "none",
      trialEndsAt: subscription?.trialEndsAt ?? null,
      readOnly: access === "read_only",
      suspended,
      founder: isFounder(subscription),
      members: members.length,
      ai: {
        responses: aiUsage.responses,
        included: aiUsage.included,
        packCredits: aiUsage.packCredits,
        quotaReached: aiUsage.quotaReached,
      },
      email: {
        used: emailUsage.used,
        included: emailUsage.included,
        remaining: emailUsage.remaining,
      },
      lastActivityAt: await lastActivityAt(ctx, workspace._id),
    },
    subscription,
    members,
    aiUsage,
    emailUsage,
  };
}

/** Stripe dashboard links, in test mode when the deployment uses a test key. */
export function stripeDashboardLinks(
  subscription: Pick<
    Doc<"workspaceSubscriptions">,
    "stripeCustomerId" | "stripeSubscriptionId"
  > | null,
  secretKey: string | undefined = getStripeSecretKey()
): StripeLinks {
  if (!secretKey || !subscription) {
    return { customerUrl: null, subscriptionUrl: null };
  }
  const base = /^(sk|rk)_test_/.test(secretKey)
    ? "https://dashboard.stripe.com/test"
    : "https://dashboard.stripe.com";
  const customer = subscription.stripeCustomerId;
  const sub = subscription.stripeSubscriptionId;
  return {
    customerUrl:
      customer && /^cus_[A-Za-z0-9]+$/.test(customer) ? `${base}/customers/${customer}` : null,
    subscriptionUrl: sub && /^sub_[A-Za-z0-9]+$/.test(sub) ? `${base}/subscriptions/${sub}` : null,
  };
}

function toAuditEntry(
  entry: Doc<"platformAuditLogs">,
  workspaceName: string | null
): PlatformAuditEntry {
  return {
    _id: entry._id,
    actorEmail: entry.actorEmail,
    action: entry.action,
    workspaceId: entry.workspaceId,
    workspaceName,
    reason: entry.reason,
    details: entry.details ?? null,
    createdAt: entry.createdAt,
  };
}

/** Whether the signed-in user is a platform admin. Used to show the menu entry only. */
export const amIPlatformAdmin = query({
  args: {},
  handler: async (ctx): Promise<boolean> => (await getPlatformAdmin(ctx)) !== null,
});

/** Every workspace, newest first, one page at a time. */
export const listWorkspaces = platformAdminQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const now = Date.now();
    const result = await ctx.db
      .query("workspaces")
      .withIndex("by_created_at")
      .order("desc")
      .paginate(args.paginationOpts);
    const page: PlatformWorkspaceRow[] = [];
    for (const workspace of result.page) {
      page.push((await buildRow(ctx, workspace, now)).row);
    }
    return { ...result, page };
  },
});

/** One workspace: billing, members, usage, credits, deliverability, platform actions. */
export const getWorkspace = platformAdminQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<PlatformWorkspaceDetail | null> => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      return null;
    }
    const now = Date.now();
    const { row, subscription, members, aiUsage, emailUsage } = await buildRow(ctx, workspace, now);

    const memberList: PlatformWorkspaceDetail["memberList"] = [];
    for (const member of members) {
      const user = await ctx.db.get(member.userId);
      memberList.push({
        email: user?.email ?? null,
        role: member.role,
        joinedAt: member.createdAt,
        emailVerified: user?.emailVerificationTime !== undefined,
      });
    }

    const aiPacks = await ctx.db
      .query("aiReplyPacks")
      .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspace._id))
      .order("desc")
      .take(50);
    const emailPacks = await ctx.db
      .query("emailCreditPacks")
      .withIndex("by_workspace_and_expires_at", (q) => q.eq("workspaceId", workspace._id))
      .order("desc")
      .take(50);
    const credits: PlatformWorkspaceDetail["credits"] = [
      ...aiPacks.map((pack) => ({
        kind: "ai" as const,
        granted: pack.packKey === PLATFORM_GRANT_PACK_KEY,
        amount: pack.responses,
        remaining: pack.remaining,
        purchasedAt: pack.purchasedAt,
        expiresAt: pack.expiresAt,
      })),
      ...emailPacks.map((pack) => ({
        kind: "email" as const,
        granted: pack.packKey === PLATFORM_GRANT_PACK_KEY,
        amount: pack.emails,
        remaining: pack.remaining,
        purchasedAt: pack.purchasedAt,
        expiresAt: pack.expiresAt,
      })),
    ].sort((a, b) => b.purchasedAt - a.purchasedAt);

    const suppressionRows = await ctx.db
      .query("emailSuppressions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
      .take(1_000);
    const suppressions = {
      bounced: suppressionRows.filter((row) => row.reason === "bounced").length,
      complained: suppressionRows.filter((row) => row.reason === "complained").length,
      unsubscribed: suppressionRows.filter((row) => row.reason === "unsubscribed").length,
      capped: suppressionRows.length === 1_000,
    };

    const campaignRows = await ctx.db
      .query("emailCampaigns")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
      .order("desc")
      .take(100);
    const campaigns = campaignRows
      .filter((campaign) => campaign.sentAt !== undefined && campaign.stats)
      .slice(0, 10)
      .map((campaign) => ({
        sentAt: campaign.sentAt!,
        sent: campaign.stats!.sent,
        bounced: campaign.stats!.bounced,
        complained: campaign.stats!.complained ?? 0,
      }));

    const auditRows = await ctx.db
      .query("platformAuditLogs")
      .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", workspace._id))
      .order("desc")
      .take(30);

    return {
      ...row,
      suspendedAt: workspace.suspendedAt ?? null,
      suspendedReason: workspace.suspendedReason ?? null,
      subscription: subscription
        ? {
            status: subscription.status,
            trialStartedAt: subscription.trialStartedAt,
            trialEndsAt: subscription.trialEndsAt,
            stripeSubscriptionStatus: subscription.stripeSubscriptionStatus ?? null,
            billingInterval: subscription.billingInterval ?? null,
            currency: subscription.currency ?? null,
            currentPeriodEnd: subscription.currentPeriodEnd ?? null,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd ?? false,
            readOnlySince: subscription.readOnlySince ?? null,
            readOnlyStage: subscription.readOnlyStage ?? null,
            seatQuantity: subscription.seatQuantity ?? null,
            canceledForNonPayment: subscription.canceledForNonPayment ?? false,
            paymentReversal: subscription.paymentReversal?.reason ?? null,
            hasStripeSubscription: subscription.stripeSubscriptionId !== undefined,
          }
        : null,
      stripe: stripeDashboardLinks(subscription),
      memberList,
      pendingInvitations: await countPendingInvitations(ctx, workspace._id),
      aiUsage,
      emailUsage,
      credits,
      suppressions,
      campaigns,
      auditLog: auditRows.map((entry) => toAuditEntry(entry, workspace.name)),
    };
  },
});

export type PlatformSignup = {
  userId: Id<"users">;
  email: string;
  name: string | null;
  createdAt: number;
  emailVerified: boolean;
  workspaceId: Id<"workspaces"> | null;
  workspaceName: string | null;
};

/** The latest accounts created. */
export const listRecentSignups = platformAdminQuery({
  args: {},
  handler: async (ctx): Promise<PlatformSignup[]> => {
    const users = await ctx.db.query("users").order("desc").take(40);
    const signups: PlatformSignup[] = [];
    for (const user of users) {
      if (!user.email || user.isAnonymous) {
        continue;
      }
      const workspace = user.workspaceId ? await ctx.db.get(user.workspaceId) : null;
      signups.push({
        userId: user._id,
        email: user.email,
        name: user.name ?? null,
        createdAt: user.createdAt ?? user._creationTime,
        emailVerified: user.emailVerificationTime !== undefined,
        workspaceId: workspace?._id ?? null,
        workspaceName: workspace?.name ?? null,
      });
    }
    return signups.slice(0, 25);
  },
});

export type PlatformAlerts = {
  quota: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    kind: "ai" | "email";
    periodEnd: number;
  }>;
  failedPayments: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    readOnlySince: number | null;
    subscriptionUrl: string | null;
  }>;
  deliverability: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    sent: number;
    bounceRate: number;
    complaintRate: number;
  }>;
};

async function workspaceName(ctx: QueryCtx, workspaceId: Id<"workspaces">): Promise<string | null> {
  return (await ctx.db.get(workspaceId))?.name ?? null;
}

/** What needs a look: quotas used up, failed payments, campaign bounces and complaints. */
export const getAlerts = platformAdminQuery({
  args: {},
  handler: async (ctx): Promise<PlatformAlerts> => {
    const now = Date.now();
    const alerts: PlatformAlerts = { quota: [], failedPayments: [], deliverability: [] };

    const aiPeriods = await ctx.db
      .query("aiUsagePeriods")
      .withIndex("by_period_end", (q) => q.gt("periodEnd", now))
      .take(ALERT_PERIOD_READ_LIMIT);
    const aiCandidates = new Set(
      aiPeriods
        // The quota cannot be reached below the included replies: no need to look further
        .filter(
          (period) =>
            period.periodStart <= now && period.responses >= AI_RESPONSES_INCLUDED_PER_PERIOD
        )
        .map((period) => period.workspaceId)
    );
    for (const workspaceId of aiCandidates) {
      const usage = await getAIUsage(ctx, workspaceId, now);
      const name = usage.quotaReached ? await workspaceName(ctx, workspaceId) : null;
      if (name !== null) {
        alerts.quota.push({
          workspaceId,
          workspaceName: name,
          kind: "ai",
          periodEnd: usage.periodEnd,
        });
      }
    }

    const emailPeriods = await ctx.db
      .query("emailUsagePeriods")
      .withIndex("by_period_end", (q) => q.gt("periodEnd", now))
      .take(ALERT_PERIOD_READ_LIMIT);
    const emailCandidates = new Set(
      emailPeriods
        // Nothing is used up below the smallest allowance (a trial without a card)
        .filter((period) => period.periodStart <= now && period.count >= TRIAL_EMAILS_INCLUDED)
        .map((period) => period.workspaceId)
    );
    for (const workspaceId of emailCandidates) {
      const usage = await getEmailUsage(ctx, workspaceId, now);
      const name = usage.remaining === 0 ? await workspaceName(ctx, workspaceId) : null;
      if (name !== null) {
        alerts.quota.push({
          workspaceId,
          workspaceName: name,
          kind: "email",
          periodEnd: usage.periodEnd,
        });
      }
    }

    const pastDue = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_status_and_trial_ends_at", (q) => q.eq("status", "past_due"))
      .take(200);
    for (const subscription of pastDue) {
      const name = await workspaceName(ctx, subscription.workspaceId);
      if (name !== null) {
        alerts.failedPayments.push({
          workspaceId: subscription.workspaceId,
          workspaceName: name,
          readOnlySince: subscription.readOnlySince ?? null,
          subscriptionUrl: stripeDashboardLinks(subscription).subscriptionUrl,
        });
      }
    }

    const since = now - DELIVERABILITY_WINDOW_MS;
    const totals = new Map<
      Id<"workspaces">,
      { sent: number; bounced: number; complained: number }
    >();
    for (const status of ["sending", "sent"] as const) {
      const campaigns = await ctx.db
        .query("emailCampaigns")
        .withIndex("by_status_and_sent_at", (q) => q.eq("status", status).gte("sentAt", since))
        .take(ALERT_CAMPAIGN_READ_LIMIT);
      for (const campaign of campaigns) {
        if (!campaign.stats) {
          continue;
        }
        const total = totals.get(campaign.workspaceId) ?? { sent: 0, bounced: 0, complained: 0 };
        total.sent += campaign.stats.sent;
        total.bounced += campaign.stats.bounced;
        total.complained += campaign.stats.complained ?? 0;
        totals.set(campaign.workspaceId, total);
      }
    }
    for (const [workspaceId, total] of totals) {
      if (total.sent < DELIVERABILITY_MIN_SENT) {
        continue;
      }
      const bounceRate = total.bounced / total.sent;
      const complaintRate = total.complained / total.sent;
      if (bounceRate < BOUNCE_RATE_ALERT && complaintRate < COMPLAINT_RATE_ALERT) {
        continue;
      }
      const name = await workspaceName(ctx, workspaceId);
      if (name !== null) {
        alerts.deliverability.push({
          workspaceId,
          workspaceName: name,
          sent: total.sent,
          bounceRate,
          complaintRate,
        });
      }
    }

    return alerts;
  },
});

/** The latest platform admin actions, across workspaces. */
export const listAuditLog = platformAdminQuery({
  args: {},
  handler: async (ctx): Promise<PlatformAuditEntry[]> => {
    const rows = await ctx.db
      .query("platformAuditLogs")
      .withIndex("by_created_at")
      .order("desc")
      .take(50);
    const entries: PlatformAuditEntry[] = [];
    for (const row of rows) {
      entries.push(toAuditEntry(row, await workspaceName(ctx, row.workspaceId)));
    }
    return entries;
  },
});

// ---------------------------------------------------------------------------------------------
// Actions. Each one is bounded, needs a reason and writes its audit entry in the same
// transaction (`logPlatformAction`).

function requireWholeNumber(value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw createError("INVALID_INPUT", `${label} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

async function requireWorkspace(ctx: { db: QueryCtx["db"] }, workspaceId: Id<"workspaces">) {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    throwNotFound("Workspace");
  }
  return workspace;
}

/** Give a trial workspace more days, up to 30 at a time and 60 days ahead at most. */
export const extendTrial = platformAdminMutation({
  args: { workspaceId: v.id("workspaces"), days: v.number(), reason: v.string() },
  handler: async (ctx, args): Promise<{ trialEndsAt: number }> => {
    const reason = normalizePlatformReason(args.reason);
    const days = requireWholeNumber(args.days, 1, MAX_TRIAL_EXTENSION_DAYS, "Days");
    await requireWorkspace(ctx, args.workspaceId);
    const subscription = await getWorkspaceSubscription(ctx, args.workspaceId);
    if (!subscription) {
      throw createError("CONFLICT", "This workspace has no trial (created before billing)");
    }
    if (subscription.stripeSubscriptionId !== undefined) {
      throw createError(
        "CONFLICT",
        "This workspace has a Stripe subscription: change it in the Stripe dashboard"
      );
    }
    if (subscription.status !== "trialing" && subscription.status !== "trial_expired") {
      throw createError("CONFLICT", "Only a trial can be extended");
    }
    const now = Date.now();
    const trialEndsAt = Math.max(now, subscription.trialEndsAt) + days * DAY_MS;
    if (trialEndsAt > now + MAX_TRIAL_HORIZON_DAYS * DAY_MS) {
      throw createError(
        "INVALID_INPUT",
        `A trial cannot end more than ${MAX_TRIAL_HORIZON_DAYS} days from now`
      );
    }
    await ctx.db.patch(subscription._id, {
      ...statusTransitionPatch({ ...subscription, trialEndsAt }, "trialing", now),
      trialEndsAt,
      // The "trial ends in 3 days" e-mail goes out again before the new end
      trialEndingReminderSentAt: undefined,
    });
    await scheduleWorkspaceMemberContactSync(ctx, args.workspaceId);
    await logPlatformAction(ctx, ctx.admin, {
      action: "trial.extended",
      workspaceId: args.workspaceId,
      reason,
      details: {
        days,
        previousStatus: subscription.status,
        previousTrialEndsAt: subscription.trialEndsAt,
        trialEndsAt,
      },
    });
    return { trialEndsAt };
  },
});

/** Give AI replies, as a pack valid 12 months, used after the included replies. */
export const grantAICredits = platformAdminMutation({
  args: { workspaceId: v.id("workspaces"), responses: v.number(), reason: v.string() },
  handler: async (ctx, args): Promise<{ expiresAt: number }> => {
    const reason = normalizePlatformReason(args.reason);
    const responses = requireWholeNumber(args.responses, 1, MAX_AI_CREDIT_GRANT, "AI replies");
    await requireWorkspace(ctx, args.workspaceId);
    const now = Date.now();
    const expiresAt = addMonths(now, AI_REPLY_PACK_VALIDITY_MONTHS);
    const logId = await logPlatformAction(ctx, ctx.admin, {
      action: "ai_credits.granted",
      workspaceId: args.workspaceId,
      reason,
      details: { responses, expiresAt },
    });
    await ctx.db.insert("aiReplyPacks", {
      workspaceId: args.workspaceId,
      packKey: PLATFORM_GRANT_PACK_KEY,
      responses,
      remaining: responses,
      purchasedAt: now,
      expiresAt,
      stripeCheckoutSessionId: `${PLATFORM_GRANT_PACK_KEY}:${logId}`,
    });
    return { expiresAt };
  },
});

/** Give campaign e-mails, as a pack valid 12 months. Not during a trial without a card. */
export const grantEmailCredits = platformAdminMutation({
  args: { workspaceId: v.id("workspaces"), emails: v.number(), reason: v.string() },
  handler: async (ctx, args): Promise<{ expiresAt: number }> => {
    const reason = normalizePlatformReason(args.reason);
    const emails = requireWholeNumber(args.emails, 1, MAX_EMAIL_CREDIT_GRANT, "E-mails");
    await requireWorkspace(ctx, args.workspaceId);
    const usage = await getEmailUsage(ctx, args.workspaceId);
    if (usage.trialWithoutCard) {
      throw createError(
        "CONFLICT",
        "A trial without a card cannot use e-mail credits: extend the trial instead"
      );
    }
    const now = Date.now();
    const expiresAt = addMonths(now, EMAIL_PACK_VALIDITY_MONTHS);
    const logId = await logPlatformAction(ctx, ctx.admin, {
      action: "email_credits.granted",
      workspaceId: args.workspaceId,
      reason,
      details: { emails, expiresAt },
    });
    await ctx.db.insert("emailCreditPacks", {
      workspaceId: args.workspaceId,
      packKey: PLATFORM_GRANT_PACK_KEY,
      emails,
      remaining: emails,
      purchasedAt: now,
      expiresAt,
      stripeCheckoutSessionId: `${PLATFORM_GRANT_PACK_KEY}:${logId}`,
    });
    await resetEmailUsageAlerts(ctx, args.workspaceId);
    return { expiresAt };
  },
});

/**
 * Suspend a workspace for abuse: read-only for its members and its API keys, widget hidden,
 * AI agent, campaigns, series, webhooks and notifications stopped. Data is kept.
 */
export const suspendWorkspace = platformAdminMutation({
  args: { workspaceId: v.id("workspaces"), reason: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const reason = normalizePlatformReason(args.reason);
    const workspace = await requireWorkspace(ctx, args.workspaceId);
    if (workspace.suspendedAt !== undefined) {
      throw createError("CONFLICT", "This workspace is already suspended");
    }
    const now = Date.now();
    await ctx.db.patch(args.workspaceId, { suspendedAt: now, suspendedReason: reason });
    await logPlatformAction(ctx, ctx.admin, {
      action: "workspace.suspended",
      workspaceId: args.workspaceId,
      reason,
    });
    return null;
  },
});

export const reactivateWorkspace = platformAdminMutation({
  args: { workspaceId: v.id("workspaces"), reason: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const reason = normalizePlatformReason(args.reason);
    const workspace = await requireWorkspace(ctx, args.workspaceId);
    if (workspace.suspendedAt === undefined) {
      throw createError("CONFLICT", "This workspace is not suspended");
    }
    await ctx.db.patch(args.workspaceId, { suspendedAt: undefined, suspendedReason: undefined });
    await logPlatformAction(ctx, ctx.admin, {
      action: "workspace.reactivated",
      workspaceId: args.workspaceId,
      reason,
      details: {
        suspendedAt: workspace.suspendedAt,
        suspendedReason: workspace.suspendedReason ?? null,
      },
    });
    return null;
  },
});
