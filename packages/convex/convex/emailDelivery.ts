// Delivery of campaign and series e-mails through Amazon SES (#25, see lib/ses.ts):
// sender on a verified customer domain, unsubscribe list, bounces and complaints, e-mail credits.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { detectEmailLanguage, resolveEmailLanguage } from "@answel/types";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getEffectiveWorkspaceAccess } from "./billing/access";
import { getEmailUsage, recordEmailUsage } from "./billing/emailUsage";
import { emitContactEmailSuppressed } from "./webhooks/emit";
import {
  CONTACT_TOKEN_PATTERN,
  EMAIL_BATCH_SIZE,
  WORKSPACE_TAG_NAME,
  buildEmailHtml,
  buildUnsubscribeUrl,
  emailDomain,
  formatFrom,
  generateContactToken,
  isValidEmail,
  normalizeEmail,
  renderVariables,
  resolvePublicHttpBaseUrl,
  unsubscribeHeaders,
} from "./lib/emailDelivery";
import {
  getSesConfig,
  isSesDailyQuotaExceeded,
  isSesSendingPaused,
  isSesThrottle,
  sendSesEmail,
  type OutgoingEmail,
} from "./lib/ses";
import {
  getShallowRunAfter,
  getShallowRunMutation,
} from "./notifications/functionRefs";

// One batch of EMAIL_BATCH_SIZE e-mails per second per campaign stays under the SES sending rate
const BATCH_INTERVAL_MS = 1000;
const RATE_LIMIT_RETRY_MS = 5000;
// The SES 24-hour quota frees up gradually: AWS advises waiting up to 10 minutes
const DAILY_QUOTA_RETRY_MS = 10 * 60 * 1000;
// A throttled series e-mail is tried again for about a day (at the daily-quota pace)
const SERIES_MAX_ATTEMPTS = 150;

type ReaderCtx = { db: DatabaseReader };

// ---------------------------------------------------------------------------
// Shared helpers, used by campaigns and series

export type EmailSender = { fromName: string; fromEmail: string };

/** The workspace sender, only when its address is on a verified domain of the workspace. */
export async function getVerifiedSender(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">
): Promise<EmailSender | null> {
  const sender = await ctx.db
    .query("emailSenders")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique();
  if (!sender) {
    return null;
  }
  const domain = emailDomain(sender.fromEmail);
  if (!domain) {
    return null;
  }
  const domains = await ctx.db
    .query("emailSendingDomains")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  const verified = domains.some((entry) => entry.domain === domain && entry.status === "verified");
  return verified ? { fromName: sender.fromName, fromEmail: sender.fromEmail } : null;
}

export async function isEmailSuppressed(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">,
  email: string
): Promise<boolean> {
  const suppression = await ctx.db
    .query("emailSuppressions")
    .withIndex("by_workspace_email", (q) =>
      q.eq("workspaceId", workspaceId).eq("email", normalizeEmail(email))
    )
    .first();
  return suppression !== null;
}

export async function suppressEmail(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string,
  reason: Doc<"emailSuppressions">["reason"]
): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (await isEmailSuppressed(ctx, workspaceId, normalized)) {
    return false;
  }
  await ctx.db.insert("emailSuppressions", {
    workspaceId,
    email: normalized,
    reason,
    createdAt: Date.now(),
  });
  await emitContactEmailSuppressed(ctx, workspaceId, normalized, reason);
  return true;
}

export async function getOrCreateContactToken(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string
): Promise<string> {
  const normalized = normalizeEmail(email);
  const existing = await ctx.db
    .query("emailContactTokens")
    .withIndex("by_workspace_email", (q) => q.eq("workspaceId", workspaceId).eq("email", normalized))
    .first();
  if (existing) {
    return existing.token;
  }
  const token = generateContactToken();
  await ctx.db.insert("emailContactTokens", {
    workspaceId,
    email: normalized,
    token,
    createdAt: Date.now(),
  });
  return token;
}

