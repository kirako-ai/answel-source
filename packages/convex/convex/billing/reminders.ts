import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { sendEmail } from "../email";
import { billingSettingsUrl, getWebAppBaseUrl } from "./config";
import type { ReminderContext } from "./subscriptions";
import { AI_LOW_CREDIT_THRESHOLD } from "./aiUsage";
import { EMAIL_LOW_CREDIT_THRESHOLD } from "../lib/emailDelivery";

type ReminderKind = "first" | "second";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

// Draft texts, to be validated by Gauthier (see the pull request).
export function buildReminderEmail(
  kind: ReminderKind,
  workspaceName: string,
  dataDeletionAt: number | null,
  billingUrl: string
): { subject: string; html: string } {
  const name = escapeHtml(workspaceName);
  const deletionLine = dataDeletionAt
    ? `Its data will be deleted on ${formatDate(dataDeletionAt)} unless you subscribe before then.`
    : "Its data will be deleted 90 days after it became read-only unless you subscribe.";
  const subject =
    kind === "first"
      ? `Your answel workspace "${workspaceName}" is now read-only`
      : `Your answel workspace "${workspaceName}" will be deleted in 30 days`;
  const intro =
    kind === "first"
      ? `<strong>${name}</strong> is now read-only and its chat widget is hidden from your site.`
      : `<strong>${name}</strong> is still read-only.`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px 20px; background-color: #f5f5f5;">
        <div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 8px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 16px; color: #555; line-height: 1.5;">${intro}</p>
          <p style="margin: 0 0 24px; color: #555; line-height: 1.5;">${escapeHtml(deletionLine)}</p>
          <a href="${escapeHtml(billingUrl)}" style="display: inline-block; background: #111; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500;">
            Subscribe
          </a>
        </div>
      </body>
    </html>
  `;
  return { subject, html };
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
      const result = await sendEmail(recipient, email.subject, email.html);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});

type AIUsageAlertKind = "low" | "exhausted";

// Draft texts, to be validated by Gauthier (see the pull request).
export function buildAIUsageAlertEmail(
  kind: AIUsageAlertKind,
  workspaceName: string,
  lowThreshold: number,
  settingsUrl: string
): { subject: string; html: string } {
  const name = escapeHtml(workspaceName);
  const subject =
    kind === "low"
      ? `${lowThreshold} AI replies left for "${workspaceName}"`
      : `The AI agent of "${workspaceName}" has no replies left`;
  const intro =
    kind === "low"
      ? `The AI agent of <strong>${name}</strong> has ${lowThreshold} replies left. After that, new conversations go to your team.`
      : `The AI agent of <strong>${name}</strong> has used all its replies. New conversations now go to your team.`;
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px 20px; background-color: #f5f5f5;">
        <div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 8px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 16px; color: #555; line-height: 1.5;">${intro}</p>
          <p style="margin: 0 0 24px; color: #555; line-height: 1.5;">500 replies are included each month. A prepaid pack keeps the AI answering, valid 12 months.</p>
          <a href="${escapeHtml(settingsUrl)}" style="display: inline-block; background: #111; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500;">
            Buy AI replies
          </a>
        </div>
      </body>
    </html>
  `;
  return { subject, html };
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
      `${baseUrl}/settings?section=ai-agent`
    );
    let sent = 0;
    for (const recipient of context.recipients) {
      const result = await sendEmail(recipient, email.subject, email.html);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});

type EmailUsageAlertKind = "low" | "exhausted";

// Draft texts, to be validated by Gauthier (see the pull request).
export function buildEmailUsageAlertEmail(
  kind: EmailUsageAlertKind,
  workspaceName: string,
  lowThreshold: number,
  settingsUrl: string
): { subject: string; html: string } {
  const name = escapeHtml(workspaceName);
  const threshold = lowThreshold.toLocaleString("en-US");
  const subject =
    kind === "low"
      ? `${threshold} e-mails left for "${workspaceName}"`
      : `"${workspaceName}" has no e-mails left`;
  const intro =
    kind === "low"
      ? `<strong>${name}</strong> has ${threshold} campaign and series e-mails left. After that, campaigns that do not fit are refused and series e-mails are not sent.`
      : `<strong>${name}</strong> has used all its campaign and series e-mails. New campaigns are refused and series e-mails are not sent.`;
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px 20px; background-color: #f5f5f5;">
        <div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 8px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 16px; color: #555; line-height: 1.5;">${intro}</p>
          <p style="margin: 0 0 24px; color: #555; line-height: 1.5;">10,000 e-mails are included each month. A prepaid pack keeps them going, valid 12 months.</p>
          <a href="${escapeHtml(settingsUrl)}" style="display: inline-block; background: #111; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500;">
            Buy e-mails
          </a>
        </div>
      </body>
    </html>
  `;
  return { subject, html };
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
      const result = await sendEmail(recipient, email.subject, email.html);
      if (result.success) {
        sent += 1;
      }
    }
    return { sent };
  },
});
