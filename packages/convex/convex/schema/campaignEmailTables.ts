import { defineTable } from "convex/server";
import { v } from "convex/values";
import { audienceRulesOrSegmentValidator } from "../validators";

export const campaignEmailTables = {
  emailCampaigns: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    subject: v.string(),
    previewText: v.optional(v.string()),
    content: v.string(),
    // Language of the campaign footer & unsubscribe link; omitted means auto-detect from content
    language: v.optional(
      v.union(v.literal("en"), v.literal("fr"), v.literal("es"), v.literal("de"))
    ),
    templateId: v.optional(v.id("emailTemplates")),
    senderId: v.optional(v.id("users")),
    audienceRules: v.optional(audienceRulesOrSegmentValidator),
    targeting: v.optional(audienceRulesOrSegmentValidator),
    schedule: v.optional(
      v.object({
        type: v.union(v.literal("immediate"), v.literal("scheduled")),
        scheduledAt: v.optional(v.number()),
        timezone: v.optional(v.string()),
      })
    ),
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("paused")
    ),
    stats: v.optional(
      v.object({
        pending: v.number(),
        sent: v.number(),
        delivered: v.number(),
        opened: v.number(),
        clicked: v.number(),
        bounced: v.number(),
        unsubscribed: v.number(),
        complained: v.optional(v.number()),
        failed: v.optional(v.number()),
      })
    ),
    recipientCount: v.optional(v.number()),
    // Audience being built page by page (#287): the campaign stays a draft until it is complete
    // and fits the e-mails left. Cursor over the workspace visitors, recipients kept so far,
    // and the time of the last page (a build that stalls is taken up again by "send").
    audienceBuild: v.optional(
      v.object({
        cursor: v.union(v.string(), v.null()),
        count: v.number(),
        updatedAt: v.number(),
      })
    ),
    sentAt: v.optional(v.number()),
    // Incremented each time sending is (re)scheduled: an older run stops by itself
    sendRun: v.optional(v.number()),
    // Why sending stopped (missing sender, e-mail service not configured...)
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_status", ["workspaceId", "status"])
    // Platform admin alerts (#416): campaigns sent recently, across workspaces
    .index("by_status_and_sent_at", ["status", "sentAt"]),

  emailTemplates: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    subject: v.optional(v.string()),
    html: v.string(),
    variables: v.optional(v.array(v.string())),
    category: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  emailCampaignRecipients: defineTable({
    campaignId: v.id("emailCampaigns"),
    visitorId: v.id("visitors"),
    email: v.string(),
    // Normalized address: one recipient per address in a campaign, whichever page it comes from
    emailKey: v.optional(v.string()),
    trackingToken: v.string(),
    status: v.union(
      v.literal("pending"),
      // Claimed by a batch and handed to SES, result not recorded yet (`sendingAt`). Never
      // picked again as pending: after an interruption it is settled, not resent (#296).
      v.literal("sending"),
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("opened"),
      v.literal("clicked"),
      v.literal("bounced"),
      v.literal("unsubscribed"),
      v.literal("complained"),
      v.literal("failed"),
      // Suppressed address, or no e-mail credit left: not sent
      v.literal("skipped")
    ),
    // SES message id, to match delivery events
    messageId: v.optional(v.string()),
    error: v.optional(v.string()),
    sendingAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    openedAt: v.optional(v.number()),
    clickedAt: v.optional(v.number()),
    trackingEventCount: v.optional(v.number()),
    lastTrackingEventAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_campaign", ["campaignId"])
    .index("by_visitor", ["visitorId"])
    .index("by_campaign_status", ["campaignId", "status"])
    .index("by_campaign_email_key", ["campaignId", "emailKey"])
    .index("by_tracking_token", ["trackingToken"])
    .index("by_message_id", ["messageId"]),

  // Customer domains, SES identities of the workspace's tenant, required to send campaigns (#25)
  emailSendingDomains: defineTable({
    workspaceId: v.id("workspaces"),
    domain: v.string(),
    status: v.union(
      v.literal("not_started"),
      v.literal("pending"),
      v.literal("verified"),
      v.literal("failed"),
      v.literal("temporary_failure")
    ),
    // DNS records to publish (DKIM, DMARC)
    records: v.array(
      v.object({
        record: v.string(),
        type: v.string(),
        name: v.string(),
        value: v.string(),
        ttl: v.optional(v.string()),
        priority: v.optional(v.number()),
        status: v.string(),
      })
    ),
    lastCheckedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_domain", ["domain"]),

  // Sender of the campaigns and series of a workspace, on one of its verified domains
  emailSenders: defineTable({
    workspaceId: v.id("workspaces"),
    fromName: v.string(),
    fromEmail: v.string(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  // Addresses that receive no more campaign or series e-mail from a workspace
  emailSuppressions: defineTable({
    workspaceId: v.id("workspaces"),
    // Lower-cased address
    email: v.string(),
    reason: v.union(v.literal("unsubscribed"), v.literal("bounced"), v.literal("complained")),
    createdAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_email", ["workspaceId", "email"]),

  // One stable unsubscribe token per address and workspace, used in every e-mail
  emailContactTokens: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(),
    token: v.string(),
    createdAt: v.number(),
  })
    .index("by_workspace_email", ["workspaceId", "email"])
    .index("by_token", ["token"]),

  // Legacy: e-mails sent per calendar month, replaced by `emailUsagePeriods` (#184). No longer
  // written; kept so existing documents still match the schema.
  emailSendUsage: defineTable({
    workspaceId: v.id("workspaces"),
    // "YYYY-MM"
    month: v.string(),
    count: v.number(),
  }).index("by_workspace_month", ["workspaceId", "month"]),

  // Campaign and series e-mails counted per subscription period, like AI replies (#184)
  emailUsagePeriods: defineTable({
    workspaceId: v.id("workspaces"),
    periodStart: v.number(),
    periodEnd: v.number(),
    count: v.number(),
    // Alerts already sent to the admins this period, cleared when a pack is bought
    lowCreditAlertSent: v.optional(v.boolean()),
    exhaustedAlertSent: v.optional(v.boolean()),
    updatedAt: v.number(),
  })
    .index("by_workspace_and_period_start", ["workspaceId", "periodStart"])
    // Platform admin alerts (#416): the periods running now, across workspaces
    .index("by_period_end", ["periodEnd"]),

  // Prepaid packs of e-mails used beyond the included ones (#184)
  emailCreditPacks: defineTable({
    workspaceId: v.id("workspaces"),
    packKey: v.string(),
    emails: v.number(),
    remaining: v.number(),
    purchasedAt: v.number(),
    expiresAt: v.number(),
    stripeCheckoutSessionId: v.string(),
  })
    .index("by_workspace_and_expires_at", ["workspaceId", "expiresAt"])
    .index("by_stripe_checkout_session_id", ["stripeCheckoutSessionId"]),
};