function getSiteUrl(): string | null {
  return resolvePublicHttpBaseUrl({
    publicApiUrl: process.env.ANSWEL_PUBLIC_API_URL,
    customAuthSiteUrl: process.env.CUSTOM_AUTH_SITE_URL,
    convexSiteUrl: process.env.CONVEX_SITE_URL,
  });
}

async function getWorkspaceName(ctx: ReaderCtx, workspaceId: Id<"workspaces">): Promise<string> {
  const workspace = await ctx.db.get(workspaceId);
  return workspace?.name ?? "this company";
}

function workspaceTags(workspaceId: Id<"workspaces">): Array<{ name: string; value: string }> {
  return [{ name: WORKSPACE_TAG_NAME, value: String(workspaceId) }];
}

// ---------------------------------------------------------------------------
// Campaigns

type CampaignBatchItem = {
  recipientId: Id<"emailCampaignRecipients">;
  email: OutgoingEmail;
};

type ClaimResult =
  | { kind: "stop" }
  | { kind: "done" }
  | { kind: "batch"; workspaceId: string; items: CampaignBatchItem[] };

type BatchResult = {
  recipientId: Id<"emailCampaignRecipients">;
  messageId?: string;
  error?: string;
  // Throttled by SES: the recipient stays pending and is tried again
  retry?: boolean;
  retryAfterMs?: number;
};

type InternalMutationRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"mutation", "internal", Args, Return>;
type InternalActionRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"action", "internal", Args, Return>;

type CampaignRunArgs = { campaignId: Id<"emailCampaigns">; run: number };

const PROCESS_CAMPAIGN_REF = makeFunctionReference<"action", CampaignRunArgs, void>(
  "emailDelivery:processCampaign"
) as unknown as InternalActionRef<CampaignRunArgs, void>;

const CLAIM_CAMPAIGN_BATCH_REF = makeFunctionReference<"mutation", CampaignRunArgs, ClaimResult>(
  "emailDelivery:claimCampaignBatch"
) as unknown as InternalMutationRef<CampaignRunArgs, ClaimResult>;

type RecordBatchArgs = CampaignRunArgs & {
  results: BatchResult[];
  stopError?: string;
};

const RECORD_CAMPAIGN_BATCH_REF = makeFunctionReference<"mutation", RecordBatchArgs, void>(
  "emailDelivery:recordCampaignBatch"
) as unknown as InternalMutationRef<RecordBatchArgs, void>;

type SendSingleArgs = { workspaceId: Id<"workspaces">; email: OutgoingEmail; attempt?: number };

const SEND_SINGLE_EMAIL_REF = makeFunctionReference<"action", SendSingleArgs, void>(
  "emailDelivery:sendSingleEmail"
) as unknown as InternalActionRef<SendSingleArgs, void>;

/** Start (or restart) sending a campaign, now or at `at`. Older runs stop by themselves. */
export async function scheduleCampaignSending(
  ctx: MutationCtx,
  campaign: Doc<"emailCampaigns">,
  at?: number
): Promise<void> {
  const run = (campaign.sendRun ?? 0) + 1;
  await ctx.db.patch(campaign._id, { sendRun: run, lastError: undefined });
  const delay = at === undefined ? 0 : Math.max(0, at - Date.now());
  await getShallowRunAfter(ctx)(delay, PROCESS_CAMPAIGN_REF, { campaignId: campaign._id, run });
}

function campaignStats(campaign: Doc<"emailCampaigns">) {
  const stats = campaign.stats;
  return {
    pending: stats?.pending ?? 0,
    sent: stats?.sent ?? 0,
    delivered: stats?.delivered ?? 0,
    opened: stats?.opened ?? 0,
    clicked: stats?.clicked ?? 0,
    bounced: stats?.bounced ?? 0,
    unsubscribed: stats?.unsubscribed ?? 0,
    complained: stats?.complained ?? 0,
    failed: stats?.failed ?? 0,
  };
}

