import {
  formatPrice,
  REFERENCE_PRICE_FROM,
  REFERENCE_PRICE_STYLE,
  type Currency,
} from "@/lib/pricing";

/**
 * The regular price shown next to the founder price: "$29 from Jan 1" by default, or a small
 * struck-through "$29" when REFERENCE_PRICE_STYLE is "strike" (lib/pricing.ts).
 */
export function ReferencePrice({
  amount,
  currency = "usd",
  per = "",
  className = "",
}: {
  amount: number;
  currency?: Currency;
  /** Appended to the amount in the "from-date" style, such as "/mo". */
  per?: string;
  className?: string;
}) {
  const price = formatPrice(amount, currency);
  if (REFERENCE_PRICE_STYLE === "strike") {
    return (
      <s aria-label={`Regular price ${price}`} className={`decoration-current/70 ${className}`}>
        {price}
      </s>
    );
  }
  return (
    <span className={className}>
      {price}
      {per} from {REFERENCE_PRICE_FROM}
    </span>
  );
}

/**
 * One line under a large founder price display, in the "from-date" style only (the "strike" style
 * already shows the struck-through price next to it): "$29/mo from Jan 1 · yours stays at $19".
 */
export function ReferenceNote({
  amount,
  founderAmount,
  currency = "usd",
  per = "/mo",
}: {
  amount: number;
  founderAmount: number;
  currency?: Currency;
  per?: string;
}) {
  if (REFERENCE_PRICE_STYLE === "strike") return null;
  return (
    <p className="font-mono text-xs text-a-muted">
      <ReferencePrice amount={amount} currency={currency} per={per} /> · founder price kept at{" "}
      {formatPrice(founderAmount, currency)}
      {per} while subscribed
    </p>
  );
}
