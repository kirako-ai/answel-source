import { v } from "convex/values";
import { emailDomain, isValidEmail, normalizeEmail } from "./lib/emailDelivery";
import { getEmailUsage, type EmailUsage } from "./billing/emailUsage";
import {
  getVerifiedSender,
  isEmailSuppressed,
  scheduleCampaignSending,
  settleInterruptedRecipients,
} from "./emailDelivery";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { prepareAudience, validateAudienceRule } from "./audienceRules";
import { authMutation, authQuery } from "./lib/authWrappers";
import { audienceRulesOrSegmentValidator } from "./validators";
import { createError } from "./utils/errors";

// The audience of a campaign is built page by page (#287), each page in its own mutation, to stay
// under the Convex read and write limits whatever the size of the workspace.
const AUDIENCE_PAGE_SIZE = 200;
// A build with no progress for this long is taken up again by the next "send"
const AUDIENCE_STALL_MS = 60 * 1000;
const PREVIEW_MAX_VISITORS = 2000;
const PREVIEW_MAX_SUPPRESSIONS = 5000;

const campaignLanguageValidator = v.union(
  v.literal("en"),
  v.literal("fr"),
  v.literal("es"),
  v.literal("de")
);

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * Why a campaign cannot go out, and what to do: buy a pack, subscribe or ask support. With
 * `atLeast`, the audience was not counted to the end: it already exceeds what is left.
 */
export function campaignTooLargeMessage(
  recipients: number,
  usage: EmailUsage,
  atLeast = false
): string {
  const intro = atLeast
    ? `This campaign would send more than ${formatCount(usage.remaining)} e-mails`
    : `This campaign would send ${formatCount(recipients)} e-mails`;
  const missing = atLeast ? "" : ` (${formatCount(recipients - usage.remaining)} missing)`;
  if (usage.remaining < usage.credits) {
    return `${intro}, over the limit of ${formatCount(usage.cap)} e-mails per period (${formatCount(usage.remaining)} left). Contact support to raise it.`;
  }
  if (!usage.packsAllowed) {
    const next = usage.trialWithoutCard ? " Subscribe to send more." : "";
    return `${intro}, but only ${formatCount(usage.remaining)} are left this period${missing}.${next}`;
  }
  return `${intro}, but only ${formatCount(usage.remaining)} are left${missing}. Buy an e-mail pack in Settings > Email domains.`;
}
const RECIPIENT_DELETE_BATCH_SIZE = 500;
const LIST_DEFAULT_LIMIT = 50;
const LIST_MAX_LIMIT = 200;
const DEMO_BLOCKED_EMAIL_CAMPAIGN_WORKSPACES_ENV =
  "ANSWEL_DEMO_BLOCKED_EMAIL_CAMPAIGN_WORKSPACE_IDS";
const EMAIL_CAMPAIGN_SEND_POLICY_ERROR_CODE = "EMAIL_CAMPAIGN_SEND_BLOCKED_BY_POLICY";

const DEFAULT_CAMPAIGN_STATS = {
  pending: 0,
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  bounced: 0,
  unsubscribed: 0,
  complained: 0,
  failed: 0,
};

type CampaignStats = typeof DEFAULT_CAMPAIGN_STATS;

function buildCampaignStats(recipientCount: number): CampaignStats {
  return {
    ...DEFAULT_CAMPAIGN_STATS,
    pending: Math.max(0, recipientCount),
  };
}

function getDemoBlockedEmailCampaignWorkspaceIds(): Set<string> {
  return new Set(
    (process.env[DEMO_BLOCKED_EMAIL_CAMPAIGN_WORKSPACES_ENV] ?? "")
      .split(",")
      .map((workspaceId: string) => workspaceId.trim())
      .filter((workspaceId: string) => workspaceId.length > 0)
  );
}

function isEmailCampaignSendBlockedForWorkspace(workspaceId: Id<"workspaces">): boolean {
  return getDemoBlockedEmailCampaignWorkspaceIds().has(String(workspaceId));
}

function buildEmailCampaignSendPolicyError(workspaceId: Id<"workspaces">): Error {
  return new Error(
    `${EMAIL_CAMPAIGN_SEND_POLICY_ERROR_CODE}: outbound email campaign sending is disabled for workspace ${workspaceId} in this deployment policy.`
  );
}

