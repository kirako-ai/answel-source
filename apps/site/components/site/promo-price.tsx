"use client";

import { useEffect, useState } from "react";
import {
  formatPrice,
  isFounderOfferOpen,
  pricing,
  REFERENCE_PRICE_STYLE,
  type Currency,
  type Period,
} from "@/lib/pricing";
import { ReferencePrice } from "./reference-price";

/**
 * The Founder price while the offer is open (until December 31, 2026), then the standard price.
 * In the "strike" style (REFERENCE_PRICE_STYLE, lib/pricing.ts) the regular price shows struck
 * through next to it; in the "from-date" style it is left to the surrounding text and to
 * <ReferenceNote /> ("$29/mo from Jan 1") under the large price displays.
 */
export function PromoPrice({
  currency = "usd",
  period = "month",
  suffix = "",
  accent = true,
  strikeClassName = "",
  className = "",
}: {
  currency?: Currency;
  period?: Period;
  suffix?: string;
  accent?: boolean;
  strikeClassName?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!isFounderOfferOpen()) {
      setOpen(false);
    }
  }, []);

  const regular = formatPrice(pricing.plan[period], currency);
  const founder = formatPrice(pricing.founder[period], currency);

  if (!open) {
    return (
      <span className={`tabular-nums ${className}`}>
        {regular}
        {suffix}
      </span>
    );
  }

  const founderPrice = (
    <span className={accent ? "text-a-accent" : ""}>
      {founder}
      {suffix}
    </span>
  );

  if (REFERENCE_PRICE_STYLE === "strike") {
    return (
      <span className={`inline-flex items-baseline gap-1.5 tabular-nums ${className}`}>
        <ReferencePrice
          amount={pricing.plan[period]}
          currency={currency}
          className={`font-normal text-a-muted/75 ${strikeClassName || "text-[0.82em]"}`}
        />
        {founderPrice}
      </span>
    );
  }

  return <span className={`tabular-nums ${className}`}>{founderPrice}</span>;
}
