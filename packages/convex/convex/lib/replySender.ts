// Sender address of the inbox replies (#173). A reply leaves from one of two addresses only:
// - the workspace address on the answel receiving subdomain (the one that receives the inbound
//   e-mails), sent through Resend;
// - an address on a domain the workspace verified (#25), sent through Amazon SES like the
//   campaigns, because that domain is an SES identity.
// Any other address is refused, when the setting is saved and again at send time.

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { createError } from "../utils/errors";
import { emailDomain, isValidEmail } from "./emailDelivery";

/** Subdomain whose MX points to Resend: it receives the inbound e-mails of every workspace. */
export const INBOUND_EMAIL_DOMAIN = "mail.answel.com";

export type ReplySender = {
  provider: "resend" | "ses";
  fromEmail: string;
};

/** Address of the workspace on the receiving subdomain, also the default reply address. */
export function workspaceForwardingAddress(workspaceId: Id<"workspaces">): string {
  return `inbox-${workspaceId.toString().slice(-8)}@${INBOUND_EMAIL_DOMAIN}`;
}

export async function listVerifiedSendingDomains(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<string[]> {
  const domains = await ctx.db
    .query("emailSendingDomains")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  return domains
    .filter((domain) => domain.status === "verified")
    .map((domain) => domain.domain)
    .sort();
}

/**
 * Checks a reply address and returns how to send from it. An empty address means the default
 * one. Throws when the address is neither the workspace address nor on a verified domain.
 */
export async function resolveReplySender(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  forwardingAddress: string,
  fromEmail: string | undefined
): Promise<ReplySender> {
  const address = fromEmail?.trim().toLowerCase();
  if (!address || address === forwardingAddress.toLowerCase()) {
    return { provider: "resend", fromEmail: forwardingAddress };
  }
  const domain = emailDomain(address);
  if (!isValidEmail(address) || !domain) {
    throw createError("INVALID_INPUT", "Enter a valid sender address.");
  }
  const verifiedDomains = await listVerifiedSendingDomains(ctx, workspaceId);
  if (!verifiedDomains.includes(domain)) {
    throw createError(
      "INVALID_INPUT",
      `Replies can only be sent from ${forwardingAddress} or from an address on a verified domain of this workspace. Add and verify ${domain} in the email domains first.`
    );
  }
  return { provider: "ses", fromEmail: address };
}

/** Normalizes the address to store: nothing when it is the default address. */
export async function normalizeReplyAddress(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  config: Pick<Doc<"emailConfigs">, "forwardingAddress"> | null,
  fromEmail: string | undefined
): Promise<string | undefined> {
  const forwardingAddress = config?.forwardingAddress ?? workspaceForwardingAddress(workspaceId);
  const sender = await resolveReplySender(ctx, workspaceId, forwardingAddress, fromEmail);
  return sender.provider === "resend" ? undefined : sender.fromEmail;
}