function normalizeCampaignStats(
  stats: Doc<"emailCampaigns">["stats"],
  recipientCount?: number
): CampaignStats {
  if (!stats) {
    return buildCampaignStats(recipientCount ?? 0);
  }
  return {
    pending: stats.pending ?? 0,
    sent: stats.sent ?? 0,
    delivered: stats.delivered ?? 0,
    opened: stats.opened ?? 0,
    clicked: stats.clicked ?? 0,
    bounced: stats.bounced ?? 0,
    unsubscribed: stats.unsubscribed ?? 0,
    complained: stats.complained ?? 0,
    failed: stats.failed ?? 0,
  };
}

// Legacy per-recipient token, kept because the schema requires it (opens and clicks are not tracked)
function generateTrackingToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `ect_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

type AudiencePageResult =
  | { kind: "more" }
  | { kind: "done"; recipientCount: number }
  | { kind: "refused"; message: string }
  | { kind: "stopped" };

/**
 * Builds one page of the audience: the visitors with an address that match the targeting and
 * are not unsubscribed, one recipient per address. The cursor and the recipients of the page
 * are written together, so a page that fails or runs twice never duplicates a recipient. The
 * campaign becomes "sending" or "scheduled" only once the whole audience is known and fits the
 * e-mails left: it never goes out in part.
 */
async function buildAudiencePage(
  ctx: MutationCtx,
  campaignId: Id<"emailCampaigns">
): Promise<AudiencePageResult> {
  const campaign = await ctx.db.get(campaignId);
  if (!campaign || !campaign.audienceBuild) {
    return { kind: "stopped" };
  }
  if (campaign.status !== "draft") {
    // Paused in the meantime: drop what was built
    await ctx.db.patch(campaign._id, { audienceBuild: undefined });
    await ctx.scheduler.runAfter(0, internal.emailCampaigns.purgeCampaignRecipients, { campaignId });
    return { kind: "stopped" };
  }

  const build = campaign.audienceBuild;
  const now = Date.now();
  // Segment read and rules checked once for the page, then each visitor is evaluated in memory
  const matchesAudience = await prepareAudience(
    ctx,
    campaign.audienceRules ?? campaign.targeting,
    campaign.workspaceId
  );
  const page = await ctx.db
    .query("visitors")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", campaign.workspaceId))
    .paginate({ cursor: build.cursor, numItems: AUDIENCE_PAGE_SIZE });

  let count = build.count;
  for (const visitor of page.page) {
    if (!visitor.email) continue;
    // Targeting first: it reads the visitor already loaded, so a small audience in a large
    // workspace costs one lookup per recipient, not two per visitor of the workspace
    if (!(await matchesAudience(visitor))) continue;
    const emailKey = normalizeEmail(visitor.email);
    // One e-mail per address, even when several visitors share it
    const duplicate = await ctx.db
      .query("emailCampaignRecipients")
      .withIndex("by_campaign_email_key", (q) =>
        q.eq("campaignId", campaignId).eq("emailKey", emailKey)
      )
      .first();
    if (duplicate) continue;
    if (await isEmailSuppressed(ctx, campaign.workspaceId, emailKey)) continue;

    await ctx.db.insert("emailCampaignRecipients", {
      campaignId,
      visitorId: visitor._id,
      email: visitor.email.trim(),
      emailKey,
      trackingToken: generateTrackingToken(),
      status: "pending",
      createdAt: now,
    });
    count += 1;
  }

  // Refused as soon as the audience exceeds what is left, without reading the rest of it (#184)
  const usage = await getEmailUsage(ctx, campaign.workspaceId, now);
  if (count > usage.remaining) {
    return {
      kind: "refused",
      message: campaignTooLargeMessage(count, usage, !page.isDone),
    };
  }

  if (!page.isDone) {
    await ctx.db.patch(campaign._id, {
      audienceBuild: { cursor: page.continueCursor, count, updatedAt: now },
    });
    return { kind: "more" };
  }

  const scheduledAt =
    campaign.schedule?.type === "scheduled" ? campaign.schedule.scheduledAt : undefined;
  await ctx.db.patch(campaign._id, {
    status: scheduledAt ? "scheduled" : "sending",
    audienceBuild: undefined,
    recipientCount: count,
    stats: buildCampaignStats(count),
    updatedAt: now,
  });
  const ready = await ctx.db.get(campaignId);
  if (ready) {
    await scheduleCampaignSending(ctx, ready, scheduledAt);
  }
  return { kind: "done", recipientCount: count };
}

/** Next page of an audience build, scheduled by the previous one. */
export const continueAudienceBuild = internalMutation({
  args: { campaignId: v.id("emailCampaigns") },
  handler: async (ctx, args): Promise<void> => {
    const result = await buildAudiencePage(ctx, args.campaignId);
    if (result.kind === "more") {
      await ctx.scheduler.runAfter(0, internal.emailCampaigns.continueAudienceBuild, {
        campaignId: args.campaignId,
      });
    } else if (result.kind === "refused") {
      // Back to a draft with the reason, and the recipients built so far removed
      await ctx.db.patch(args.campaignId, {
        audienceBuild: undefined,
        lastError: result.message,
        updatedAt: Date.now(),
      });
      await ctx.scheduler.runAfter(0, internal.emailCampaigns.purgeCampaignRecipients, {
        campaignId: args.campaignId,
      });
    }
  },
});

/** Deletes the recipients of a campaign, a batch at a time, then runs again if some are left. */
export const purgeCampaignRecipients = internalMutation({
  args: { campaignId: v.id("emailCampaigns") },
  handler: async (ctx, args): Promise<void> => {
    const recipients = await ctx.db
      .query("emailCampaignRecipients")
      .withIndex("by_campaign", (q) => q.eq("campaignId", args.campaignId))
      .take(RECIPIENT_DELETE_BATCH_SIZE);
    for (const recipient of recipients) {
      await ctx.db.delete(recipient._id);
    }
    if (recipients.length === RECIPIENT_DELETE_BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, internal.emailCampaigns.purgeCampaignRecipients, {
        campaignId: args.campaignId,
      });
    }
  },
});

// Task 2.1: Create email campaign
export const create = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    subject: v.string(),
    previewText: v.optional(v.string()),
    content: v.string(),
    language: v.optional(campaignLanguageValidator),
    templateId: v.optional(v.id("emailTemplates")),
    senderId: v.optional(v.id("users")),
    targeting: v.optional(audienceRulesOrSegmentValidator),
    schedule: v.optional(
      v.object({
        type: v.union(v.literal("immediate"), v.literal("scheduled")),
        scheduledAt: v.optional(v.number()),
        timezone: v.optional(v.string()),
      })
    ),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    const hasSegmentReference =
      typeof args.targeting === "object" &&
      args.targeting !== null &&
      "segmentId" in args.targeting;
    if (
      args.targeting !== undefined &&
      !hasSegmentReference &&
      !validateAudienceRule(args.targeting)
    ) {
      throw createError("INVALID_INPUT", "Invalid targeting rules");
    }

    const now = Date.now();
    return await ctx.db.insert("emailCampaigns", {
      workspaceId: args.workspaceId,
      name: args.name,
      subject: args.subject,
      previewText: args.previewText,
      content: args.content,
      language: args.language,
      templateId: args.templateId,
      senderId: args.senderId,
      targeting: args.targeting,
      schedule: args.schedule,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

// Task 2.2: Update email campaign
export const update = authMutation({
  args: {
    id: v.id("emailCampaigns"),
    name: v.optional(v.string()),
    subject: v.optional(v.string()),
    previewText: v.optional(v.string()),
    content: v.optional(v.string()),
    language: v.optional(v.union(campaignLanguageValidator, v.null())),
    templateId: v.optional(v.id("emailTemplates")),
    senderId: v.optional(v.id("users")),
    targeting: v.optional(audienceRulesOrSegmentValidator),
    schedule: v.optional(
      v.object({
        type: v.union(v.literal("immediate"), v.literal("scheduled")),
        scheduledAt: v.optional(v.number()),
        timezone: v.optional(v.string()),
      })
    ),
  },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const existing = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return existing?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    const existing = (await ctx.db.get(id)) as Doc<"emailCampaigns"> | null;
    if (!existing) throw createError("NOT_FOUND", "Campaign not found");
    if (existing.status === "sent") throw createError("CONFLICT", "Cannot update sent campaign");
    if (existing.audienceBuild) {
      throw createError("CONFLICT", "The audience of this campaign is being prepared");
    }

    const hasSegmentReference =
      typeof args.targeting === "object" &&
      args.targeting !== null &&
      "segmentId" in args.targeting;
    if (
      args.targeting !== undefined &&
      !hasSegmentReference &&
      !validateAudienceRule(args.targeting)
    ) {
      throw createError("INVALID_INPUT", "Invalid targeting rules");
    }

    const { language, ...restUpdates } = updates;
    const patch: Partial<Doc<"emailCampaigns">> = {
      ...restUpdates,
      updatedAt: Date.now(),
    };
    if (language !== undefined) {
      patch.language = language === null ? undefined : language;
    }

    await ctx.db.patch(id, patch);
    return id;
  },
});

// Task 2.3: Send email campaign (immediate or scheduled)
export const send = authMutation({
  args: {
    id: v.id("emailCampaigns"),
  },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    if (!campaign) throw createError("NOT_FOUND", "Campaign not found");
    if (campaign.status === "sent") throw createError("CONFLICT", "Campaign already sent");

    if (isEmailCampaignSendBlockedForWorkspace(campaign.workspaceId)) {
      throw buildEmailCampaignSendPolicyError(campaign.workspaceId);
    }

    if (campaign.status === "sending" || campaign.status === "scheduled") {
      throw createError("CONFLICT", "Campaign is already being sent");
    }
    if (campaign.status === "paused") {
      throw createError("CONFLICT", "Campaign is paused: resume it instead");
    }

    const sender = await getVerifiedSender(ctx, campaign.workspaceId);
    if (!sender) {
      throw createError(
        "CONFLICT",
        "Set up a sender on a verified domain in Settings > Email domains before sending."
      );
    }

    const now = Date.now();
    if (campaign.audienceBuild) {
      // A build still moving is left alone; one that stalled is taken up again from its cursor
      if (now - campaign.audienceBuild.updatedAt < AUDIENCE_STALL_MS) {
        throw createError("CONFLICT", "The audience of this campaign is being prepared");
      }
    } else {
      const leftover = await ctx.db
        .query("emailCampaignRecipients")
        .withIndex("by_campaign", (q) => q.eq("campaignId", args.id))
        .first();
      if (leftover) {
        throw createError(
          "CONFLICT",
          "The previous attempt is still being cleaned up. Try again in a minute."
        );
      }
      await ctx.db.patch(args.id, {
        audienceBuild: { cursor: null, count: 0, updatedAt: now },
        lastError: undefined,
      });
    }

    // First page now: a small audience is sent, or refused, right away. The rest of a large one
    // follows page by page.
    const result = await buildAudiencePage(ctx, args.id);
    if (result.kind === "refused") {
      // Throwing undoes this page, so nothing is left to clean up
      throw createError("CONFLICT", result.message);
    }
    if (result.kind === "more") {
      await ctx.scheduler.runAfter(0, internal.emailCampaigns.continueAudienceBuild, { campaignId: args.id });
      return { recipientCount: 0, preparing: true };
    }
    return {
      recipientCount: result.kind === "done" ? result.recipientCount : 0,
      preparing: false,
    };
  },
});

// Task 2.4: List email campaigns
export const list = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
    status: v.optional(
      v.union(
        v.literal("draft"),
        v.literal("scheduled"),
        v.literal("sending"),
        v.literal("sent"),
        v.literal("paused")
      )
    ),
  },
  permission: "settings.workspace",
  // A member without the permission gets an empty list, not an error (#317).
  deniedResult: [],
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(args.limit ?? LIST_DEFAULT_LIMIT, LIST_MAX_LIMIT));
    let campaigns;

    if (args.status) {
      campaigns = await ctx.db
        .query("emailCampaigns")
        .withIndex("by_workspace_status", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("status", args.status!)
        )
        .order("desc")
        .take(limit);
    } else {
      campaigns = await ctx.db
        .query("emailCampaigns")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .order("desc")
        .take(limit);
    }

    return campaigns;
  },
});

// Get single campaign
export const get = authQuery({
  args: { id: v.id("emailCampaigns") },
  permission: "settings.workspace",
  allowMissingWorkspace: true,
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// Delete campaign
export const remove = authMutation({
  args: { id: v.id("emailCampaigns") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    if (!campaign) throw createError("NOT_FOUND", "Campaign not found");

    // Recipients go in batches, after the campaign (a large audience does not fit in one mutation)
    await ctx.scheduler.runAfter(0, internal.emailCampaigns.purgeCampaignRecipients, { campaignId: args.id });
    await ctx.db.delete(args.id);
  },
});

// Pause campaign
export const pause = authMutation({
  args: { id: v.id("emailCampaigns") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    if (!campaign) throw createError("NOT_FOUND", "Campaign not found");
    await pauseEmailCampaign(ctx, campaign);
  },
});

// Resume campaign
export const resume = authMutation({
  args: { id: v.id("emailCampaigns") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    if (!campaign) throw createError("NOT_FOUND", "Campaign not found");
    await resumeEmailCampaign(ctx, campaign);
  },
});

// Preview send summary (recipients, sender, e-mail credits) shown in the send confirmation dialog
export const previewSend = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    targeting: v.optional(audienceRulesOrSegmentValidator),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    const hasSegmentReference =
      typeof args.targeting === "object" &&
      args.targeting !== null &&
      "segmentId" in args.targeting;
    if (
      args.targeting !== undefined &&
      !hasSegmentReference &&
      !validateAudienceRule(args.targeting)
    ) {
      throw createError("INVALID_INPUT", "Invalid targeting rules");
    }

    const matchesAudience = await prepareAudience(ctx, args.targeting, args.workspaceId);
    const visitors = await ctx.db
      .query("visitors")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(PREVIEW_MAX_VISITORS + 1);
    const truncated = visitors.length > PREVIEW_MAX_VISITORS;
    const scannedVisitors = truncated ? visitors.slice(0, PREVIEW_MAX_VISITORS) : visitors;

    const suppressionRows = await ctx.db
      .query("emailSuppressions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(PREVIEW_MAX_SUPPRESSIONS + 1);
    const suppressedSet =
      suppressionRows.length <= PREVIEW_MAX_SUPPRESSIONS
        ? new Set(suppressionRows.map((row) => row.email))
        : null;

    const seenEmails = new Set<string>();
    let recipientCount = 0;
    for (const visitor of scannedVisitors) {
      if (!visitor.email || !isValidEmail(visitor.email)) continue;
      if (!(await matchesAudience(visitor))) continue;
      const emailKey = normalizeEmail(visitor.email);
      if (seenEmails.has(emailKey)) continue;
      seenEmails.add(emailKey);
      const suppressed = suppressedSet
        ? suppressedSet.has(emailKey)
        : await isEmailSuppressed(ctx, args.workspaceId, emailKey);
      if (suppressed) continue;
      recipientCount += 1;
    }

    const senderDoc = await ctx.db
      .query("emailSenders")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    let sender: { fromName: string; fromEmail: string; verified: boolean } | null = null;
    if (senderDoc) {
      const domain = emailDomain(senderDoc.fromEmail);
      const domains = await ctx.db
        .query("emailSendingDomains")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .collect();
      sender = {
        fromName: senderDoc.fromName,
        fromEmail: senderDoc.fromEmail,
        verified: Boolean(
          domain && domains.some((entry) => entry.domain === domain && entry.status === "verified")
        ),
      };
    }

    const usage = await getEmailUsage(ctx, args.workspaceId);
    return {
      recipientCount,
      truncated,
      sender,
      credits: {
        remaining: usage.remaining,
        included: usage.included,
        used: usage.used,
        packCredits: usage.packCredits,
        cap: usage.cap,
      },
    };
  },
});

// Get campaign stats
export const getStats = authQuery({
  args: { id: v.id("emailCampaigns") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    return campaign?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const campaign = (await ctx.db.get(args.id)) as Doc<"emailCampaigns"> | null;
    if (!campaign) throw createError("NOT_FOUND", "Campaign not found");

    const stats = normalizeCampaignStats(campaign.stats, campaign.recipientCount);
    const total = campaign.recipientCount ?? 0;
    const sent = stats.sent;
    // Not sent: suppressed in the meantime, invalid address or no e-mail credit left
    const skipped = Math.max(0, total - stats.pending - sent - stats.failed);

    return {
      total,
      pending: stats.pending,
      sent,
      delivered: stats.delivered,
      bounced: stats.bounced,
      complained: stats.complained,
      unsubscribed: stats.unsubscribed,
      failed: stats.failed,
      skipped,
      deliveryRate: sent > 0 ? (stats.delivered / sent) * 100 : 0,
      bounceRate: sent > 0 ? (stats.bounced / sent) * 100 : 0,
      lastError: campaign.lastError ?? null,
    };
  },
});

// Shared by `pause`, `resume` and the public API (#33). The caller checks the permission.

export async function pauseEmailCampaign(
  ctx: MutationCtx,
  campaign: Doc<"emailCampaigns">
): Promise<void> {
  if (campaign.status === "sent") throw createError("CONFLICT", "Cannot pause sent campaign");
  await ctx.db.patch(campaign._id, { status: "paused", updatedAt: Date.now() });
}

/** Sends a paused campaign again, or schedules it if its date is still ahead. */
export async function resumeEmailCampaign(
  ctx: MutationCtx,
  campaign: Doc<"emailCampaigns">
): Promise<void> {
  if (campaign.status !== "paused") throw createError("CONFLICT", "Campaign is not paused");

  // A batch stopped between SES and the recording of its result is not sent again (#296)
  await settleInterruptedRecipients(ctx, campaign);
  const scheduledAt =
    campaign.schedule?.type === "scheduled" && !campaign.sentAt
      ? campaign.schedule.scheduledAt
      : undefined;
  const stillScheduled = scheduledAt !== undefined && scheduledAt > Date.now();
  await ctx.db.patch(campaign._id, {
    status: stillScheduled ? "scheduled" : "sending",
    updatedAt: Date.now(),
  });
  await scheduleCampaignSending(ctx, campaign, stillScheduled ? scheduledAt : undefined);
}
