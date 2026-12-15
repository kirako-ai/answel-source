import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { sendEmail } from "../email";
import { DAY_MS, MIN_CHECKOUT_TRIAL_MS } from "./access";
import {
  FOUNDER_OFFER_ENDS_AT,
  PLAN_PRICES,
  billingSettingsUrl,
  getWebAppBaseUrl,
} from "./config";
import type { ReminderContext, TrialEndingContext } from "./subscriptions";
import { AI_LOW_CREDIT_THRESHOLD, AI_RESPONSES_INCLUDED_PER_PERIOD } from "./aiUsage";
import { EMAIL_LOW_CREDIT_THRESHOLD, EMAILS_INCLUDED_PER_PERIOD } from "../lib/emailDelivery";
import {
  formatEmailDate,
  formatEmailDateTime,
  renderMemberEmail,
  type EmailBlock,
  type RenderedEmail,
} from "../lib/emailLayout";

type ReminderKind = "first" | "second";

const billingFooter = (workspaceName: string) =>
  `Billing e-mail for the owner and admins of ${workspaceName}.`;

export function buildReminderEmail(
  kind: ReminderKind,
  workspaceName: string,
  dataDeletionAt: number | null,
  billingUrl: string
): RenderedEmail {
  const deletionLine = dataDeletionAt
    ? `Its data will be deleted on ${formatEmailDate(dataDeletionAt)} unless you subscribe before then.`
    : "Its data will be deleted 90 days after it became read-only unless you subscribe.";
  const first = kind === "first";
  return renderMemberEmail({
    subject: first
      ? `Your answel workspace "${workspaceName}" is now read-only`
      : `Your answel workspace "${workspaceName}" will be deleted in 30 days`,
    preheader: first
      ? `${workspaceName} is read-only and its chat widget is hidden. Subscribe to restore it.`
      : `${workspaceName} is still read-only. Subscribe to keep its data.`,
    label: "Billing",
    title: first ? "Your workspace is now read-only" : "Your workspace will be deleted in 30 days",
    blocks: [
      {
        type: "paragraph",
        content: [
          { strong: workspaceName },
          first
            ? " is now read-only and its chat widget is hidden from your site."
            : " is still read-only and its chat widget is hidden from your site.",
        ],
      },
      { type: "paragraph", content: deletionLine },
      { type: "button", label: "Subscribe", url: billingUrl },
    ],
    footer: [billingFooter(workspaceName)],
  });
}

export const sendReadOnlyReminder = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    kind: v.union(v.literal("first"), v.literal("second")),
  },
  handler: async (ctx, args): Promise<{ sent: number }> => {
    const context: ReminderContext | null = await ctx.runQuery(
      internal.billing.subscriptions.getReminderContext,
      { workspaceId: args.workspaceId }
    );
    // The workspace may have paid since the reminder was scheduled
    if (!context || !context.stillReadOnly) {
      return { sent: 0 };
    }
    const baseUrl = getWebAppBaseUrl();
    if (!baseUrl) {
      console.error("[billing] ANSWEL_WEB_APP_URL is not set: reminder e-mail not sent");
      return { sent: 0 };
    }
    const email = buildReminderEmail(
      args.kind,
      context.workspaceName,
      context.dataDeletionAt,
      billingSettingsUrl(baseUrl)
    );
    let sent = 0;
    for (const recipient of context.recipients) {
      const result = await sendEmail(recipient, email);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});

type AIUsageAlertKind = "low" | "exhausted";

