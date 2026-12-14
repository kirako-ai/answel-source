/*
 * answel prices, excluding tax. Source: docs/decisions.md (offer of 2026-12-05 and 2026-12-06,
 * seats and founder price of 2026-12-09, prepaid AI packs of 2026-12-09, campaign email packs of
 * 2026-12-11 and 2026-12-14, legal answers of 2026-12-08) and docs/decisions/2026-12-14-prix-fondateur-date-limite.md.
 * Same amount in euros (EEA, Switzerland, United Kingdom) and in dollars elsewhere. Change a price
 * here only after a decision.
 */
export const pricing = {
  plan: { month: 29, year: 290 },
  founder: { month: 19, year: 190, endsAt: "2026-12-31", endsAtLabel: "December 31, 2026" },
  extraSeat: { month: 9, year: 90 },
  includedSeats: 3,
  includedAiReplies: 500,
  includedCampaignEmails: 10000,
  trialCampaignEmails: 500,
  maxCampaignEmailsPerMonth: 100000,
  trialDays: 14,
  deletionAfterDays: 90,
  aiPacks: [
    { replies: 1000, price: 9 },
    { replies: 5000, price: 39 },
    { replies: 20000, price: 129 },
  ],
  aiPackValidityMonths: 12,
  emailPacks: [
    { emails: 10000, price: 9 },
    { emails: 50000, price: 39 },
    { emails: 200000, price: 129 },
  ],
  emailPackValidityMonths: 12,
} as const;

export type Currency = "usd" | "eur";
export type Period = "month" | "year";

export function formatPrice(amount: number, currency: Currency): string {
  return currency === "eur" ? `${amount} €` : `$${amount}`;
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export const FOUNDER_OFFER_ENDS_AT_MS = Date.parse(`${pricing.founder.endsAt}T23:59:59Z`);

export function isFounderOfferOpen(now: number = Date.now()): boolean {
  return now <= FOUNDER_OFFER_ENDS_AT_MS;
}
