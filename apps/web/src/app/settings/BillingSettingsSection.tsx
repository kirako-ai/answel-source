"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card } from "@answel/ui";
import { CreditCard } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import {
  useBillingSettingsSectionConvex,
  type BillingInterval,
  type BillingStatus,
} from "./hooks/useSettingsSectionsConvex";

const DAY_MS = 24 * 60 * 60 * 1000;

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function describeStatus(billing: BillingStatus, now: number): string {
  switch (billing.status) {
    case "trialing": {
      if (billing.trialEndsAt === null) {
        return "Free trial.";
      }
      const daysLeft = Math.max(0, Math.ceil((billing.trialEndsAt - now) / DAY_MS));
      return `Free trial: ${daysLeft} day${daysLeft === 1 ? "" : "s"} left, ends on ${formatDate(billing.trialEndsAt)}.`;
    }
    case "active": {
      const plan = billing.billingInterval === "year" ? "yearly" : "monthly";
      if (billing.currentPeriodEnd === null) {
        return `Subscribed (${plan}).`;
      }
      return billing.cancelAtPeriodEnd
        ? `Subscribed (${plan}). Ends on ${formatDate(billing.currentPeriodEnd)}.`
        : `Subscribed (${plan}). Renews on ${formatDate(billing.currentPeriodEnd)}.`;
    }
    case "past_due":
      if (billing.access === "full" && billing.readOnlySince !== null) {
        return `The last payment failed and Stripe will retry it. Update the payment method before ${formatDate(billing.readOnlySince)}, or the workspace becomes read-only and the chat widget is hidden.`;
      }
      return "The last payment failed. The workspace is read-only and the chat widget is hidden until the payment method is updated.";
    case "trial_expired":
      return "The free trial has ended. The workspace is read-only and the chat widget is hidden.";
    case "canceled":
      return "The subscription has ended. The workspace is read-only and the chat widget is hidden.";
    default:
      return "No subscription.";
  }
}

function describeSeats(billing: BillingStatus): string {
  const { members, included, paid } = billing.seats;
  const memberText = `${members} member${members === 1 ? "" : "s"}`;
  if (paid === 0) {
    return `${memberText}, within the ${included} included seats.`;
  }
  return `${memberText}: ${included} included seats and ${paid} paid seat${paid === 1 ? "" : "s"}.`;
}

const OTHER_COUNTRY = "OTHER";

