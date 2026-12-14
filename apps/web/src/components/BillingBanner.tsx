"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useBillingBannerConvex, type BillingBannerStatus } from "./hooks/useBillingBannerConvex";

export const BILLING_SETTINGS_HREF = "/settings?section=billing";

export type BillingBannerContent = {
  kind: "trial_ended" | "payment_failed" | "subscription_ended" | "payment_retrying";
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

function deletionSentence(dataDeletionAt: number | null): string {
  return dataDeletionAt === null
    ? ""
    : ` Its data will be deleted on ${formatDate(dataDeletionAt)}.`;
}

/**
 * What the app-wide banner says for a billing status, or `null` when there is nothing to show.
 * Read-only after an ended trial, a failed payment or an ended subscription, and a reminder
 * during the 7 days Stripe retries a failed payment.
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

  const readOnly = content.kind !== "payment_retrying";
  return (
    <div
      role={readOnly ? "alert" : "status"}
      data-testid="billing-banner"
      data-kind={content.kind}
      className={
        readOnly
          ? "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-100 px-4 py-2 text-sm text-amber-900"
          : "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"
      }
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">{content.message}</span>
      <Link
        href={BILLING_SETTINGS_HREF}
        className="font-medium underline underline-offset-2 whitespace-nowrap"
      >
        {content.linkLabel}
      </Link>
    </div>
  );
}
