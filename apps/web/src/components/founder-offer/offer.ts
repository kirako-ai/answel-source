"use client";

import { useEffect, useState } from "react";
import type { BillingBannerStatus } from "../hooks/useBillingBannerConvex";

/*
 * Founder offer in the app (#406, direction B "Big clock"). Rules of the decisions of 2026-12-14
 * and 2026-12-15: 19 instead of 29 a month (same amount in euros and dollars), kept while the
 * subscription stays active, open to any subscription until the deadline returned by billing
 * (`founder.endsAt`, FOUNDER_OFFER_ENDS_AT in packages/convex/convex/billing/config.ts, exclusive:
 * 2027-01-01T00:00:00Z). The countdown targets that deadline, never restarts, and every founder
 * component renders nothing once it is reached.
 */

export const FOUNDER_MONTH = 19;
export const REGULAR_MONTH = 29;
const DAY_MS = 24 * 60 * 60 * 1000;
// Length of the free trial (packages/convex/convex/billing/access.ts), to find its first day
const TRIAL_DAYS = 14;

/*
 * How the regular price is shown next to the founder price. $29 has never been charged, so by
 * default it reads as the price from January 1 ("$29 from Jan 1") rather than a struck-through
 * former price. Set to "strike" to go back to a small struck-through $29.
 */
export const REFERENCE_PRICE_STYLE: "from-date" | "strike" = "from-date";
export const REFERENCE_PRICE_FROM = "Jan 1";

export type FounderCurrency = "$" | "€";

export function price(amount: number, currency: FounderCurrency): string {
  return currency === "€" ? `${amount} €` : `$${amount}`;
}

/**
 * Currency of the amounts shown: the one of the workspace once it has a billing account, otherwise
 * a guess from the time zone (euros in Europe). Display only: the amounts are the same in both,
 * and the billing country chosen at checkout decides.
 */
export function founderCurrency(currency: string | null | undefined): FounderCurrency {
  if (currency) {
    return currency.toLowerCase() === "eur" ? "€" : "$";
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone.startsWith("Europe/") ? "€" : "$";
  } catch {
    return "$";
  }
}

/**
 * End of the founder offer when it should show to this member, otherwise `null`: an owner or admin
 * (billing permission) of a workspace in its free trial that has not subscribed yet, with full
 * access, while the offer is open and its next checkout would get the founder price. Hidden for
 * agents, for subscribed workspaces (at the founder price or not), and after the deadline.
 */
export function getFounderOfferEndsAt(
  billing: BillingBannerStatus | null | undefined,
  now: number
): number | null {
  if (!billing || !billing.enforced || billing.access !== "full" || !billing.canManage) {
    return null;
  }
  if (billing.status !== "trialing" && billing.status !== "none") {
    return null;
  }
  const founder = billing.founder;
  if (!founder || founder.current || !founder.atCheckout || founder.endsAt === null) {
    return null;
  }
  return now < founder.endsAt ? founder.endsAt : null;
}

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

/** Time left before the deadline, ticking every second. */
export function useCountdown(deadline: number): Remaining {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return remainingUntil(deadline, now);
}

export const pad = (n: number) => String(n).padStart(2, "0");

/*
 * Key moments of the offer screen: the first visit of the day, a conversation answered, and three
 * days before the end of the trial. At most one screen a day per member and device (kept in
 * localStorage), never on the first day of the trial, the last two moments once each.
 */
export type FounderMoment = "daily" | "first_reply" | "trial_3_days";

export interface FounderPromptState {
  lastShownDay: string | null;
  seen: FounderMoment[];
}

export const EMPTY_PROMPT_STATE: FounderPromptState = { lastShownDay: null, seen: [] };

/** Local calendar day, "2026-12-15". */
export function localDay(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Moment to show when the app opens, or `null`. */
export function pickOpeningMoment(
  state: FounderPromptState,
  now: number,
  trialEndsAt: number | null
): FounderMoment | null {
  const today = localDay(now);
  if (state.lastShownDay === today) {
    return null;
  }
  if (trialEndsAt !== null) {
    const left = trialEndsAt - now;
    if (left > 0 && left <= 3 * DAY_MS && !state.seen.includes("trial_3_days")) {
      return "trial_3_days";
    }
    // Let a new workspace settle in on its first day
    if (localDay(trialEndsAt - TRIAL_DAYS * DAY_MS) === today) {
      return null;
    }
  }
  return "daily";
}

/** Whether a conversation just answered may open the screen. */
export function canShowReplyMoment(state: FounderPromptState, now: number): boolean {
  return state.lastShownDay !== localDay(now) && !state.seen.includes("first_reply");
}

export function markShown(
  state: FounderPromptState,
  moment: FounderMoment,
  now: number
): FounderPromptState {
  return {
    lastShownDay: localDay(now),
    seen: state.seen.includes(moment) ? state.seen : [...state.seen, moment],
  };
}

export function readPromptState(key: string): FounderPromptState {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return EMPTY_PROMPT_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<FounderPromptState>;
    return {
      lastShownDay: typeof parsed.lastShownDay === "string" ? parsed.lastShownDay : null,
      seen: Array.isArray(parsed.seen) ? parsed.seen : [],
    };
  } catch {
    return EMPTY_PROMPT_STATE;
  }
}

export function writePromptState(key: string, state: FounderPromptState): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Private mode or full storage: the screen may show again, nothing else breaks
  }
}

const REPLY_EVENT = "answel:conversation-replied";

/** Called by the inbox once a reply to a conversation is sent. */
export function notifyConversationReplied(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(REPLY_EVENT));
  }
}

export function onConversationReplied(listener: () => void): () => void {
  window.addEventListener(REPLY_EVENT, listener);
  return () => window.removeEventListener(REPLY_EVENT, listener);
}

/** Whether the member is writing something (a reply draft, a form, or inside the support widget): never interrupt them. */
export function isUserTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) {
    return false;
  }
  if (el.id === "answel-widget") {
    return true;
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el.value.trim() !== "";
  }
  return el.isContentEditable && (el.textContent ?? "").trim() !== "";
}