async function stopCampaign(
  ctx: MutationCtx,
  campaign: Doc<"emailCampaigns">,
  error: string
): Promise<void> {
  await ctx.db.patch(campaign._id, { status: "paused", lastError: error, updatedAt: Date.now() });
}

export const SEND_INTERRUPTED_ERROR =
  "Sending was interrupted: not sent again to avoid a duplicate. Delivery unknown.";
const INTERRUPTED_SETTLE_LIMIT = 500;

/**
 * On resume: recipients still "sending" belong to a batch whose action stopped between the SES
 * call and the recording of its result (#296). They may or may not have been sent, so they are
 * not sent again: they become "failed" with a clear reason, and stay counted in the period's
 * e-mails (the message may have gone out). If that batch was in fact still running, its result
 * turns them back into "sent" when it arrives (see `recordCampaignBatch`).
 */
export async function settleInterruptedRecipients(
  ctx: MutationCtx,
  campaign: Doc<"emailCampaigns">
): Promise<number> {
  const inFlight = await ctx.db
    .query("emailCampaignRecipients")
    .withIndex("by_campaign_status", (q) =>
      q.eq("campaignId", campaign._id).eq("status", "sending")
    )
    .take(INTERRUPTED_SETTLE_LIMIT);
  if (inFlight.length === 0) {
    return 0;
  }
  for (const recipient of inFlight) {
    await ctx.db.patch(recipient._id, { status: "failed", error: SEND_INTERRUPTED_ERROR });
  }
  const stats = campaignStats(campaign);
  stats.pending = Math.max(0, stats.pending - inFlight.length);
  stats.failed += inFlight.length;
  await ctx.db.patch(campaign._id, { stats });
  return inFlight.length;
}

