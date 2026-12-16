"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, Button, SettingGroup, cn } from "@answel/ui";
import { AlertTriangle, CheckCircle2, Send } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import type { CheckoutAnalyticsContext } from "@answel/web-shared/analytics";
import { useAuthOptional } from "@/contexts/AuthContext";
import {
  appAnalytics,
  consumePendingCheckout,
  isAppAnalyticsEnabled,
  rememberPendingCheckout,
} from "@/lib/analytics";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { formatMediumDate, formatShortDate } from "@/lib/formatDate";
import { countryOptions } from "./BillingSettingsSection";
import type { EmailPackOffer, EmailUsage } from "./hooks/useEmailDomainsConvex";

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function formatDate(timestamp: number): string {
  return formatShortDate(timestamp);
}

function formatPackPrice(amount: number, currency: EmailPackOffer["currency"]): string {
  if (currency === "eur") return `${amount} €`;
  if (currency === "usd") return `$${amount}`;
  return `${amount} € / $${amount}`;
}

type BuyPack = (args: {
  workspaceId: Id<"workspaces">;
  packKey: string;
  billingCountry?: string;
  analytics?: CheckoutAnalyticsContext;
}) => Promise<{ url: string }>;

/** Prepaid packs of campaign and series e-mails (#184). */
function EmailPacks({
  workspaceId,
  offer,
  buy,
}: {
  workspaceId: Id<"workspaces">;
  offer: EmailPackOffer;
  buy: BuyPack;
}): React.JSX.Element {
  const [billingCountry, setBillingCountry] = useState("");
  const [pendingPack, setPendingPack] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsCountry = offer.currency === null;

  const purchase = async (packKey: string) => {
    setPendingPack(packKey);
    setError(null);
    try {
      const selectedPack = offer.packs.find((pack) => pack.key === packKey);
      if (selectedPack) {
        const currency =
          offer.currency?.toUpperCase() ??
          (offer.euroBillingCountries.includes(billingCountry.trim().toUpperCase())
            ? "EUR"
            : "USD");
        const items = [
          {
            item_id: `email_pack_${selectedPack.key}`,
            item_name: `answel Email Pack (${selectedPack.emails.toLocaleString("en-US")} emails)`,
            price: selectedPack.amount,
            quantity: 1,
            item_category: "pack",
          },
        ];
        appAnalytics.trackBeginCheckout({ currency, value: selectedPack.amount, items });
        rememberPendingCheckout({
          kind: "email_pack",
          currency,
          value: selectedPack.amount,
          items,
        });
      }
      const analytics = isAppAnalyticsEnabled
        ? appAnalytics.getCheckoutAnalyticsContext()
        : undefined;
      const { url } = await buy({
        workspaceId,
        packKey,
        billingCountry: needsCountry ? billingCountry : undefined,
        ...(analytics ? { analytics } : {}),
      });
      window.location.href = url;
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not open the payment page. Try again."));
      setPendingPack(null);
    }
  };

  return (
    <div className="space-y-2 px-5 py-4" data-testid="email-packs">
      <p className="text-sm font-medium text-foreground">Buy e-mails</p>
      <p className="text-xs text-muted-foreground">
        Prepaid, used once the included e-mails run out, valid {offer.validityMonths} months.
      </p>
      {needsCountry && (
        <NativeSelect
          aria-label="Billing country"
          value={billingCountry}
          onChange={(event) => setBillingCountry(event.target.value)}
          wrapperClassName="w-full sm:w-64"
        >
          <option value="">Select your billing country</option>
          {countryOptions(offer.euroBillingCountries).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      )}
      <div className="flex flex-wrap gap-2">
        {offer.packs.map((pack) => (
          <Button
            key={pack.key}
            variant="outline"
            size="sm"
            className="font-mono tabular-nums"
            disabled={pendingPack !== null || (needsCountry && !billingCountry)}
            onClick={() => void purchase(pack.key)}
          >
            {formatCount(pack.emails)} e-mails, {formatPackPrice(pack.amount, offer.currency)}
          </Button>
        ))}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/** Campaign and series e-mails of the period, credits left and packs to buy (#184). */
export function EmailCreditsPanel({
  workspaceId,
  usage,
  offer,
  buy,
}: {
  workspaceId: Id<"workspaces">;
  usage: EmailUsage;
  offer: EmailPackOffer | undefined;
  buy: BuyPack;
}): React.JSX.Element {
  const auth = useAuthOptional();
  const searchParams = useSearchParams();
  const packResult = searchParams.get("pack");
  const packSessionId = searchParams.get("session_id");

  useEffect(() => {
    if (packResult !== "success" || !packSessionId) {
      return;
    }
    const pending = consumePendingCheckout("email_pack");
    if (!pending) {
      return;
    }
    void appAnalytics.trackPurchase({
      transactionId: packSessionId,
      value: pending.value,
      currency: pending.currency,
      items: pending.items,
      email: auth?.user?.email,
    });
  }, [auth?.user?.email, packResult, packSessionId]);
  let detail: string;
  if (usage.packCredits > 0 && usage.packCreditsExpireAt !== null) {
    detail = ` ${formatCount(usage.packCredits)} prepaid e-mails left, the first ones expire on ${formatMediumDate(usage.packCreditsExpireAt)}.`;
  } else if (usage.packsAllowed) {
    detail = ` Beyond ${formatCount(usage.included)}, campaigns need a pack of e-mails.`;
  } else if (usage.trialWithoutCard) {
    detail = " Subscribe to send more during the trial.";
  } else {
    detail = "";
  }

  const usedRatio = usage.included > 0 ? Math.min(1, usage.used / usage.included) : 1;
  const exhausted = usage.remaining === 0;

  return (
    <SettingGroup
      icon={<Send />}
      title="E-mail credits"
      description="Campaign and series e-mails sent this period."
      data-testid="email-usage"
    >
      <div className="space-y-3 px-5 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-foreground">
            E-mails this period: {formatCount(usage.used)} / {formatCount(usage.included)} included
          </p>
          <span className="label-mono shrink-0 text-muted-foreground">
            Resets {formatDate(usage.periodEnd)}
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="E-mails used"
          aria-valuemin={0}
          aria-valuemax={usage.included}
          aria-valuenow={Math.min(usage.used, usage.included)}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500",
              exhausted ? "bg-status-error" : usedRatio > 0.8 ? "bg-status-snoozed" : "bg-primary"
            )}
            style={{ width: `${Math.round(usedRatio * 100)}%` }}
          />
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Resets on {formatDate(usage.periodEnd)}.{detail} Up to {formatCount(usage.cap)} e-mails
          per period, more on request. Recipients who unsubscribe, bounce or complain receive
          nothing more from this workspace.
        </p>
        {packResult === "success" && (
          <Alert variant="success" role="status">
            <CheckCircle2 />
            <AlertDescription className="text-foreground">
              Thank you. Your e-mails are added as soon as the payment is confirmed.
            </AlertDescription>
          </Alert>
        )}
        {exhausted && (
          <Alert variant="warning">
            <AlertTriangle />
            <AlertDescription className="text-foreground">
              No e-mails left: campaigns are refused and series e-mails are not sent until{" "}
              {formatDate(usage.periodEnd)}
              {usage.packsAllowed && usage.remaining === usage.credits
                ? ", or until you buy a pack"
                : ""}
              .
            </AlertDescription>
          </Alert>
        )}
      </div>
      {offer?.canBuy && <EmailPacks workspaceId={workspaceId} offer={offer} buy={buy} />}
    </SettingGroup>
  );
}
