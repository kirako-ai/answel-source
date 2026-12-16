"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { formatLongDate } from "@/lib/formatDate";
import { useAuthOptional } from "@/contexts/AuthContext";
import { useBillingBannerConvex, type BillingBannerStatus } from "./hooks/useBillingBannerConvex";
import { FounderOffer } from "./founder-offer/FounderOffer";
import { founderCurrency, getFounderOfferEndsAt } from "./founder-offer/offer";

export const BILLING_SETTINGS_HREF = "/settings?section=billing";

export type BillingBannerContent = {
  kind:
    | "trial_ended"
    | "payment_failed"
    | "subscription_ended"
    | "payment_retrying"
    | "suspended";
  message: string;
  linkLabel: string;
  href?: string;
};

const SUPPORT_MAILTO = "mailto:support@answel.com";

function deletionSentence(dataDeletionAt: number | null): string {
  return dataDeletionAt === null
    ? ""
    : ` Its data will be deleted on ${formatLongDate(dataDeletionAt)}.`;
}

/**
 * What the app-wide banner says for a billing status, or `null` when there is nothing to show.
 * Read-only after an ended trial, a failed payment or an ended subscription, a reminder during
 * the 7-day failed-payment retry window. The founder offer, for trialing admins, is a banner of
 * its own (FounderOffer).
 */
export function getBillingBannerContent(
  billing: BillingBannerStatus | null | undefined,
  now: number
): BillingBannerContent | null {
  if (billing?.suspended) {
    return {
      kind: "suspended",
      message: "This workspace is suspended. It is read-only and the chat widget is hidden.",
      linkLabel: "Contact support",
      href: SUPPORT_MAILTO,
    };
  }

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
        message: `The last payment failed. Update the payment method before ${formatLongDate(billing.readOnlySince)}, or this workspace becomes read-only and the chat widget is hidden.`,
        linkLabel: "Update payment method",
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
  const userId = useAuthOptional()?.user?._id;
  const now = Date.now();
  const content = getBillingBannerContent(billing, now);
  if (!content) {
    const founderEndsAt = getFounderOfferEndsAt(billing, now);
    if (founderEndsAt === null || !billing || !workspaceId) {
      return null;
    }
    return (
      <FounderOffer
        endsAt={founderEndsAt}
        currency={founderCurrency(billing.currency)}
        trialEndsAt={billing.trialEndsAt ?? null}
        storageKey={`answel:founder-offer:${workspaceId}:${userId ?? "member"}`}
      />
    );
  }

  const readOnly = content.kind !== "payment_retrying";
  return (
    <div
      role={readOnly ? "alert" : "status"}
      data-testid="billing-banner"
      data-kind={content.kind}
      className={
        readOnly
          ? "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-status-snoozed/40 bg-status-snoozed/15 px-4 py-2 text-sm text-foreground"
          : "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-status-snoozed/30 bg-status-snoozed/10 px-4 py-2 text-sm text-foreground"
      }
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-status-snoozed" aria-hidden="true" />
      <span className="flex-1 min-w-0">{content.message}</span>
      {content.href ? (
        <a
          href={content.href}
          className="font-medium underline underline-offset-2 whitespace-nowrap hover:opacity-90"
        >
          {content.linkLabel}
        </a>
      ) : (
        <Link
          href={BILLING_SETTINGS_HREF}
          className="font-medium underline underline-offset-2 whitespace-nowrap hover:opacity-90"
        >
          {content.linkLabel}
        </Link>
      )}
    </div>
  );
}