export const claimCampaignBatch = internalMutation({
  args: { campaignId: v.id("emailCampaigns"), run: v.number() },
  handler: async (ctx, args): Promise<ClaimResult> => {
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.sendRun !== args.run) {
      return { kind: "stop" };
    }
    if (campaign.status === "scheduled") {
      await ctx.db.patch(campaign._id, { status: "sending", updatedAt: Date.now() });
    } else if (campaign.status !== "sending") {
      return { kind: "stop" };
    }

    // Nothing is sent for a read-only workspace (#112): the campaign waits, paused
    const { access } = await getEffectiveWorkspaceAccess(ctx, campaign.workspaceId);
    if (access === "read_only") {
      await stopCampaign(ctx, campaign, "The workspace is read-only.");
      return { kind: "stop" };
    }

    const sender = await getVerifiedSender(ctx, campaign.workspaceId);
    if (!sender) {
      await stopCampaign(
        ctx,
        campaign,
        "No sender on a verified domain. Set it up in Settings > Email domains, then resume."
      );
      return { kind: "stop" };
    }
    const siteUrl = getSiteUrl();
    if (!siteUrl) {
      await stopCampaign(ctx, campaign, "Unsubscribe links are not configured (CONVEX_SITE_URL).");
      return { kind: "stop" };
    }

    const pending = await ctx.db
      .query("emailCampaignRecipients")
      .withIndex("by_campaign_status", (q) =>
        q.eq("campaignId", campaign._id).eq("status", "pending")
      )
      .take(EMAIL_BATCH_SIZE);

    if (pending.length === 0) {
      const now = Date.now();
      await ctx.db.patch(campaign._id, { status: "sent", sentAt: now, updatedAt: now });
      return { kind: "done" };
    }

    const workspaceName = await getWorkspaceName(ctx, campaign.workspaceId);
    const language = resolveEmailLanguage(campaign.language, campaign.subject, campaign.content);
    const allowance = await getEmailUsage(ctx, campaign.workspaceId);
    let remaining = allowance.remaining;
    const stats = campaignStats(campaign);
    const items: CampaignBatchItem[] = [];

    for (const recipient of pending) {
      const skip = async (error: string) => {
        await ctx.db.patch(recipient._id, { status: "skipped", error });
        stats.pending = Math.max(0, stats.pending - 1);
      };
      if (!isValidEmail(recipient.email)) {
        await skip("Invalid e-mail address.");
        continue;
      }
      if (await isEmailSuppressed(ctx, campaign.workspaceId, recipient.email)) {
        await skip("Unsubscribed, bounced or complained.");
        continue;
      }
      if (remaining <= 0) {
        await skip("No e-mails left this period.");
        continue;
      }
      remaining -= 1;
      // Marked before the send: if the action stops before the result is recorded, a resume
      // settles this recipient instead of sending to it again (#296)
      await ctx.db.patch(recipient._id, { status: "sending", sendingAt: Date.now() });

      const visitor = await ctx.db.get(recipient.visitorId);
      const variables = {
        name: visitor?.name,
        email: recipient.email,
        customAttributes: visitor?.customAttributes as Record<string, unknown> | undefined,
      };
      const token = await getOrCreateContactToken(ctx, campaign.workspaceId, recipient.email);
      const unsubscribeUrl = buildUnsubscribeUrl(siteUrl, token, {
        recipientId: recipient._id,
        language,
      });
      items.push({
        recipientId: recipient._id,
        email: {
          from: formatFrom(sender.fromName, sender.fromEmail),
          to: recipient.email,
          subject: renderVariables(campaign.subject, variables, false),
          html: buildEmailHtml({
            bodyHtml: renderVariables(campaign.content, variables, true),
            workspaceName,
            unsubscribeUrl,
            previewText: campaign.previewText
              ? renderVariables(campaign.previewText, variables, false)
              : undefined,
            language,
          }),
          headers: unsubscribeHeaders(unsubscribeUrl),
          tags: workspaceTags(campaign.workspaceId),
        },
      });
    }

    await recordEmailUsage(ctx, campaign.workspaceId, items.length);
    await ctx.db.patch(campaign._id, { stats, updatedAt: Date.now() });
    return { kind: "batch", workspaceId: String(campaign.workspaceId), items };
  },
});

export const recordCampaignBatch = internalMutation({
  args: {
    campaignId: v.id("emailCampaigns"),
    run: v.number(),
    results: v.array(
      v.object({
        recipientId: v.id("emailCampaignRecipients"),
        messageId: v.optional(v.string()),
        error: v.optional(v.string()),
        retry: v.optional(v.boolean()),
        retryAfterMs: v.optional(v.number()),
      })
    ),
    stopError: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign) {
      return;
    }

    const stats = campaignStats(campaign);
    const now = Date.now();
    // E-mails not sent do not count toward the period
    let released = 0;
    let retried = 0;
    let retryAfterMs = RATE_LIMIT_RETRY_MS;
    for (const result of args.results) {
      const recipient = await ctx.db.get(result.recipientId);
      if (!recipient) {
        continue;
      }
      if (recipient.status === "failed" && recipient.error === SEND_INTERRUPTED_ERROR) {
        // Settled by a resume while this batch was still running: it was sent after all
        if (result.messageId) {
          await ctx.db.patch(recipient._id, {
            status: "sent",
            messageId: result.messageId,
            error: undefined,
            sentAt: now,
          });
          stats.failed = Math.max(0, stats.failed - 1);
          stats.sent += 1;
        }
        continue;
      }
      if (recipient.status !== "sending" && recipient.status !== "pending") {
        continue;
      }
      if (result.messageId) {
        await ctx.db.patch(recipient._id, { status: "sent", messageId: result.messageId, sentAt: now });
        stats.pending = Math.max(0, stats.pending - 1);
        stats.sent += 1;
      } else if (result.retry || args.stopError) {
        await ctx.db.patch(recipient._id, { status: "pending", sendingAt: undefined });
        released += 1;
        retried += 1;
        retryAfterMs = Math.max(retryAfterMs, result.retryAfterMs ?? 0);
      } else {
        await ctx.db.patch(recipient._id, { status: "failed", error: result.error });
        stats.pending = Math.max(0, stats.pending - 1);
        stats.failed += 1;
        released += 1;
      }
    }
    await recordEmailUsage(ctx, campaign.workspaceId, -released);
    await ctx.db.patch(campaign._id, { stats, updatedAt: now });

    if (args.stopError) {
      await stopCampaign(ctx, campaign, args.stopError);
      return;
    }
    if (campaign.sendRun === args.run) {
      await getShallowRunAfter(ctx)(
        retried > 0 ? retryAfterMs : BATCH_INTERVAL_MS,
        PROCESS_CAMPAIGN_REF,
        { campaignId: campaign._id, run: args.run }
      );
    }
  },
});

