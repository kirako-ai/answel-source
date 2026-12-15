"use client";

import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@answel/ui";
import {
  compact,
  momentLine,
  pad,
  price,
  type FounderMoment,
  type FounderOfferProps,
} from "./shared";

/*
 * Direction A, "Launch window": a slim mono status line on top of the app and a terminal
 * window for the key moments. Never blocks: the banner stays one line, the window closes with
 * Escape, a click outside or "Not now".
 */

export function FounderBannerA({ remaining, currency, trialEndsLabel, onLock }: FounderOfferProps) {
  if (remaining?.done) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-card px-4 py-2 font-mono text-xs text-muted-foreground"
    >
      <span className="text-primary" aria-hidden="true">
        ●
      </span>
      <span className="text-foreground">FOUNDER PRICE</span>
      <span>
        {price(19, currency)}/mo instead of {price(29, currency)}, kept while subscribed
      </span>
      <span aria-hidden="true">·</span>
      <span>
        closes in <span className="tabular-nums text-primary">{compact(remaining)}</span>
      </span>
      <span className="hidden lg:inline">· $0 until your trial ends {trialEndsLabel}</span>
      <button
        type="button"
        onClick={onLock}
        className="ml-auto rounded-full bg-primary px-3 py-1 font-sans text-xs font-semibold text-primary-foreground hover:opacity-90"
      >
        Lock {price(19, currency)}/mo
      </button>
    </div>
  );
}

export function FounderModalA({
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
  const r = remaining;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px] gap-0 overflow-hidden p-0" hideClose>
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="ml-2 font-mono text-xs text-muted-foreground">founder-price</span>
        </div>
        <div className="flex flex-col gap-5 p-6">
          <p className="font-mono text-xs text-muted-foreground">
            <span className="text-primary">›</span> {momentLine(moment, r)}
          </p>
          <DialogTitle className="text-2xl font-medium tracking-[-0.03em]">
            Lock {price(19, currency)}/mo before the window closes.
          </DialogTitle>
          <DialogDescription className="sr-only">
            The founder price ends December 31, 2026 at 23:59 UTC.
          </DialogDescription>
          <div className="rounded-xl border border-dashed border-border px-4 py-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              Closes Dec 31, 23:59 UTC
            </p>
            <p className="mt-1 font-mono text-4xl font-medium tabular-nums text-primary">
              {r ? (
                <>
                  {r.days}
                  <span className="text-muted-foreground">d </span>
                  {pad(r.hours)}
                  <span className="text-muted-foreground">:</span>
                  {pad(r.minutes)}
                  <span className="text-muted-foreground">:</span>
                  {pad(r.seconds)}
                </>
              ) : (
                "--d --:--:--"
              )}
            </p>
          </div>
          <ul className="flex flex-col gap-2 font-mono text-[13px]">
            {[
              `${price(19, currency)}/mo for as long as you stay subscribed (${price(29, currency)} from Jan 1)`,
              `${price(0, currency)} today. First charge when your trial ends, ${trialEndsLabel}`,
              "Cancel in one click, keep using answel until then",
            ].map((line) => (
              <li key={line} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-full px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={onLock}
              className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Add card and lock {price(19, currency)}/mo
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
