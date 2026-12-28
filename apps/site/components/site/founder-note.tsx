"use client";

import { SiteLink as Link } from "@/components/site/site-link";
import { formatPrice, pricing } from "@/lib/pricing";
import { useCountdown } from "./founder/countdown";

/** One line under the regular price while the founder offer is open. Gone at the deadline. */
export function FounderNote() {
  const r = useCountdown();
  // Added after hydration only, so the static HTML never holds an expired price.
  if (!r || r.done) return null;
  return (
    <p className="text-[16px] leading-relaxed text-a-muted">
      {formatPrice(pricing.founder.month, "usd")} if you subscribe by {pricing.founder.endsAtLabel}, for as
      long as you stay subscribed.{" "}
      <Link href="/founder" className="text-a-accent underline underline-offset-2">
        Founder price
      </Link>
    </p>
  );
}