async function sendOne(
  workspaceId: string,
  email: OutgoingEmail
): Promise<{
  messageId?: string;
  error?: string;
  retry?: boolean;
  retryAfterMs?: number;
  paused?: boolean;
}> {
  const config = getSesConfig();
  if (!config) {
    return { paused: true };
  }
  try {
    return { messageId: await sendSesEmail(config, workspaceId, email) };
  } catch (error) {
    if (isSesThrottle(error)) {
      return {
        retry: true,
        retryAfterMs: isSesDailyQuotaExceeded(error) ? DAILY_QUOTA_RETRY_MS : RATE_LIMIT_RETRY_MS,
      };
    }
    if (isSesSendingPaused(error)) {
      return { paused: true, error: error instanceof Error ? error.message : undefined };
    }
    if (error instanceof Error && "status" in error && Number(error.status) < 500) {
      console.error("E-mail rejected by SES:", error.message);
      return { error: error.message };
    }
    // Network or SES failure: try again later
    console.error("E-mail send failed:", error);
    return { retry: true };
  }
}

export const processCampaign = internalAction({
  args: { campaignId: v.id("emailCampaigns"), run: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const runMutation = getShallowRunMutation(ctx);
    const claim = await runMutation(CLAIM_CAMPAIGN_BATCH_REF, args);
    if (claim.kind !== "batch") {
      return;
    }
    if (!getSesConfig()) {
      await runMutation(RECORD_CAMPAIGN_BATCH_REF, {
        ...args,
        results: claim.items.map((item) => ({ recipientId: item.recipientId })),
        stopError: "The e-mail service is not configured on this deployment (SES variables).",
      });
      return;
    }

    const outcomes = await Promise.all(
      claim.items.map(async (item) => ({
        recipientId: item.recipientId,
        ...(await sendOne(claim.workspaceId, item.email)),
      }))
    );
    const paused = outcomes.find((outcome) => outcome.paused);
    await runMutation(RECORD_CAMPAIGN_BATCH_REF, {
      ...args,
      results: outcomes.map(({ recipientId, messageId, error, retry, retryAfterMs }) => ({
        recipientId,
        messageId,
        error,
        retry,
        retryAfterMs,
      })),
      ...(paused
        ? {
            stopError: `Sending is paused by the e-mail service${
              paused.error ? `: ${paused.error}` : "."
            } Contact support.`,
          }
        : {}),
    });
  },
});

// ---------------------------------------------------------------------------
// Series

export type SeriesEmailOutcome =
  | { sent: true }
  | { sent: false; skipped: true; reason: string }
  | { sent: false; skipped: false; error: string };

/**
 * Queue the e-mail of a series block for a visitor. A suppressed address or no e-mail credit
 * left skips the e-mail without stopping the series; a missing sender is a delivery failure.
 */
