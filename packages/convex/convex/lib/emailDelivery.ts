// Pure helpers for campaign and series e-mails (#25, #184): limits, rendering, unsubscribe links.

import type { Doc } from "../_generated/dataModel";

// Campaign and series e-mails included per subscription period and workspace (decided
// 2026-12-11). Beyond them, e-mails come from prepaid packs (#184).
export const EMAILS_INCLUDED_PER_PERIOD = 10_000;
// During the trial without a card, without packs
export const TRIAL_EMAILS_INCLUDED = 500;
// Ceiling per period and workspace, packs included: beyond it, on request to support. Protects
// the SES account quota shared by every workspace and the sending reputation.
export const EMAIL_PERIOD_CAP = 100_000;
// E-mail credits left when the workspace admins get a warning by e-mail
export const EMAIL_LOW_CREDIT_THRESHOLD = 1_000;
// E-mails sent at once per campaign, one batch per second: under the SES sending rate
export const EMAIL_BATCH_SIZE = 10;

export const UNSUBSCRIBE_PATH = "/email/unsubscribe";
export const WORKSPACE_TAG_NAME = "workspace_id";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) {
    return null;
  }
  return email.slice(at + 1).trim().toLowerCase();
}

const DOMAIN_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/\.$/, "");
  return DOMAIN_PATTERN.test(domain) ? domain : null;
}

const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

type SubscriptionTrialFields = Pick<Doc<"workspaceSubscriptions">, "status" | "stripeSubscriptionId">;

/** Trial without a card: no Stripe subscription yet. */
export function isTrialWithoutCard(subscription: SubscriptionTrialFields | null): boolean {
  return Boolean(
    subscription && subscription.status === "trialing" && !subscription.stripeSubscriptionId
  );
}

/** E-mails included each period. Workspaces without billing get the full amount. */
export function includedEmailsPerPeriod(subscription: SubscriptionTrialFields | null): number {
  return isTrialWithoutCard(subscription) ? TRIAL_EMAILS_INCLUDED : EMAILS_INCLUDED_PER_PERIOD;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type VariableSource = {
  name?: string;
  email?: string;
  customAttributes?: Record<string, unknown>;
};

/** Replace {{user.name}}, {{user.email}} and {{user.<attribute>}}, escaping values for HTML. */
export function renderVariables(content: string, visitor: VariableSource, html: boolean): string {
  const escape = html ? escapeHtml : (value: string) => value;
  return content.replace(/\{\{\s*user\.([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    if (key === "name") return escape(visitor.name ?? "");
    if (key === "email") return escape(visitor.email ?? "");
    const value = visitor.customAttributes?.[key];
    return escape(value === undefined || value === null ? "" : String(value));
  });
}

export function buildUnsubscribeUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/$/, "")}${UNSUBSCRIBE_PATH}?token=${encodeURIComponent(token)}`;
}

/** Body of a campaign or series e-mail, with the unsubscribe footer. */
export function buildEmailHtml(args: {
  bodyHtml: string;
  workspaceName: string;
  unsubscribeUrl: string;
  previewText?: string;
}): string {
  const preview = args.previewText
    ? `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(args.previewText)}</div>`
    : "";
  const footer =
    `<p style="margin:32px 0 0;font-size:12px;line-height:1.5;color:#888;">` +
    `You received this e-mail from ${escapeHtml(args.workspaceName)}. ` +
    `<a href="${escapeHtml(args.unsubscribeUrl)}" style="color:#888;">Unsubscribe</a></p>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${preview}${args.bodyHtml}${footer}</body></html>`;
}

/** Headers for one-click unsubscribe (RFC 8058), required by Gmail and Yahoo for bulk senders. */
export function unsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${unsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function formatFrom(fromName: string, fromEmail: string): string {
  const name = fromName.replace(/["\\<>\r\n]/g, "").trim();
  if (!name) {
    return fromEmail;
  }
  // SES needs non-ASCII display names in MIME encoded-word form
  if (/[^\x20-\x7e]/.test(name)) {
    const bytes = new TextEncoder().encode(name);
    return `=?UTF-8?B?${btoa(String.fromCharCode(...bytes))}?= <${fromEmail}>`;
  }
  return `"${name}" <${fromEmail}>`;
}

export function generateContactToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `eut_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export const CONTACT_TOKEN_PATTERN = /^eut_[a-f0-9]{48}$/;

/** Workspace id from e-mail tags (SES events give `{ name: [value] }`). */
export function workspaceIdFromTags(tags: unknown): string | null {
  if (!tags || typeof tags !== "object" || Array.isArray(tags)) {
    return null;
  }
  const value = (tags as Record<string, unknown>)[WORKSPACE_TAG_NAME];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : null;
}

/** Minimal HTML page of the unsubscribe link: a confirm button (GET), then the result (POST). */
export function renderUnsubscribePage(
  state:
    | { kind: "confirm"; workspaceName: string; actionUrl: string }
    | { kind: "done"; workspaceName: string }
    | { kind: "invalid" }
): string {
  let body: string;
  if (state.kind === "confirm") {
    body =
      `<h1>Unsubscribe</h1><p>Stop receiving e-mails from ${escapeHtml(state.workspaceName)}?</p>` +
      `<form method="post" action="${escapeHtml(state.actionUrl)}"><button type="submit">Unsubscribe</button></form>`;
  } else if (state.kind === "done") {
    body = `<h1>You are unsubscribed</h1><p>You will no longer receive e-mails from ${escapeHtml(state.workspaceName)}.</p>`;
  } else {
    body = `<h1>Link not valid</h1><p>This unsubscribe link is not valid.</p>`;
  }
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">` +
    `<title>Unsubscribe</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;` +
    `max-width:480px;margin:80px auto;padding:0 20px;color:#111;line-height:1.5}` +
    `button{background:#111;color:#fff;border:0;border-radius:6px;padding:10px 20px;font-size:15px;cursor:pointer}</style>` +
    `</head><body>${body}</body></html>`
  );
}
