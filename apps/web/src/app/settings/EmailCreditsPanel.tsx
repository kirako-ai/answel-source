"use client";

import { useState } from "react";
import { Button } from "@answel/ui";
import { AlertTriangle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { countryOptions } from "./BillingSettingsSection";
import type { EmailPackOffer, EmailUsage } from "./hooks/useEmailDomainsConvex";

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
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
      const { url } = await buy({
        workspaceId,
        packKey,
        billingCountry: needsCountry ? billingCountry : undefined,
      });
      window.location.href = url;
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not open the payment page. Try again."));
      setPendingPack(null);
    }
  };

  return (
    <div className="space-y-2 pt-2" data-testid="email-packs">
      <p className="text-sm font-medium">Buy e-mails</p>
      <p className="text-xs text-muted-foreground">
        Prepaid, used once the included e-mails run out, valid {offer.validityMonths} months.
      </p>
      {needsCountry && (
        <select
          aria-label="Billing country"
          value={billingCountry}
          onChange={(event) => setBillingCountry(event.target.value)}
          className="block px-3 py-2 border rounded-md text-sm bg-background"
        >
          <option value="">Select your billing country</option>
          {countryOptions(offer.euroBillingCountries).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        {offer.packs.map((pack) => (
          <Button
            key={pack.key}
            variant="outline"
            disabled={pendingPack !== null || (needsCountry && !billingCountry)}
            onClick={() => void purchase(pack.key)}
          >
            {formatCount(pack.emails)} e-mails, {formatPackPrice(pack.amount, offer.currency)}
          </Button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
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
  const packResult = useSearchParams().get("pack");
  let detail: string;
  if (usage.packCredits > 0 && usage.packCreditsExpireAt !== null) {
    detail = ` ${formatCount(usage.packCredits)} prepaid e-mails left, the first ones expire on ${formatDate(usage.packCreditsExpireAt)}.`;
  } else if (usage.packsAllowed) {
    detail = ` Beyond ${formatCount(usage.included)}, campaigns need a pack of e-mails.`;
  } else if (usage.trialWithoutCard) {
    detail = " Subscribe to send more during the trial.";
  } else {
    detail = "";
  }

  return (
    <div className="mt-8 space-y-1 rounded-lg border p-3" data-testid="email-usage">
      <p className="text-sm font-medium">
        E-mails this period: {formatCount(usage.used)} / {formatCount(usage.included)} included
      </p>
      <p className="text-xs text-muted-foreground">
        Resets on {formatDate(usage.periodEnd)}.{detail} Up to {formatCount(usage.cap)} e-mails per
        period, more on request. Recipients who unsubscribe, bounce or complain receive nothing more
        from this workspace.
      </p>
      {packResult === "success" && (
        <p className="text-sm text-green-700">
          Thank you. Your e-mails are added as soon as Stripe confirms the payment.
        </p>
      )}
      {usage.remaining === 0 && (
        <p className="text-sm text-amber-700 flex items-center gap-1">
          <AlertTriangle className="h-4 w-4" />
          No e-mails left: campaigns are refused and series e-mails are not sent until{" "}
          {formatDate(usage.periodEnd)}
          {usage.packsAllowed && usage.remaining === usage.credits ? ", or until you buy a pack" : ""}.
        </p>
      )}
      {offer?.canBuy && <EmailPacks workspaceId={workspaceId} offer={offer} buy={buy} />}
    </div>
  );
}