export async function queueSeriesEmail(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitor: Doc<"visitors">;
    subject: string;
    body: string;
  }
): Promise<SeriesEmailOutcome> {
  const to = args.visitor.email?.trim();
  if (!to || !isValidEmail(to)) {
    return { sent: false, skipped: false, error: "Visitor email is required for email block delivery." };
  }
  const sender = await getVerifiedSender(ctx, args.workspaceId);
  if (!sender) {
    return {
      sent: false,
      skipped: false,
      error: "No sender on a verified domain for the workspace.",
    };
  }
  const siteUrl = getSiteUrl();
  if (!siteUrl) {
    return { sent: false, skipped: false, error: "Unsubscribe links are not configured." };
  }
  if (await isEmailSuppressed(ctx, args.workspaceId, to)) {
    return { sent: false, skipped: true, reason: "Unsubscribed, bounced or complained." };
  }
  const allowance = await getEmailUsage(ctx, args.workspaceId);
  if (allowance.remaining <= 0) {
    return { sent: false, skipped: true, reason: "No e-mails left this period." };
  }

  const variables = {
    name: args.visitor.name,
    email: to,
    customAttributes: args.visitor.customAttributes as Record<string, unknown> | undefined,
  };
  const language = detectEmailLanguage(args.subject, args.body);
  const token = await getOrCreateContactToken(ctx, args.workspaceId, to);
  const unsubscribeUrl = buildUnsubscribeUrl(siteUrl, token, { language });
  await recordEmailUsage(ctx, args.workspaceId, 1);
  await getShallowRunAfter(ctx)(0, SEND_SINGLE_EMAIL_REF, {
    workspaceId: args.workspaceId,
    email: {
      from: formatFrom(sender.fromName, sender.fromEmail),
      to,
      subject: renderVariables(args.subject, variables, false),
      html: buildEmailHtml({
        bodyHtml: renderVariables(args.body, variables, true),
        workspaceName: await getWorkspaceName(ctx, args.workspaceId),
        unsubscribeUrl,
        language,
      }),
      headers: unsubscribeHeaders(unsubscribeUrl),
      tags: workspaceTags(args.workspaceId),
    },
  });
  return { sent: true };
}

const outgoingEmailValidator = v.object({
  from: v.string(),
  to: v.string(),
  subject: v.string(),
  html: v.string(),
  headers: v.record(v.string(), v.string()),
  tags: v.array(v.object({ name: v.string(), value: v.string() })),
});

type ReleaseUsageArgs = { workspaceId: Id<"workspaces"> };

const RELEASE_USAGE_REF = makeFunctionReference<"mutation", ReleaseUsageArgs, void>(
  "emailDelivery:releaseOneEmail"
) as unknown as InternalMutationRef<ReleaseUsageArgs, void>;

export const releaseOneEmail = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await recordEmailUsage(ctx, args.workspaceId, -1);
  },
});

export const sendSingleEmail = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    email: outgoingEmailValidator,
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<void> => {
    const outcome = await sendOne(String(args.workspaceId), args.email);
    const attempt = args.attempt ?? 1;
    if (!outcome.messageId && outcome.retry && attempt < SERIES_MAX_ATTEMPTS) {
      // Throttled (sending rate or daily quota): the e-mail stays counted and is tried again
      await getShallowRunAfter(ctx)(outcome.retryAfterMs ?? RATE_LIMIT_RETRY_MS, SEND_SINGLE_EMAIL_REF, {
        workspaceId: args.workspaceId,
        email: args.email,
        attempt: attempt + 1,
      });
      return;
    }
    if (!outcome.messageId) {
      console.error("Series e-mail not sent:", outcome.error ?? (outcome.paused ? "paused" : "retry"));
      await getShallowRunMutation(ctx)(RELEASE_USAGE_REF, { workspaceId: args.workspaceId });
    }
  },
});

// ---------------------------------------------------------------------------
// SES delivery events and unsubscribe

