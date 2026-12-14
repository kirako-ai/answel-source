"use client";

import Link from "next/link";
import { AlertTriangle, Sparkles } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useBillingBannerConvex, type BillingBannerStatus } from "./hooks/useBillingBannerConvex";

export const BILLING_SETTINGS_HREF = "/settings?section=billing";

export type BillingBannerContent = {
  kind:
    | "trial_ended"
    | "payment_failed"
    | "subscription_ended"
    | "payment_retrying"
    | "trial_founder_promo";
  message: string;
  linkLabel: string;
};

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatUtcInclusiveDeadline(exclusiveEndsAt: number): string {
  return new Date(exclusiveEndsAt - 1).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function deletionSentence(dataDeletionAt: number | null): string {
  return dataDeletionAt === null
    ? ""
    : ` Its data will be deleted on ${formatDate(dataDeletionAt)}.`;
}

/**
 * What the app-wide banner says for a billing status, or `null` when there is nothing to show.
 * Read-only after an ended trial, a failed payment or an ended subscription, a reminder during
 * the 7-day failed-payment retry window, and a Founder-price notice for trialing admins while
 * the launch offer is open.
 */
export function getBillingBannerContent(
  billing: BillingBannerStatus | null | undefined,
  now: number
): BillingBannerContent | null {
  if (!billing || !billing.enforced) {
    return null;
  }

  if (billing.access === "full") {
    if (
      billing.status === "past_due" &&
      billing.readOnlySince !== null &&
      now < billing.readOnlySince
    ) {
      return {
        kind: "payment_retrying",
        message: `The last payment failed. Update the payment method before ${formatDate(billing.readOnlySince)}, or this workspace becomes read-only and the chat widget is hidden.`,
        linkLabel: "Update payment method",
      };
    }

    if (
      billing.status === "trialing" &&
      billing.canManage &&
      billing.founder?.atCheckout &&
      billing.founder.endsAt !== null &&
      now < billing.founder.endsAt
    ) {
      const deadline = formatUtcInclusiveDeadline(billing.founder.endsAt);
      return {
        kind: "trial_founder_promo",
        message: `Founder price ($19/mo instead of $29) ends ${deadline} — subscribe before then to lock it in ($0 charged until your free trial ends).`,
        linkLabel: "Lock Founder price",
      };
    }

    return null;
  }

  const deletion = deletionSentence(billing.dataDeletionAt);
  switch (billing.status) {
    case "past_due":
      return {
        kind: "payment_failed",
        message: `The last payment failed. This workspace is read-only and the chat widget is hidden.${deletion}`,
        linkLabel: "Update payment method",
      };
    case "canceled":
      return {
        kind: "subscription_ended",
        message: `The subscription has ended. This workspace is read-only and the chat widget is hidden.${deletion}`,
        linkLabel: "Subscribe",
      };
    default:
      return {
        kind: "trial_ended",
        message: `The free trial has ended. This workspace is read-only and the chat widget is hidden.${deletion}`,
        linkLabel: "Subscribe",
      };
  }
}

export function BillingBanner({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces"> | null;
}): React.JSX.Element | null {
  const billing = useBillingBannerConvex(workspaceId);
  const content = getBillingBannerContent(billing, Date.now());
  if (!content) {
    return null;
  }

  const isPromo = content.kind === "trial_founder_promo";
  const readOnly = content.kind !== "payment_retrying" && !isPromo;
  return (
    <div
      role={readOnly ? "alert" : "status"}
      data-testid="billing-banner"
      data-kind={content.kind}
      className={
        isPromo
          ? "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-primary/25 bg-primary/10 px-4 py-2 text-sm text-foreground"
          : readOnly
            ? "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-status-snoozed/40 bg-status-snoozed/15 px-4 py-2 text-sm text-foreground"
            : "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-status-snoozed/30 bg-status-snoozed/10 px-4 py-2 text-sm text-foreground"
      }
    >
      {isPromo ? (
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <AlertTriangle className="h-4 w-4 shrink-0 text-status-snoozed" aria-hidden="true" />
      )}
      <span className="flex-1 min-w-0">{content.message}</span>
      <Link
        href={BILLING_SETTINGS_HREF}
        className={
          isPromo
            ? "font-medium text-primary underline underline-offset-2 whitespace-nowrap hover:opacity-90"
            : "font-medium underline underline-offset-2 whitespace-nowrap hover:opacity-90"
        }
      >
        {content.linkLabel}
      </Link>
    </div>
  );
}
