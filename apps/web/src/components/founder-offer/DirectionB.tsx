"use client";

import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@answel/ui";
import { momentLine, pad, price, type FounderMoment, type FounderOfferProps } from "./shared";

/*
 * Direction B, "Big clock": a cyan banner with digit chips and a launch-style screen with
 * a huge countdown and the price in large type. Loud, never blocking: the banner keeps the
 * app usable and the screen closes with Escape, a click outside or "Not now".
 */

const glowStyle = {
  background: "radial-gradient(80% 70% at 50% 0%, rgb(var(--primary) / 0.22), transparent 70%)",
};
const priceStyle = {
  background: "linear-gradient(180deg, rgb(var(--foreground)) 30%, rgb(var(--primary)))",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};
const tileStyle = {
  background: "linear-gradient(180deg, rgb(var(--surface-2)), rgb(var(--background)))",
  boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.07), 0 0 32px -12px rgb(var(--primary) / 0.45)",
};
const ctaStyle = { boxShadow: "0 0 32px -6px rgb(var(--primary) / 0.7)" };

function cells(r: FounderOfferProps["remaining"]): [string, string][] {
  return r
    ? [
        [pad(r.days), "d"],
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

export function FounderBannerB({ remaining, currency, trialEndsLabel, onLock }: FounderOfferProps) {
  if (remaining?.done) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.1em]">Founder price ends in</span>
      <span className="flex gap-1">
        {cells(remaining).map(([v, l]) => (
          <span
            key={l}
            className="rounded-md bg-primary-foreground px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary"
          >
            {v}
            <span className="text-[10px] opacity-70">{l}</span>
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        {price(19, currency)}/mo instead of {price(29, currency)}, for as long as you stay.{" "}
        <span className="hidden opacity-80 md:inline">$0 until your trial ends {trialEndsLabel}.</span>
      </span>
      <button
        type="button"
        onClick={onLock}
        className="rounded-full bg-primary-foreground px-3.5 py-1 text-xs font-semibold text-primary hover:opacity-90"
      >
        Lock my price →
      </button>
    </div>
  );
}

export function FounderModalB({
  open,
  onOpenChange,
  moment,
  remaining,
  currency,
  trialEndsLabel,
  onLock,
}: FounderOfferProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  moment: FounderMoment;
}) {
  if (remaining?.done) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] gap-0 overflow-hidden p-0">
        <div style={glowStyle}
          className="flex flex-col items-center gap-4 px-6 pb-6 pt-8 text-center">
          <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-primary">
            {momentLine(moment, remaining)}
          </span>
          <DialogTitle className="flex items-start gap-2">
            <s className="mt-3 text-xl font-medium text-muted-foreground">{price(29, currency)}</s>
            <span style={priceStyle} className="text-[88px] font-semibold leading-[0.9] tracking-[-0.06em]">
              {price(19, currency)}
            </span>
            <span className="mt-3 text-lg text-muted-foreground">/mo</span>
          </DialogTitle>
          <DialogDescription className="text-base text-foreground">
            The founder price, kept for as long as you stay subscribed.
          </DialogDescription>
          <div className="grid w-full grid-cols-4 gap-2" role="timer" aria-live="off">
            {cells(remaining).map(([v, l]) => (
              <div
                key={l}
                style={tileStyle}
                className="flex flex-col items-center rounded-xl border border-border-strong py-3"
              >
                <span className="text-4xl font-semibold tabular-nums tracking-[-0.04em]">{v}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {{ d: "days", h: "hours", m: "min", s: "sec" }[l]}
                </span>
              </div>
            ))}
          </div>
          <p className="font-mono text-xs text-muted-foreground">Ends Dec 31, 2026, 23:59 UTC</p>
        </div>
        <div className="flex flex-col gap-4 border-t border-border p-6">
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              `${price(0, currency)} today, billed from ${trialEndsLabel}`,
              "Cancel in one click",
              "Every feature, 3 seats",
              "500 AI replies / month",
            ].map((line) => (
              <li key={line} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onLock}
            style={ctaStyle}
            className="w-full rounded-full bg-primary py-3 text-base font-semibold text-primary-foreground hover:opacity-90"
          >
            Lock {price(19, currency)}/mo, add my card
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            Not now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
