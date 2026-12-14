"use client";

import { useEffect, useState } from "react";
import {
  formatPrice,
  isFounderOfferOpen,
  pricing,
  type Currency,
  type Period,
} from "@/lib/pricing";

/**
 * Displays the struck-through standard price alongside the Founder promo price
 * while the Founder offer is open (until December 31, 2026), and automatically
 * reverts to the standard price after that date.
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

  return (
    <span className={`inline-flex items-baseline gap-1.5 tabular-nums ${className}`}>
      <s
        aria-label={`Standard price ${regular}`}
        className={`font-normal text-a-muted/75 decoration-current/70 ${strikeClassName || "text-[0.82em]"}`}
      >
        {regular}
      </s>
      <span className={accent ? "text-a-accent" : ""}>
        {founder}
        {suffix}
      </span>
    </span>
  );
}
