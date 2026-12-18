"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Checkbox,
  SettingGroup,
  SettingRow,
  cn,
  type BadgeDotColor,
} from "@answel/ui";
import { AlertTriangle, CheckCircle2, CreditCard, Sparkles } from "lucide-react";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuthOptional } from "@/contexts/AuthContext";
import {
  appAnalytics,
  consumePendingCheckout,
  isAppAnalyticsEnabled,
  rememberPendingCheckout,
} from "@/lib/analytics";
import { formatLongDate } from "@/lib/formatDate";
import {
  useBillingSettingsSectionConvex,
  type BillingInterval,
  type BillingStatus,
} from "./hooks/useSettingsSectionsConvex";

const DAY_MS = 24 * 60 * 60 * 1000;

function describeStatus(billing: BillingStatus, now: number): string {
  switch (billing.status) {
    case "trialing": {
      if (billing.trialEndsAt === null) {
        return "Free trial.";
      }
      const daysLeft = Math.max(0, Math.ceil((billing.trialEndsAt - now) / DAY_MS));
      return `Free trial: ${daysLeft} day${daysLeft === 1 ? "" : "s"} left, ends on ${formatLongDate(billing.trialEndsAt)}.`;
    }
    case "active": {
      const plan = billing.billingInterval === "year" ? "yearly" : "monthly";
      if (billing.currentPeriodEnd === null) {
        return `Subscribed (${plan}).`;
      }
      return billing.cancelAtPeriodEnd
        ? `Subscribed (${plan}). Ends on ${formatLongDate(billing.currentPeriodEnd)}.`
        : `Subscribed (${plan}). Renews on ${formatLongDate(billing.currentPeriodEnd)}.`;
    }
    case "past_due":
      if (billing.access === "full" && billing.readOnlySince !== null) {
        return `The last payment failed and will be retried automatically. Update the payment method before ${formatLongDate(billing.readOnlySince)}, or the workspace becomes read-only and the chat widget is hidden.`;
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

const STATUS_BADGES: Record<string, { label: string; dot: BadgeDotColor }> = {
  trialing: { label: "Trial", dot: "ai" },
  active: { label: "Active", dot: "open" },
  past_due: { label: "Past due", dot: "error" },
  trial_expired: { label: "Trial ended", dot: "error" },
  canceled: { label: "Canceled", dot: "neutral" },
};

const OTHER_COUNTRY = "OTHER";
const FOUNDER_WINDOW_LABEL = "Dec 31, 2026";
const TERMS_OF_SERVICE_URL = "https://answel.com/terms";
const PRIVACY_POLICY_URL = "https://answel.com/privacy";
const DPA_URL = "https://answel.com/dpa";

function UsageGauge({
  label,
  value,
  hint,
  percent,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  percent: number;
  tone: "cyan" | "amber";
}): React.JSX.Element {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex flex-col rounded-xl border border-border bg-surface-2/40 p-3">
      <p className="label-mono text-muted-foreground">{label}</p>
      <p className="mt-2 text-sm font-medium tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{hint}</p> : null}
      <div className="mt-auto pt-3">
        <div
          className="h-1 overflow-hidden rounded-full bg-border/80"
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(width)}
        >
          <div
            className={cn(
              "h-full rounded-full",
              tone === "amber"
                ? "bg-status-snoozed shadow-[var(--glow-snoozed)]"
                : "bg-primary shadow-[var(--glow-tab)]"
            )}
            style={{ width: `${width}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function planCardHint(billing: BillingStatus): string {
  switch (billing.status) {
    case "trialing":
      return "Free trial in progress.";
    case "active":
      return billing.billingInterval === "year" ? "Yearly plan." : "Monthly plan.";
    case "past_due":
      return "The last payment failed.";
    case "trial_expired":
      return "The free trial has ended.";
    case "canceled":
      return "The subscription has ended.";
    default:
      return "No subscription.";
  }
}

function founderRateCopy(billing: BillingStatus): string | null {
  if (billing.founder.current) {
    return "Founder rate kept while this subscription stays active.";
  }
  if (billing.founder.atCheckout) {
    return `Founder rate open until ${FOUNDER_WINDOW_LABEL}. Kept while the subscription stays active.`;
  }
  return null;
}

function UsageOverview({
  billing,
  aiUsage,
}: {
  billing: BillingStatus;
  aiUsage:
    | {
        responses: number;
        included: number;
        packCredits: number;
        quotaReached: boolean;
      }
    | undefined;
}): React.JSX.Element {
  const { members, included, paid } = billing.seats;
  const seatPercent = included <= 0 ? 0 : Math.min(100, (members / included) * 100);
  const repliesIncluded = aiUsage?.included ?? 500;
  const repliesUsed = aiUsage?.responses;
  const packCredits = aiUsage?.packCredits ?? 0;
  const aiPercent =
    repliesUsed === undefined || repliesIncluded <= 0
      ? 0
      : Math.min(100, (repliesUsed / repliesIncluded) * 100);
  const aiExhausted = aiUsage?.quotaReached === true;
  const founderCopy = founderRateCopy(billing);
  const statusBadge = STATUS_BADGES[billing.status];

  return (
    <div
      className="grid grid-cols-1 gap-3 px-5 pt-4 sm:grid-cols-2"
      data-testid="billing-usage-overview"
    >
      <UsageGauge
        label="Seats"
        value={`${members} / ${included} included`}
        hint={paid > 0 ? `${paid} paid seat${paid === 1 ? "" : "s"}` : undefined}
        percent={seatPercent}
        tone="cyan"
      />
      <UsageGauge
        label="AI replies"
        value={
          repliesUsed === undefined
            ? `${repliesIncluded.toLocaleString("en-US")} / month included`
            : `${repliesUsed.toLocaleString("en-US")} / ${repliesIncluded.toLocaleString("en-US")} this month`
        }
        hint={packCredits > 0 ? `+ ${packCredits.toLocaleString("en-US")} from packs` : undefined}
        percent={aiPercent}
        tone={aiExhausted ? "amber" : "cyan"}
      />
      <div className="rounded-xl border border-border bg-surface-2/40 p-3 sm:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="label-mono text-muted-foreground">Plan</p>
          {statusBadge ? (
            <Badge variant="status" dotColor={statusBadge.dot}>
              {statusBadge.label}
            </Badge>
          ) : null}
          {founderCopy ? (
            <Badge variant="ai">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Founder rate
            </Badge>
          ) : null}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {founderCopy ?? planCardHint(billing)}
        </p>
      </div>
    </div>
  );
}

export function countryOptions(
  euroCountries: readonly string[]
): Array<{ value: string; label: string }> {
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
  const { aiUsage, billingStatus, createCheckoutSession, createPortalSession } =
    useBillingSettingsSectionConvex(workspaceId);
  const auth = useAuthOptional();
  const searchParams = useSearchParams();
  const checkoutResult = searchParams.get("checkout");
  const checkoutSessionId = searchParams.get("session_id");
  const [pendingAction, setPendingAction] = useState<BillingInterval | "portal" | null>(null);
  const [billingCountry, setBillingCountry] = useState("");
  const [withPromotionCode, setWithPromotionCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userEmail = auth?.user?.email;

  useEffect(() => {
    if (!workspaceId || checkoutResult !== "success") {
      return;
    }
    const pending = consumePendingCheckout("subscription");
    const transactionId =
      checkoutSessionId?.trim() ||
      (billingStatus?.status === "active"
        ? `sub_${workspaceId}_${billingStatus.billingInterval ?? "plan"}`
        : null);
    if (!transactionId) {
      return;
    }
    if (pending) {
      void appAnalytics.trackPurchase({
        transactionId,
        value: pending.value,
        currency: pending.currency,
        items: pending.items,
        email: userEmail,
      });
      return;
    }
    if (billingStatus?.status === "active") {
      const interval: BillingInterval = billingStatus.billingInterval === "year" ? "year" : "month";
      const isFounder = billingStatus.founder.current;
      const base = isFounder ? (interval === "year" ? 190 : 19) : interval === "year" ? 290 : 29;
      const seatUnit = interval === "year" ? 90 : 9;
      const value = base + billingStatus.seats.paid * seatUnit;
      const currency = (billingStatus.currency ?? "usd").toUpperCase();
      const itemId = `plan_${isFounder ? "founder" : "standard"}_${interval}`;
      const itemName = `answel ${isFounder ? "Founder" : "Standard"} Plan (${interval === "year" ? "Yearly" : "Monthly"})`;
      void appAnalytics.trackPurchase({
        transactionId,
        value,
        currency,
        items: [
          {
            item_id: itemId,
            item_name: itemName,
            price: value,
            quantity: 1,
            item_category: "subscription",
          },
        ],
        email: userEmail,
      });
    }
  }, [billingStatus, checkoutResult, checkoutSessionId, userEmail, workspaceId]);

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

  const subscribe = (interval: BillingInterval) => {
    const isFounder = Boolean(billingStatus?.founder.atCheckout);
    const currency = billingStatus?.euroBillingCountries.includes(
      billingCountry.trim().toUpperCase()
    )
      ? "EUR"
      : "USD";
    const base = isFounder ? (interval === "year" ? 190 : 19) : interval === "year" ? 290 : 29;
    const seatUnit = interval === "year" ? 90 : 9;
    // The promotion codes offer the plan: only the extra seats are paid
    const value =
      (withPromotionCode ? 0 : base) + (billingStatus?.seats.paid ?? 0) * seatUnit;
    const itemId = `plan_${isFounder ? "founder" : "standard"}_${interval}`;
    const itemName = `answel ${isFounder ? "Founder" : "Standard"} Plan (${interval === "year" ? "Yearly" : "Monthly"})`;
    const items = [
      {
        item_id: itemId,
        item_name: itemName,
        price: value,
        quantity: 1,
        item_category: "subscription",
      },
    ];
    appAnalytics.trackBeginCheckout({ currency, value, items });
    rememberPendingCheckout({ kind: "subscription", currency, value, items });
    const analytics = isAppAnalyticsEnabled
      ? appAnalytics.getCheckoutAnalyticsContext()
      : undefined;
    return redirectTo(interval, () =>
      createCheckoutSession({
        workspaceId,
        interval,
        billingCountry,
        ...(analytics ? { analytics } : {}),
        ...(withPromotionCode ? { withPromotionCode: true } : {}),
      })
    );
  };
  const openPortal = () => redirectTo("portal", () => createPortalSession({ workspaceId }));

  const billing = billingStatus;
  const hasLiveSubscription = billing?.status === "active" || billing?.status === "past_due";
  const canSubscribe = Boolean(billing?.canManage && billing.configured && !hasLiveSubscription);
  const canOpenPortal = Boolean(
    billing?.canManage && billing.configured && billing.hasBillingAccount
  );

  const statusBadge = billing?.enforced ? STATUS_BADGES[billing.status] : undefined;
  const showCheckoutPendingBanner =
    checkoutResult === "success" && billing?.status !== "active";

  return (
    <SettingGroup
      icon={<CreditCard />}
      title="Billing"
      description="Your answel plan, seats and invoices."
      badge={
        statusBadge ? (
          <Badge variant="status" dotColor={statusBadge.dot}>
            {statusBadge.label}
          </Badge>
        ) : null
      }
      data-testid="billing-settings"
    >
      {showCheckoutPendingBanner && (
        <div className="px-5 py-4">
          <Alert variant="success" role="status">
            <CheckCircle2 />
            <AlertDescription className="text-foreground">
              Thank you. Your payment is being confirmed: this page updates as soon as confirmation
              is received.
            </AlertDescription>
          </Alert>
        </div>
      )}

      {billing === undefined ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading billing status...</p>
      ) : !billing.enforced ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">
          Billing is not enabled on this deployment. The workspace has full access.
        </p>
      ) : (
        <>
          <UsageOverview billing={billing} aiUsage={aiUsage} />
          <div className="space-y-3 px-5 py-4">
            {billing.access === "read_only" ? (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertDescription className="text-foreground">
                  {describeStatus(billing, Date.now())}
                </AlertDescription>
              </Alert>
            ) : (
              <p className="text-sm text-foreground">{describeStatus(billing, Date.now())}</p>
            )}

            {billing.access === "read_only" && billing.dataDeletionAt !== null && (
              <p className="text-sm text-muted-foreground">
                Without a subscription, the workspace data will be deleted on{" "}
                {formatLongDate(billing.dataDeletionAt)}.
              </p>
            )}
          </div>

          <SettingRow
            label="Plan"
            description={
              <>
                One plan, {billing.seats.included} seats and 500 AI replies included: 29 per month
                or 290 per year, excluding taxes. Each extra seat is 9 per month or 90 per year. In
                euros for a billing country in the European Economic Area, Switzerland or the United
                Kingdom, in US dollars elsewhere.
              </>
            }
          />

          <SettingRow
            label="Seats"
            description={<span data-testid="billing-seats">{describeSeats(billing)}</span>}
          />

          {billing.founder.current ? (
            <SettingRow
              label="Founder price"
              badge={
                <Badge variant="ai">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Founder
                </Badge>
              }
              description={
                <span data-testid="billing-founder">
                  Founder price: 19 per month or 190 per year for as long as the subscription stays
                  active.
                </span>
              }
            />
          ) : (
            canSubscribe &&
            billing.founder.atCheckout && (
              <div className="px-5 py-4">
                <Alert variant="ai" data-testid="billing-founder">
                  <Sparkles />
                  <AlertDescription className="text-foreground">
                    Founder price: 19 per month or 190 per year instead of 29 and 290, available
                    until December 31, 2026. Yours for as long as you stay subscribed. Extra seats
                    and AI beyond the quota stay at the normal price. Canceling the subscription
                    loses it.
                  </AlertDescription>
                </Alert>
              </div>
            )
          )}

          {(!billing.canManage ||
            (canSubscribe && billing.status === "trialing" && billing.access === "full") ||
            (billing.canManage && !billing.configured)) && (
            <div className="space-y-2 px-5 py-4">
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
            </div>
          )}

          {canSubscribe && (
            <SettingRow
              label="Billing country"
              htmlFor="billing-country"
              description="Sets the currency and the taxes of your invoices."
            >
              <NativeSelect
                id="billing-country"
                value={billingCountry}
                onChange={(event) => setBillingCountry(event.target.value)}
                aria-describedby="billing-country-description"
                wrapperClassName="w-full sm:w-64"
              >
                <option value="">Select your billing country</option>
                {countryOptions(billing.euroBillingCountries).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </SettingRow>
          )}

          {canSubscribe && (
            <div className="space-y-2 px-5 py-4">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={withPromotionCode}
                  onCheckedChange={(checked) => setWithPromotionCode(checked === true)}
                  data-testid="billing-promotion-code"
                />
                I have a promo code
              </label>
              {withPromotionCode && (
                <p className="text-sm text-muted-foreground">
                  Enter it on the payment page. With a code, the rest of the trial is not kept:
                  what the code does not cover is charged right away, and no card is asked when
                  nothing is due.
                </p>
              )}
            </div>
          )}

          {(canSubscribe || canOpenPortal || error) && (
            <div className="space-y-3 px-5 py-4">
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
                    <Button
                      variant="outline"
                      onClick={openPortal}
                      disabled={pendingAction !== null}
                    >
                      {pendingAction === "portal" ? "Opening..." : "Manage billing and invoices"}
                    </Button>
                  )}
                </div>
              )}

              {error && (
                <Alert variant="destructive">
                  <AlertDescription className="text-foreground">{error}</AlertDescription>
                </Alert>
              )}
            </div>
          )}

          <div className="px-5 py-4" data-testid="billing-legal-links">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Subscriptions are governed by the{" "}
              <a
                href={TERMS_OF_SERVICE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 transition-colors hover:text-foreground"
              >
                Terms of Service
              </a>{" "}
              and{" "}
              <a
                href={DPA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 transition-colors hover:text-foreground"
              >
                Data Processing Agreement (DPA)
              </a>
              . See also our{" "}
              <a
                href={PRIVACY_POLICY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 transition-colors hover:text-foreground"
              >
                Privacy Policy
              </a>
              .
            </p>
          </div>
        </>
      )}
    </SettingGroup>
  );
}