export function countryOptions(euroCountries: readonly string[]): Array<{ value: string; label: string }> {
  const names =
    typeof Intl.DisplayNames === "function"
      ? new Intl.DisplayNames(["en"], { type: "region" })
      : null;
  const european = euroCountries
    .map((code) => ({ value: code, label: names?.of(code) ?? code }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...european, { value: OTHER_COUNTRY, label: "Another country (outside Europe)" }];
}

export function BillingSettingsSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { billingStatus, createCheckoutSession, createPortalSession } =
    useBillingSettingsSectionConvex(workspaceId);
  const searchParams = useSearchParams();
  const checkoutResult = searchParams.get("checkout");
  const [pendingAction, setPendingAction] = useState<BillingInterval | "portal" | null>(null);
  const [billingCountry, setBillingCountry] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!workspaceId) {
    return null;
  }

  const redirectTo = async (
    action: BillingInterval | "portal",
    open: () => Promise<{ url: string }>
  ) => {
    setPendingAction(action);
    setError(null);
    try {
      const { url } = await open();
      window.location.href = url;
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not open the billing page. Try again."));
      setPendingAction(null);
    }
  };

  const subscribe = (interval: BillingInterval) =>
    redirectTo(interval, () => createCheckoutSession({ workspaceId, interval, billingCountry }));
  const openPortal = () => redirectTo("portal", () => createPortalSession({ workspaceId }));

  const billing = billingStatus;
  const hasLiveSubscription = billing?.status === "active" || billing?.status === "past_due";
  const canSubscribe = Boolean(billing?.canManage && billing.configured && !hasLiveSubscription);
  const canOpenPortal = Boolean(billing?.canManage && billing.configured && billing.hasBillingAccount);

  return (
    <Card className="p-6" data-testid="billing-settings">
      <div className="flex items-center gap-2 mb-4">
        <CreditCard className="h-5 w-5" />
        <h2 className="text-base font-medium">Billing</h2>
      </div>

      {checkoutResult === "success" && (
        <p className="mb-4 rounded bg-green-100 px-3 py-2 text-sm text-green-700">
          Thank you. Your payment is being confirmed: this page updates as soon as Stripe notifies
          us.
        </p>
      )}

      {billing === undefined ? (
        <p className="text-sm text-muted-foreground">Loading billing status...</p>
      ) : !billing.enforced ? (
        <p className="text-sm text-muted-foreground">
          Billing is not enabled on this deployment. The workspace has full access.
        </p>
      ) : (
        <div className="space-y-4">
          <p
            className={
              billing.access === "read_only"
                ? "rounded bg-amber-100 px-3 py-2 text-sm text-amber-800"
                : "text-sm"
            }
          >
            {describeStatus(billing, Date.now())}
          </p>

          {billing.access === "read_only" && billing.dataDeletionAt !== null && (
            <p className="text-sm text-muted-foreground">
              Without a subscription, the workspace data will be deleted on{" "}
              {formatDate(billing.dataDeletionAt)}.
            </p>
          )}

          <p className="text-sm text-muted-foreground">
            One plan, {billing.seats.included} seats and 500 AI replies included: 29 per month or
            290 per year, excluding taxes. Each extra seat is 9 per month or 90 per year. In euros
            for a billing country in the European Economic Area, Switzerland or the United
            Kingdom, in US dollars elsewhere.
          </p>

          <p className="text-sm" data-testid="billing-seats">
            {describeSeats(billing)}
          </p>

          {billing.founder.current ? (
            <p className="text-sm" data-testid="billing-founder">
              Founder price: 19 per month or 190 per year for life, as long as the subscription
              is not canceled.
            </p>
          ) : (
            canSubscribe &&
            billing.founder.atCheckout && (
              <p
                className="rounded bg-green-100 px-3 py-2 text-sm text-green-800"
                data-testid="billing-founder"
              >
                Founder price: 19 per month or 190 per year for life instead of 29 and 290, for
                the first {billing.founder.total} paying workspaces
                {billing.founder.remaining !== null
                  ? ` (${billing.founder.remaining} left)`
                  : ""}
                . Extra seats and AI beyond the quota stay at the normal price. Canceling the
                subscription loses it.
              </p>
            )
          )}

          {!billing.canManage && (
            <p className="text-sm text-muted-foreground">
              Ask a workspace admin to manage the subscription.
            </p>
          )}

          {canSubscribe && billing.status === "trialing" && billing.access === "full" && (
            <p className="text-sm text-muted-foreground">
              Subscribing now keeps the rest of your trial when more than two days are left: the
              first payment happens when the trial ends.
            </p>
          )}

          {billing.canManage && !billing.configured && (
            <p className="text-sm text-muted-foreground">
              Online payment is not available yet on this deployment.
            </p>
          )}

          {canSubscribe && (
            <div className="space-y-1">
              <label htmlFor="billing-country" className="text-sm text-muted-foreground">
                Billing country
              </label>
              <select
                id="billing-country"
                value={billingCountry}
                onChange={(event) => setBillingCountry(event.target.value)}
                className="block px-3 py-2 border rounded-md text-sm bg-background"
              >
                <option value="">Select your billing country</option>
                {countryOptions(billing.euroBillingCountries).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(canSubscribe || canOpenPortal) && (
            <div className="flex flex-wrap gap-2">
              {canSubscribe && (
                <>
                  <Button
                    onClick={() => subscribe("month")}
                    disabled={pendingAction !== null || !billingCountry}
                  >
                    {pendingAction === "month" ? "Opening..." : "Subscribe monthly"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => subscribe("year")}
                    disabled={pendingAction !== null || !billingCountry}
                  >
                    {pendingAction === "year" ? "Opening..." : "Subscribe yearly"}
                  </Button>
                </>
              )}
              {canOpenPortal && (
                <Button variant="outline" onClick={openPortal} disabled={pendingAction !== null}>
                  {pendingAction === "portal" ? "Opening..." : "Manage billing and invoices"}
                </Button>
              )}
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </Card>
  );
}