export const applyDeliveryEvent = internalMutation({
  args: {
    // SES event type: Delivery, Bounce, Complaint (others are ignored)
    type: v.string(),
    messageId: v.optional(v.string()),
    to: v.array(v.string()),
    workspaceId: v.optional(v.string()),
    bounceType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Transient and undetermined bounces may succeed later: only permanent ones suppress
    const isBounce = args.type === "Bounce" && args.bounceType === "Permanent";
    const isComplaint = args.type === "Complaint";
    const isDelivered = args.type === "Delivery";
    if (!isBounce && !isComplaint && !isDelivered) {
      return;
    }

    const recipient = args.messageId
      ? await ctx.db
          .query("emailCampaignRecipients")
          .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
          .first()
      : null;
    const campaign = recipient ? await ctx.db.get(recipient.campaignId) : null;

    if (recipient && campaign) {
      const stats = campaignStats(campaign);
      if (isDelivered && recipient.status === "sent") {
        await ctx.db.patch(recipient._id, { status: "delivered" });
        stats.delivered += 1;
      } else if (isBounce && recipient.status !== "bounced") {
        await ctx.db.patch(recipient._id, { status: "bounced" });
        stats.bounced += 1;
      } else if (isComplaint && recipient.status !== "complained") {
        await ctx.db.patch(recipient._id, { status: "complained" });
        stats.complained += 1;
      }
      await ctx.db.patch(campaign._id, { stats, updatedAt: Date.now() });
    }

    if (!isBounce && !isComplaint) {
      return;
    }
    const workspaceId =
      campaign?.workspaceId ??
      (args.workspaceId ? ctx.db.normalizeId("workspaces", args.workspaceId) : null);
    if (!workspaceId) {
      return;
    }
    const addresses = recipient ? [recipient.email] : args.to;
    for (const address of addresses) {
      await suppressEmail(ctx, workspaceId, address, isBounce ? "bounced" : "complained");
    }
  },
});

type ContactTokenRow = Doc<"emailContactTokens">;

async function findContactToken(ctx: ReaderCtx, token: string): Promise<ContactTokenRow | null> {
  if (!CONTACT_TOKEN_PATTERN.test(token)) {
    return null;
  }
  return await ctx.db
    .query("emailContactTokens")
    .withIndex("by_token", (q) => q.eq("token", token))
    .first();
}

export const getUnsubscribePage = internalQuery({
  args: { token: v.string() },
  handler: async (
    ctx,
    args
  ): Promise<{ workspaceName: string; unsubscribed: boolean } | null> => {
    const contact = await findContactToken(ctx, args.token);
    if (!contact) {
      return null;
    }
    return {
      workspaceName: await getWorkspaceName(ctx, contact.workspaceId),
      unsubscribed: await isEmailSuppressed(ctx, contact.workspaceId, contact.email),
    };
  },
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string(), recipientId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ workspaceName: string } | null> => {
    const contact = await findContactToken(ctx, args.token);
    if (!contact) {
      return null;
    }
    const added = await suppressEmail(ctx, contact.workspaceId, contact.email, "unsubscribed");

    // Count the unsubscribe on the campaign the link came from
    const recipientId = args.recipientId
      ? ctx.db.normalizeId("emailCampaignRecipients", args.recipientId)
      : null;
    const recipient = recipientId ? await ctx.db.get(recipientId) : null;
    if (added && recipient && normalizeEmail(recipient.email) === contact.email) {
      const campaign = await ctx.db.get(recipient.campaignId);
      if (campaign && campaign.workspaceId === contact.workspaceId) {
        const stats = campaignStats(campaign);
        stats.unsubscribed += 1;
        await ctx.db.patch(recipient._id, { status: "unsubscribed" });
        await ctx.db.patch(campaign._id, { stats, updatedAt: Date.now() });
      }
    }
    return { workspaceName: await getWorkspaceName(ctx, contact.workspaceId) };
  },
});
