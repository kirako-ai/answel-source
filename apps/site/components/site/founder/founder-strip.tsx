"use client";

import { SiteLink as Link } from "@/components/site/site-link";
import { isFounderOfferOpen } from "@/lib/pricing";
import { offer, pad, useCountdown, type Remaining } from "./countdown";

/*
 * Site-wide founder offer strip (#406, direction B "Big clock"), above the header of every
 * answel.com page, linking to /founder. It counts down to the real deadline and disappears at zero.
 */

function Chip({ v, label }: { v: string; label: string }) {
  return (
    <span
      className="inline-flex items-baseline gap-0.5 rounded-md bg-a-on-accent px-1.5 py-0.5 font-mono text-[12px] font-semibold text-a-accent tabular-nums"
      suppressHydrationWarning
    >
      {v}
      <span className="text-[10px] opacity-70">{label}</span>
    </span>
  );
}

function chips(r: Remaining | null): [string, string][] {
  return r
    ? [
        [String(r.days), "d"],
        [pad(r.hours), "h"],
        [pad(r.minutes), "m"],
        [pad(r.seconds), "s"],
      ]
    : [
        ["--", "d"],
        ["--", "h"],
        ["--", "m"],
        ["--", "s"],
      ];
}

export function FounderStrip() {
  const r = useCountdown();
  // Before hydration the strip keeps its place (no layout shift) while the offer is open.
  if (r ? r.done : !isFounderOfferOpen()) return null;
  return (
    <Link
      href="/founder"
      data-testid="founder-strip"
      data-analytics-cta="founder_top_strip"
      data-analytics-plan="founder"
      className="block bg-a-accent text-a-on-accent transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-a-on-accent"
    >
      <span className="site-container flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-1 py-1.5 text-[13px] font-semibold">
        <span className="hidden font-mono text-[11px] tracking-[0.1em] uppercase sm:inline">
          Founder price ends in
        </span>
        <span className="flex gap-1" role="timer" aria-label="Time left on the founder price">
          {chips(r).map(([v, l]) => (
            <Chip key={l} v={v} label={l} />
          ))}
        </span>
        <span>
          Lock ${offer.founderMonth}/mo
          <span className="hidden md:inline">, before new plans go to ${offer.regularMonth} on Jan 1</span>
        </span>
        <span className="rounded-full bg-a-on-accent px-2.5 py-0.5 text-[12px] text-a-accent">
          Lock it →
        </span>
      </span>
    </Link>
  );
}
