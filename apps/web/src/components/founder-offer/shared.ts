"use client";

import { useEffect, useState } from "react";

/*
 * Founder offer in-app directions (#406, design preview only). The countdown targets the real,
 * exclusive deadline returned by billing (`founder.endsAt`, 2027-01-01T00:00:00Z): it never
 * restarts and stops at zero, where every component renders nothing.
 */
export const FOUNDER_ENDS_AT_UTC = Date.UTC(2027, 0, 1);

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

export function useCountdown(deadline: number, frozenNow?: number | null): Remaining | null {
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

/** Key moments when the upgrade screen may open, at most once a day and never twice per moment. */
export type FounderMoment = "daily" | "first_reply" | "trial_3_days";

export interface FounderOfferProps {
  remaining: Remaining | null;
  /** "$" or "€": same amounts in both currencies. */
  currency: "$" | "€";
  /** End of the free trial, already formatted ("Dec 29"). */
  trialEndsLabel: string;
  onLock: () => void;
}

export function price(amount: number, currency: "$" | "€"): string {
  return currency === "€" ? `${amount} €` : `$${amount}`;
}

export function momentLine(moment: FounderMoment, r: Remaining | null): string {
  const days = r ? r.days : 0;
  switch (moment) {
    case "first_reply":
      return "First conversation answered. Nice.";
    case "trial_3_days":
      return "Your free trial ends in 3 days.";
    default:
      return days > 1 ? `${days} days left to lock the founder price.` : "Last day to lock the founder price.";
  }
}
