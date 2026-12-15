"use client";

import { useEffect, useState } from "react";
import { FOUNDER_OFFER_ENDS_AT_MS, formatCount, pricing } from "@/lib/pricing";

/*
 * Founder offer design directions (#406, preview only). The countdown always targets the real
 * deadline of the decision of 2026-12-14: the offer is open while now < 2027-01-01T00:00:00Z.
 * It never restarts, never depends on the visitor and stops at zero.
 */
export const FOUNDER_DEADLINE_MS = FOUNDER_OFFER_ENDS_AT_MS + 1000;

export interface Remaining {
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function remainingUntil(deadline: number, now: number): Remaining {
  const ms = Math.max(0, deadline - now);
  const total = Math.floor(ms / 1000);
  return {
    done: ms === 0,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * Time left before the deadline, ticking every second. `null` before hydration (static export).
 * `frozenNow` pins the clock, for screenshots and for previewing the closed state.
 */
export function useCountdown(deadline: number = FOUNDER_DEADLINE_MS, frozenNow?: number | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (frozenNow != null) {
      setNow(frozenNow);
      return;
    }
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [frozenNow]);
  return now === null ? null : remainingUntil(deadline, now);
}

export const pad = (n: number) => String(n).padStart(2, "0");

export function compact(r: Remaining | null): string {
  if (!r) return "--d --:--:--";
  return `${r.days}d ${pad(r.hours)}:${pad(r.minutes)}:${pad(r.seconds)}`;
}

const founder = pricing.founder;
const plan = pricing.plan;

// Every claim the directions make, in one place, all taken from lib/pricing.ts and the decisions.
export const offer = {
  founderMonth: founder.month,
  founderYear: founder.year,
  regularMonth: plan.month,
  regularYear: plan.year,
  savedPerYear: (plan.month - founder.month) * 12,
  deadlineLabel: "December 31, 2026, 23:59 UTC",
  deadlineShort: "Dec 31, 23:59 UTC",
  trialDays: pricing.trialDays,
  included: [
    `${pricing.includedSeats} seats`,
    `${formatCount(pricing.includedAiReplies)} AI replies / month`,
    `${formatCount(pricing.includedCampaignEmails)} campaign emails / month`,
    "Chat widget and shared inbox",
    "Help center and tickets",
    "Product tours, surveys, checklists",
    "Email, in-app and push campaigns",
    "iOS and Android apps",
    "REST API, webhooks and MCP server",
    "Open source, AGPL-3.0",
  ],
  faq: [
    {
      q: "Is the deadline real?",
      a: `Yes. The founder price is open to every workspace that subscribes by December 31, 2026, 23:59 UTC. The countdown on this page counts down to that moment, the same for everyone, and it will not be extended or restarted. From January 1, 2027, the plan is $${plan.month}/month.`,
    },
    {
      q: "How long do I keep $19/month?",
      a: "For as long as your subscription stays active. If a payment fails and you fix it within 90 days, you keep it. If you cancel, or after a full refund or a chargeback, a new subscription is at the regular price.",
    },
    {
      q: "Do I pay anything during the trial?",
      a: `No. The ${pricing.trialDays}-day trial needs no card. When you add a card to lock the price, nothing is charged until your trial ends (as long as more than 48 hours of trial remain; otherwise the first month starts right away). You can cancel in one click.`,
    },
    {
      q: "What does the founder price cover?",
      a: `The plan itself: every feature, ${pricing.includedSeats} seats, ${formatCount(pricing.includedAiReplies)} AI replies and ${formatCount(pricing.includedCampaignEmails)} campaign emails a month. Extra seats ($${pricing.extraSeat.month}/month) and prepaid packs stay at their regular price.`,
    },
    {
      q: "Euros or dollars?",
      a: `Same amount in both: ${founder.month} € in the European Economic Area, Switzerland and the United Kingdom, $${founder.month} elsewhere, excluding tax.`,
    },
  ],
};
