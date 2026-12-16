"use client";

import { useEffect } from "react";
import { links } from "@/lib/shared";
import { ReferencePrice } from "@/components/site/reference-price";
import { compact, offer, useCountdown } from "./countdown";

/*
 * Sticky founder offer bar at the bottom of /founder and /pricing (#406, direction B). Hidden
 * before hydration and once the deadline has passed. While it shows, the body gets a bottom padding
 * so the footer stays reachable above it; the right padding leaves room for the chat launcher.
 */
export function FounderBar() {
  const r = useCountdown();
  const shown = Boolean(r && !r.done);
  useEffect(() => {
    if (!shown) return;
    document.body.style.paddingBottom = "80px";
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <div
      data-testid="founder-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-a-strong bg-a-bg/85 backdrop-blur-md"
    >
      <div className="site-container flex min-h-16 items-center justify-between gap-3 py-2 pr-[84px]">
        <div className="flex min-w-0 flex-col">
          <span className="text-[15px] font-semibold">
            ${offer.founderMonth}/mo{" "}
            <ReferencePrice
              amount={offer.regularMonth}
              className="text-[13px] font-normal text-a-muted max-sm:hidden"
            />
          </span>
          <span
            className="font-mono text-[12px] text-a-accent tabular-nums"
            suppressHydrationWarning
          >
            ends in {compact(r)}
          </span>
        </div>
        <a
          href={links.signup}
          className="site-btn-primary shrink-0"
          data-analytics-cta="founder_sticky_bar"
          data-analytics-plan="founder"
        >
          Lock my price →
        </a>
      </div>
    </div>
  );
}
