// Billing configuration, read from Convex environment variables (see docs/facturation-stripe.md).
// Values are never logged or returned to clients.

export type BillingInterval = "month" | "year";

// Permission needed to subscribe or open the Stripe portal. Workspaces created at sign-up have
// an admin and no owner, so the owner-only `settings.billing` would lock them out.
export const BILLING_MANAGE_PERMISSION = "settings.workspace" as const;

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function getStripeSecretKey(): string | undefined {
  return readEnv("STRIPE_SECRET_KEY");
}

export function getStripeWebhookSecret(): string | undefined {
  return readEnv("STRIPE_WEBHOOK_SECRET");
}

export type BillingCurrency = "eur" | "usd";

// Billing countries charged in euros: the European Economic Area, Switzerland and the United
// Kingdom (decided 2026-12-08). Every other country is charged in US dollars.
export const EURO_BILLING_COUNTRIES: readonly string[] = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "CH", "GB",
];

/** Currency of the plan for an ISO 3166-1 alpha-2 billing country. */
export function currencyForBillingCountry(country: string): BillingCurrency {
  return EURO_BILLING_COUNTRIES.includes(country.trim().toUpperCase()) ? "eur" : "usd";
}

/** Multi-currency Stripe price (USD by default, EUR option) for the base plan. */
export function getStripePriceId(interval: BillingInterval): string | undefined {
  return readEnv(interval === "year" ? "STRIPE_PRICE_ID_YEARLY" : "STRIPE_PRICE_ID_MONTHLY");
}

// Seats included in the plan. Each member beyond them is a paid seat (decided 2026-12-06).
export const INCLUDED_SEATS = 3;

/** Paid seats for a workspace with `memberCount` members. */
export function extraSeats(memberCount: number): number {
  return Math.max(0, memberCount - INCLUDED_SEATS);
}

/** Multi-currency Stripe price of one extra seat: 9 per month or 90 per year. */
export function getSeatPriceId(interval: BillingInterval): string | undefined {
  return readEnv(
    interval === "year" ? "STRIPE_PRICE_ID_SEAT_YEARLY" : "STRIPE_PRICE_ID_SEAT_MONTHLY"
  );
}

/** Every configured seat price, to recognise the seat item of a subscription. */
export function getSeatPriceIds(): string[] {
  return [getSeatPriceId("month"), getSeatPriceId("year")].filter(
    (id): id is string => id !== undefined
  );
}

// Founder pricing: 19 per month or 190 per year for as long as the subscription stays active,
// open to any workspace that subscribes through December 31, 2026 UTC (decided 2026-12-14,
// replacing the 100-workspace cap). Optional: without the founder prices, nobody gets the offer.
export const FOUNDER_OFFER_ENDS_AT = Date.UTC(2027, 0, 1);

// Amounts of the base plan, excluding taxes, in euros or US dollars (same figures in both).
// The Stripe prices hold the real amounts; these are for the texts (e-mails).
export const PLAN_PRICES = {
  standard: { month: 29, year: 290 },
  founder: { month: 19, year: 190 },
} as const;

export function isWithinFounderOfferWindow(now = Date.now()): boolean {
  return now < FOUNDER_OFFER_ENDS_AT;
}

/** Multi-currency Stripe founder price of the base plan. */
export function getFounderPriceId(interval: BillingInterval): string | undefined {
  return readEnv(
    interval === "year" ? "STRIPE_PRICE_ID_FOUNDER_YEARLY" : "STRIPE_PRICE_ID_FOUNDER_MONTHLY"
  );
}

export function getFounderPriceIds(): string[] {
  return [getFounderPriceId("month"), getFounderPriceId("year")].filter(
    (id): id is string => id !== undefined
  );
}

export function isFounderOfferConfigured(): boolean {
  return Boolean(getFounderPriceId("month") && getFounderPriceId("year"));
}

// Prepaid packs of AI replies beyond the 500 included each month (#49, decided 2026-12-09).
// Valid 12 months from purchase. Optional: without their prices, the AI stops at the quota.
export const AI_REPLY_PACKS = [
  { key: "1000", responses: 1_000, amount: 9 },
  { key: "5000", responses: 5_000, amount: 39 },
  { key: "20000", responses: 20_000, amount: 129 },
] as const;

export type AIReplyPackKey = (typeof AI_REPLY_PACKS)[number]["key"];

export const AI_REPLY_PACK_VALIDITY_MONTHS = 12;

export function findAIReplyPack(key: string) {
  return AI_REPLY_PACKS.find((pack) => pack.key === key);
}

/** Multi-currency one-time Stripe price of a pack (USD, EUR option). */
export function getAIReplyPackPriceId(key: AIReplyPackKey): string | undefined {
  return readEnv(`STRIPE_PRICE_ID_AI_PACK_${key}`);
}

export function areAIReplyPacksConfigured(): boolean {
  return AI_REPLY_PACKS.every((pack) => getAIReplyPackPriceId(pack.key) !== undefined);
}

// Prepaid packs of campaign and series e-mails beyond the 10,000 included each period (#184,
// decided 2026-12-11). Valid 12 months from purchase. Optional: without their prices, sending
// stops at the included e-mails.
export const EMAIL_PACKS = [
  { key: "10000", emails: 10_000, amount: 9 },
  { key: "50000", emails: 50_000, amount: 39 },
  { key: "200000", emails: 200_000, amount: 129 },
] as const;

export type EmailPackKey = (typeof EMAIL_PACKS)[number]["key"];

export const EMAIL_PACK_VALIDITY_MONTHS = 12;

export function findEmailPack(key: string) {
  return EMAIL_PACKS.find((pack) => pack.key === key);
}

/** Multi-currency one-time Stripe price of an e-mail pack (USD, EUR option). */
export function getEmailPackPriceId(key: EmailPackKey): string | undefined {
  return readEnv(`STRIPE_PRICE_ID_EMAIL_PACK_${key}`);
}

export function areEmailPacksConfigured(): boolean {
  return EMAIL_PACKS.every((pack) => getEmailPackPriceId(pack.key) !== undefined);
}

/** Customer portal configuration to use instead of the account's default one. Optional. */
export function getStripePortalConfigurationId(): string | undefined {
  return readEnv("STRIPE_PORTAL_CONFIGURATION_ID");
}

export function getWebAppBaseUrl(): string | undefined {
  return readEnv("ANSWEL_WEB_APP_URL")?.replace(/\/+$/, "");
}

/** Everything Checkout and the portal need is set. */
export function isBillingConfigured(): boolean {
  return Boolean(
    getStripeSecretKey() &&
      getStripePriceId("month") &&
      getStripePriceId("year") &&
      getSeatPriceId("month") &&
      getSeatPriceId("year") &&
      getWebAppBaseUrl()
  );
}

export function billingSettingsUrl(baseUrl: string, checkout?: "success" | "canceled"): string {
  const url = `${baseUrl}/settings?section=billing`;
  if (checkout === "success") {
    return `${url}&checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  }
  return checkout ? `${url}&checkout=${checkout}` : url;
}

// Metadata key set on Stripe customers and subscriptions created by answel. answel has its own
// Stripe account, but events without it and not matching a known subscription or customer
// (one created by hand in the dashboard, for instance) are still ignored.
export const STRIPE_WORKSPACE_METADATA_KEY = "answelWorkspaceId";
