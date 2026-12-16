import { v } from "convex/values";

// GA4 Measurement Protocol configuration read from Convex environment variables.
// Secrets are never logged or returned to clients (see docs/production.md).
const GA4_MP_ENDPOINT = "https://www.google-analytics.com/mp/collect";
const MAX_METADATA_VALUE_LENGTH = 200;

export const STRIPE_ANALYTICS_CONSENT_METADATA_KEY = "answelAnalyticsConsent";
export const STRIPE_AD_USER_DATA_METADATA_KEY = "answelAdUserData";
export const STRIPE_AD_PERSONALIZATION_METADATA_KEY = "answelAdPersonalization";
export const STRIPE_GA_CLIENT_ID_METADATA_KEY = "answelGaClientId";
export const STRIPE_GA_SESSION_ID_METADATA_KEY = "answelGaSessionId";
export const STRIPE_UTM_SOURCE_METADATA_KEY = "answelUtmSource";
export const STRIPE_UTM_MEDIUM_METADATA_KEY = "answelUtmMedium";
export const STRIPE_UTM_CAMPAIGN_METADATA_KEY = "answelUtmCampaign";
export const STRIPE_PLAN_ITEM_ID_METADATA_KEY = "answelPlanItemId";
export const STRIPE_PLAN_ITEM_NAME_METADATA_KEY = "answelPlanItemName";
export const STRIPE_PLAN_VALUE_METADATA_KEY = "answelPlanValue";

export const checkoutAnalyticsValidator = v.object({
  analyticsConsent: v.boolean(),
  adUserDataConsent: v.optional(v.boolean()),
  adPersonalizationConsent: v.optional(v.boolean()),
  clientId: v.optional(v.string()),
  sessionId: v.optional(v.string()),
  utmSource: v.optional(v.string()),
  utmMedium: v.optional(v.string()),
  utmCampaign: v.optional(v.string()),
});

export interface CheckoutAnalyticsInput {
  analyticsConsent: boolean;
  adUserDataConsent?: boolean;
  adPersonalizationConsent?: boolean;
  clientId?: string;
  sessionId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

export interface Ga4PurchaseItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  item_category?: string;
}

export interface Ga4PurchaseEventInput {
  analyticsConsent: boolean;
  adUserDataConsent: boolean;
  adPersonalizationConsent: boolean;
  clientId?: string;
  sessionId?: string;
  transactionId: string;
  value: number;
  currency: string;
  tax?: number;
  timestampMicros?: number;
  items: Ga4PurchaseItem[];
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

export interface Ga4MeasurementProtocolPayload {
  client_id: string;
  timestamp_micros?: string;
  consent: {
    ad_user_data: "GRANTED" | "DENIED";
    ad_personalization: "GRANTED" | "DENIED";
  };
  events: Array<{
    name: "purchase";
    params: {
      transaction_id: string;
      value: number;
      currency: string;
      tax?: number;
      engagement_time_msec: number;
      session_id?: number;
      items: Ga4PurchaseItem[];
      utm_source?: string;
      utm_medium?: string;
      utm_campaign?: string;
    };
  }>;
}

export type Ga4DispatchResult =
  | { sent: true; status: number }
  | {
      sent: false;
      reason: "consent_denied" | "missing_client_id" | "not_configured" | "http_error" | "network_error";
      status?: number;
    };

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function getGa4MeasurementId(): string | undefined {
  const value = readEnv("GA4_MEASUREMENT_ID");
  if (!value || /^G-X+$/i.test(value)) {
    return undefined;
  }
  return value;
}

export function getGa4MpApiSecret(): string | undefined {
  return readEnv("GA4_MP_API_SECRET");
}

export function isGa4MeasurementProtocolConfigured(): boolean {
  return Boolean(getGa4MeasurementId() && getGa4MpApiSecret());
}

function sanitizeMetadataString(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_METADATA_VALUE_LENGTH) : undefined;
}

/**
 * Serializes browser consent and GA4 identifiers into non-PII Stripe Checkout metadata.
 * When analytics consent is refused, no identifiers or attribution are recorded.
 */
export function buildCheckoutAnalyticsMetadata(
  analytics?: CheckoutAnalyticsInput
): Record<string, string> {
  if (!analytics || !analytics.analyticsConsent) {
    return { [STRIPE_ANALYTICS_CONSENT_METADATA_KEY]: "0" };
  }
  const metadata: Record<string, string> = {
    [STRIPE_ANALYTICS_CONSENT_METADATA_KEY]: "1",
    [STRIPE_AD_USER_DATA_METADATA_KEY]: analytics.adUserDataConsent ? "1" : "0",
    [STRIPE_AD_PERSONALIZATION_METADATA_KEY]: analytics.adPersonalizationConsent ? "1" : "0",
  };
  const clientId = sanitizeMetadataString(analytics.clientId);
  const sessionId = sanitizeMetadataString(analytics.sessionId);
  if (clientId) {
    metadata[STRIPE_GA_CLIENT_ID_METADATA_KEY] = clientId;
  }
  if (sessionId && /^\d+$/.test(sessionId)) {
    metadata[STRIPE_GA_SESSION_ID_METADATA_KEY] = sessionId;
  }
  if (analytics.adUserDataConsent) {
    const utmSource = sanitizeMetadataString(analytics.utmSource);
    const utmMedium = sanitizeMetadataString(analytics.utmMedium);
    const utmCampaign = sanitizeMetadataString(analytics.utmCampaign);
    if (utmSource) {
      metadata[STRIPE_UTM_SOURCE_METADATA_KEY] = utmSource;
    }
    if (utmMedium) {
      metadata[STRIPE_UTM_MEDIUM_METADATA_KEY] = utmMedium;
    }
    if (utmCampaign) {
      metadata[STRIPE_UTM_CAMPAIGN_METADATA_KEY] = utmCampaign;
    }
  }
  return metadata;
}

