"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@answel/ui";
import {
  canShowReplyMoment,
  FOUNDER_MONTH,
  isUserTyping,
  markShown,
  onConversationReplied,
  pad,
  pickOpeningMoment,
  price,
  readPromptState,
  REFERENCE_PRICE_FROM,
  REFERENCE_PRICE_STYLE,
  REGULAR_MONTH,
  type FounderCurrency,
  type FounderMoment,
  type Remaining,
  useCountdown,
  writePromptState,
} from "./offer";

/*
 * Founder offer, direction B "Big clock" (#406): a cyan banner with digit chips at the top of the
 * app, and a launch-style screen at key moments. Loud, never blocking: the banner keeps the app
 * usable, the screen closes with Escape, a click outside or "Not now", and the button opens the
 * existing subscription flow in the billing settings.
 */

export const FOUNDER_CHECKOUT_HREF = "/settings?section=billing";
// Delay before the opening screen, so the page settles first
const OPENING_DELAY_MS = 1500;
const RETRY_WHILE_TYPING_MS = 5000;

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

function cells(r: Remaining): [string, string][] {
  return [
    [pad(r.days), "d"],
    [pad(r.hours), "h"],
    [pad(r.minutes), "m"],
    [pad(r.seconds), "s"],
  ];
}

/** "$29 from Jan 1", or a struck-through "$29" (REFERENCE_PRICE_STYLE). */
function ReferencePrice({
  currency,
  per = "",
  className = "",
}: {
  currency: FounderCurrency;
  per?: string;
  className?: string;
}) {
  const regular = price(REGULAR_MONTH, currency);
  if (REFERENCE_PRICE_STYLE === "strike") {
    return <s className={className}>{regular}</s>;
  }
  return (
    <span className={className}>
      {regular}
      {per} from {REFERENCE_PRICE_FROM}
    </span>
  );
}

function momentLine(moment: FounderMoment, r: Remaining): string {
  switch (moment) {
    case "first_reply":
      return "You just answered a conversation. Nice";
    case "trial_3_days":
      return "Your free trial ends in 3 days";
    default:
      if (r.days > 1) return `${r.days} days left to lock the founder price`;
      return r.days === 1 ? "1 day left to lock the founder price" : "Last day to lock the founder price";
  }
}

interface FounderOfferProps {
  endsAt: number;
  currency: FounderCurrency;
  /** End of the free trial, or `null` when it is not known yet. */
  trialEndsAt: number | null;
  /** localStorage key of the screen state, per workspace and member. */
  storageKey: string;
}

// Subscribing keeps the rest of the trial only when more than 48 hours are left (decision of 2026-12-14)
const KEEP_TRIAL_MIN_MS = 48 * 60 * 60 * 1000;