export function buildAIUsageAlertEmail(
  kind: AIUsageAlertKind,
  workspaceName: string,
  lowThreshold: number,
  settingsUrl: string
): RenderedEmail {
  const low = kind === "low";
  const included = AI_RESPONSES_INCLUDED_PER_PERIOD.toLocaleString("en-US");
  return renderMemberEmail({
    subject: low
      ? `${lowThreshold} AI replies left for "${workspaceName}"`
      : `The AI agent of "${workspaceName}" has no replies left`,
    preheader: low
      ? `After ${lowThreshold} more replies, new conversations go to your team.`
      : "New conversations now go to your team. A prepaid pack keeps the AI answering.",
    label: "AI agent",
    title: low ? `${lowThreshold} AI replies left` : "Your AI agent has no replies left",
    blocks: [
      {
        type: "paragraph",
        content: low
          ? [
              "The AI agent of ",
              { strong: workspaceName },
              ` has ${lowThreshold} replies left. After that, new conversations go to your team.`,
            ]
          : [
              "The AI agent of ",
              { strong: workspaceName },
              " has used all its replies. New conversations now go to your team.",
            ],
      },
      {
        type: "paragraph",
        content: `${included} replies are included each month. A prepaid pack keeps the AI answering, valid 12 months.`,
      },
      { type: "button", label: "Buy AI replies", url: settingsUrl },
    ],
    footer: [billingFooter(workspaceName)],
  });
}

/** Tell the workspace admins that AI replies run low or ran out (#49). */
export const sendAIUsageAlert = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    kind: v.union(v.literal("low"), v.literal("exhausted")),
  },
  handler: async (ctx, args): Promise<{ sent: number }> => {
    const context: ReminderContext | null = await ctx.runQuery(
      internal.billing.subscriptions.getReminderContext,
      { workspaceId: args.workspaceId }
    );
    const baseUrl = getWebAppBaseUrl();
    if (!context || !baseUrl) {
      return { sent: 0 };
    }
    const email = buildAIUsageAlertEmail(
      args.kind,
      context.workspaceName,
      AI_LOW_CREDIT_THRESHOLD,
      `${baseUrl}/ai-agent?tab=support`
    );
    let sent = 0;
    for (const recipient of context.recipients) {
      const result = await sendEmail(recipient, email);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});

type EmailUsageAlertKind = "low" | "exhausted";

export function buildEmailUsageAlertEmail(
  kind: EmailUsageAlertKind,
  workspaceName: string,
  lowThreshold: number,
  settingsUrl: string
): RenderedEmail {
  const low = kind === "low";
  const threshold = lowThreshold.toLocaleString("en-US");
  const included = EMAILS_INCLUDED_PER_PERIOD.toLocaleString("en-US");
  return renderMemberEmail({
    subject: low
      ? `${threshold} e-mails left for "${workspaceName}"`
      : `"${workspaceName}" has no e-mails left`,
    preheader: low
      ? `${threshold} campaign and series e-mails left.`
      : "New campaigns are refused and series e-mails are not sent.",
    label: "Campaigns",
    title: low ? `${threshold} e-mails left` : "No campaign e-mails left",
    blocks: [
      {
        type: "paragraph",
        content: low
          ? [
              { strong: workspaceName },
              ` has ${threshold} campaign and series e-mails left. After that, campaigns that do not fit are refused and series e-mails are not sent.`,
            ]
          : [
              { strong: workspaceName },
              " has used all its campaign and series e-mails. New campaigns are refused and series e-mails are not sent.",
            ],
      },
      {
        type: "paragraph",
        content: `${included} e-mails are included each month. A prepaid pack keeps them going, valid 12 months.`,
      },
      { type: "button", label: "Buy e-mails", url: settingsUrl },
    ],
    footer: [billingFooter(workspaceName)],
  });
}

/** Tell the workspace admins that campaign and series e-mails run low or ran out (#184). */
export const sendEmailUsageAlert = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    kind: v.union(v.literal("low"), v.literal("exhausted")),
  },
  handler: async (ctx, args): Promise<{ sent: number }> => {
    const context: ReminderContext | null = await ctx.runQuery(
      internal.billing.subscriptions.getReminderContext,
      { workspaceId: args.workspaceId }
    );
    const baseUrl = getWebAppBaseUrl();
    if (!context || !baseUrl) {
      return { sent: 0 };
    }
    const email = buildEmailUsageAlertEmail(
      args.kind,
      context.workspaceName,
      EMAIL_LOW_CREDIT_THRESHOLD,
      `${baseUrl}/settings?section=email-domains`
    );
    let sent = 0;
    for (const recipient of context.recipients) {
      const result = await sendEmail(recipient, email);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});