export function parseCheckoutAnalyticsMetadata(
  metadata: Record<string, string> | null | undefined
): {
  analyticsConsent: boolean;
  adUserDataConsent: boolean;
  adPersonalizationConsent: boolean;
  clientId?: string;
  sessionId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
} {
  if (!metadata || metadata[STRIPE_ANALYTICS_CONSENT_METADATA_KEY] !== "1") {
    return {
      analyticsConsent: false,
      adUserDataConsent: false,
      adPersonalizationConsent: false,
    };
  }
  const adUserDataConsent = metadata[STRIPE_AD_USER_DATA_METADATA_KEY] === "1";
  const adPersonalizationConsent = metadata[STRIPE_AD_PERSONALIZATION_METADATA_KEY] === "1";
  return {
    analyticsConsent: true,
    adUserDataConsent,
    adPersonalizationConsent,
    clientId: sanitizeMetadataString(metadata[STRIPE_GA_CLIENT_ID_METADATA_KEY]),
    sessionId: sanitizeMetadataString(metadata[STRIPE_GA_SESSION_ID_METADATA_KEY]),
    ...(adUserDataConsent
      ? {
          utmSource: sanitizeMetadataString(metadata[STRIPE_UTM_SOURCE_METADATA_KEY]),
          utmMedium: sanitizeMetadataString(metadata[STRIPE_UTM_MEDIUM_METADATA_KEY]),
          utmCampaign: sanitizeMetadataString(metadata[STRIPE_UTM_CAMPAIGN_METADATA_KEY]),
        }
      : {}),
  };
}

export function buildGa4PurchasePayload(
  input: Ga4PurchaseEventInput & { clientId: string }
): Ga4MeasurementProtocolPayload {
  const sessionIdNumber =
    input.sessionId && /^\d+$/.test(input.sessionId) ? Number(input.sessionId) : undefined;
  return {
    client_id: input.clientId,
    ...(typeof input.timestampMicros === "number" && Number.isFinite(input.timestampMicros)
      ? { timestamp_micros: String(Math.floor(input.timestampMicros)) }
      : {}),
    consent: {
      ad_user_data: input.adUserDataConsent ? "GRANTED" : "DENIED",
      ad_personalization: input.adPersonalizationConsent ? "GRANTED" : "DENIED",
    },
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: input.transactionId,
          value: input.value,
          currency: input.currency.toUpperCase(),
          ...(typeof input.tax === "number" && Number.isFinite(input.tax) ? { tax: input.tax } : {}),
          engagement_time_msec: 100,
          ...(sessionIdNumber !== undefined ? { session_id: sessionIdNumber } : {}),
          items: input.items,
          ...(input.adUserDataConsent && input.utmSource ? { utm_source: input.utmSource } : {}),
          ...(input.adUserDataConsent && input.utmMedium ? { utm_medium: input.utmMedium } : {}),
          ...(input.adUserDataConsent && input.utmCampaign
            ? { utm_campaign: input.utmCampaign }
            : {}),
        },
      },
    ],
  };
}

/**
 * Dispatches a server-side GA4 `purchase` event via the official Measurement Protocol endpoint.
 * Strictly honors analytics consent and no-ops cleanly when env vars are unset.
 * Never throws so Stripe webhook handling cannot fail because of analytics.
 */
export async function sendGa4PurchaseMeasurementProtocol(
  input: Ga4PurchaseEventInput,
  options?: {
    fetchImpl?: typeof fetch;
    measurementId?: string;
    apiSecret?: string;
  }
): Promise<Ga4DispatchResult> {
  if (!input.analyticsConsent) {
    return { sent: false, reason: "consent_denied" };
  }
  const clientId = input.clientId?.trim();
  if (!clientId) {
    return { sent: false, reason: "missing_client_id" };
  }
  const measurementId = options?.measurementId ?? getGa4MeasurementId();
  const apiSecret = options?.apiSecret ?? getGa4MpApiSecret();
  if (!measurementId || !apiSecret) {
    return { sent: false, reason: "not_configured" };
  }

  const payload = buildGa4PurchasePayload({ ...input, clientId });
  const url = `${GA4_MP_ENDPOINT}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
  const fetchFn = options?.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return { sent: false, reason: "http_error", status: response.status };
    }
    return { sent: true, status: response.status };
  } catch {
    return { sent: false, reason: "network_error" };
  }
}