/** When the first payment happens if the member subscribes now. */
function billingLine(trialEndsAt: number | null, currency: FounderCurrency, now: number): string {
  if (trialEndsAt === null) {
    return `${price(0, currency)} until your trial ends`;
  }
  if (trialEndsAt - now <= KEEP_TRIAL_MIN_MS) {
    return "First month billed when you subscribe";
  }
  const day = new Date(trialEndsAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${price(0, currency)} today, billed from ${day}`;
}

export function FounderOffer({ endsAt, currency, trialEndsAt, storageKey }: FounderOfferProps) {
  const router = useRouter();
  const remaining = useCountdown(endsAt);
  const [moment, setMoment] = useState<FounderMoment | null>(null);
  const done = remaining.done;

  // Opens the screen for a moment and records it, so it shows at most once a day
  const show = useCallback(
    (next: FounderMoment) => {
      writePromptState(storageKey, markShown(readPromptState(storageKey), next, Date.now()));
      setMoment(next);
    },
    [storageKey]
  );

  // First visit of the day, or three days before the end of the trial
  const trialEndsAtRef = useRef(trialEndsAt);
  trialEndsAtRef.current = trialEndsAt;
  useEffect(() => {
    if (done) {
      return;
    }
    let timer: number | undefined;
    const attempt = () => {
      const next = pickOpeningMoment(readPromptState(storageKey), Date.now(), trialEndsAtRef.current);
      if (!next) {
        return;
      }
      if (isUserTyping()) {
        timer = window.setTimeout(attempt, RETRY_WHILE_TYPING_MS);
        return;
      }
      show(next);
    };
    timer = window.setTimeout(attempt, OPENING_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [done, show, storageKey]);

  // A conversation answered from the inbox
  useEffect(() => {
    if (done) {
      return;
    }
    return onConversationReplied(() => {
      if (canShowReplyMoment(readPromptState(storageKey), Date.now())) {
        show("first_reply");
      }
    });
  }, [done, show, storageKey]);

  if (done) {
    return null;
  }

  const lock = () => {
    setMoment(null);
    router.push(FOUNDER_CHECKOUT_HREF);
  };

  return (
    <>
      <FounderBanner remaining={remaining} currency={currency} onLock={lock} />
      <FounderModal
        open={moment !== null}
        onOpenChange={(open) => !open && setMoment(null)}
        moment={moment ?? "daily"}
        remaining={remaining}
        currency={currency}
        billing={billingLine(trialEndsAt, currency, Date.now())}
        onLock={lock}
      />
    </>
  );
}

export function FounderBanner({
  remaining,
  currency,
  onLock,
}: {
  remaining: Remaining;
  currency: FounderCurrency;
  onLock: () => void;
}) {
  return (
    <div
      role="status"
      data-testid="founder-banner"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
    >
      <span className="hidden font-mono text-[11px] uppercase tracking-[0.1em] sm:inline">
        Founder price ends in
      </span>
      <span className="flex gap-1" role="timer" aria-label="Time left on the founder price">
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
      <span className="order-last min-w-0 basis-full sm:order-none sm:basis-auto sm:flex-1">
        Lock {price(FOUNDER_MONTH, currency)}/mo for as long as you stay
        <span className="hidden md:inline">
          , before new plans go to {price(REGULAR_MONTH, currency)} on {REFERENCE_PRICE_FROM}.{" "}
          <span className="opacity-80">Cancel in one click.</span>
        </span>
      </span>
      <button
        type="button"
        onClick={onLock}
        className="ml-auto rounded-full bg-primary-foreground px-3.5 py-1 text-xs font-semibold text-primary hover:opacity-90 sm:ml-0"
      >
        Lock my price →
      </button>
    </div>
  );
}

export function FounderModal({
  open,
  onOpenChange,
  moment,
  remaining,
  currency,
  billing,
  onLock,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  moment: FounderMoment;
  remaining: Remaining;
  currency: FounderCurrency;
  /** When the first payment happens, such as "$0 today, billed from Dec 29". */
  billing: string;
  onLock: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] gap-0 overflow-hidden p-0" data-testid="founder-modal">
        <div style={glowStyle} className="flex flex-col items-center gap-4 px-6 pb-6 pt-8 text-center">
          <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-primary">
            {momentLine(moment, remaining)}
          </span>
          <DialogTitle className="flex items-start gap-2">
            {REFERENCE_PRICE_STYLE === "strike" && (
              <ReferencePrice currency={currency} className="mt-3 text-xl font-medium text-muted-foreground" />
            )}
            <span style={priceStyle} className="text-[88px] font-semibold leading-[0.9] tracking-[-0.06em]">
              {price(FOUNDER_MONTH, currency)}
            </span>
            <span className="mt-3 text-lg text-muted-foreground">/mo</span>
          </DialogTitle>
          {REFERENCE_PRICE_STYLE === "from-date" && (
            <ReferencePrice
              currency={currency}
              per="/mo"
              className="font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground"
            />
          )}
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
              billing,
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
            Lock {price(FOUNDER_MONTH, currency)}/mo, add my card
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