function trialEndsIn(trialEndsAt: number, now: number): string {
  const days = Math.max(1, Math.ceil((trialEndsAt - now) / DAY_MS));
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

/** "Your trial ends in 3 days" (#391): read-only consequence, founder price, Subscribe. */
export function buildTrialEndingEmail(args: {
  workspaceName: string;
  trialEndsAt: number;
  founderAtCheckout: boolean;
  billingUrl: string;
  now: number;
}): RenderedEmail {
  const endsIn = trialEndsIn(args.trialEndsAt, args.now);
  const endDate = formatEmailDate(args.trialEndsAt);
  const weekday = new Date(args.trialEndsAt).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  // Last instant of the founder window: December 31, 2026, 23:59 UTC
  const founderDeadline = formatEmailDate(FOUNDER_OFFER_ENDS_AT - 1);
  const { standard, founder } = PLAN_PRICES;
  // Subscribing keeps the remaining trial days while Stripe still accepts them
  const freeUntilEndIfBefore = args.trialEndsAt - MIN_CHECKOUT_TRIAL_MS;

  const blocks: EmailBlock[] = [
    {
      type: "paragraph",
      content: [
        "The free trial of ",
        { strong: args.workspaceName },
        ` ends on ${weekday}, ${endDate}. After that, the workspace becomes read-only and the chat widget is hidden from your site.`,
      ],
    },
    {
      type: "facts",
      rows: [
        { label: "Workspace", value: args.workspaceName },
        { label: "Trial ends", value: endDate },
        ...(args.founderAtCheckout
          ? [
              {
                label: "Founder price",
                value: `${founder.month} / month excl. taxes`,
                was: String(standard.month),
              },
              { label: "Subscribe by", value: `${founderDeadline}, 23:59 UTC` },
            ]
          : [{ label: "Price", value: `${standard.month} / month excl. taxes` }]),
      ],
    },
  ];
  if (args.founderAtCheckout) {
    blocks.push({
      type: "paragraph",
      content: [
        "Subscribe by ",
        { strong: founderDeadline },
        ` and the founder price, ${founder.month} instead of ${standard.month} per month (or ${founder.year} instead of ${standard.year} per year), stays yours for as long as the subscription is active.`,
      ],
    });
  }
  blocks.push({ type: "button", label: "Subscribe", url: args.billingUrl });
  if (freeUntilEndIfBefore > args.now) {
    blocks.push({
      type: "paragraph",
      tone: "faint",
      content: `Subscribe before ${formatEmailDateTime(freeUntilEndIfBefore)} and the rest of your trial is kept: nothing is charged before ${endDate}. Cancel in one click from Settings.`,
    });
  }

  return renderMemberEmail({
    subject: `Your answel trial ends ${endsIn}`,
    preheader: args.founderAtCheckout
      ? `${args.workspaceName} becomes read-only on ${endDate}. Subscribe by ${founderDeadline} to keep the founder price.`
      : `${args.workspaceName} becomes read-only on ${endDate}. Subscribe to keep it running.`,
    label: "Billing",
    title: `Your trial ends ${endsIn}`,
    blocks,
    footer: [billingFooter(args.workspaceName)],
  });
}

/** Sent once per trial by the billing lifecycle, 3 days before its end (#391). */
export const sendTrialEndingReminder = internalAction({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ sent: number }> => {
    const context: TrialEndingContext | null = await ctx.runQuery(
      internal.billing.subscriptions.getTrialEndingContext,
      { workspaceId: args.workspaceId }
    );
    // The workspace may have subscribed since the e-mail was scheduled
    if (!context || !context.stillTrialing) {
      return { sent: 0 };
    }
    const baseUrl = getWebAppBaseUrl();
    if (!baseUrl) {
      console.error("[billing] ANSWEL_WEB_APP_URL is not set: trial ending e-mail not sent");
      return { sent: 0 };
    }
    const email = buildTrialEndingEmail({
      workspaceName: context.workspaceName,
      trialEndsAt: context.trialEndsAt,
      founderAtCheckout: context.founderAtCheckout,
      billingUrl: billingSettingsUrl(baseUrl),
      now: Date.now(),
    });
    let sent = 0;
    for (const recipient of context.recipients) {
      const result = await sendEmail(recipient, email);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});
