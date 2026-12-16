import { deleteCookie, readCookie, resolveSharedCookieDomain, writeCookie } from "./cookies";

export const ATTRIBUTION_COOKIE_NAME = "answel_attr";
// 90-day attribution window for paid acquisition campaigns.
export const ATTRIBUTION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const MAX_PARAM_LENGTH = 200;

export const ATTRIBUTION_QUERY_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "gbraid",
  "wbraid",
  "twclid",
] as const;

export type AttributionQueryKey = (typeof ATTRIBUTION_QUERY_KEYS)[number];

export interface AttributionData {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  twclid?: string;
  landing_page?: string;
  captured_at?: number;
}

function sanitizeParam(raw: string | null): string | undefined {
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, MAX_PARAM_LENGTH);
}

/**
 * Extracts UTM parameters and click IDs (gclid, gbraid, wbraid, twclid) from a URL search string.
 * Returns null when none of the tracked attribution parameters are present.
 */
export function extractAttributionFromSearch(
  search: string,
  pathname?: string,
  now = Date.now()
): AttributionData | null {
  if (!search) {
    return null;
  }
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const extracted: AttributionData = {};
  let hasAny = false;

  for (const key of ATTRIBUTION_QUERY_KEYS) {
    const value = sanitizeParam(params.get(key));
    if (value) {
      extracted[key] = value;
      hasAny = true;
    }
  }
  if (!hasAny) {
    return null;
  }
  if (pathname) {
    extracted.landing_page = pathname.slice(0, MAX_PARAM_LENGTH);
  }
  extracted.captured_at = now;
  return extracted;
}

export function parseAttributionCookie(raw: string | null | undefined): AttributionData | null {
  if (!raw) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") {
    return null;
  }
  const candidate = parsed as Record<string, unknown>;
  const cleaned: AttributionData = {};
  let hasAny = false;
  for (const key of ATTRIBUTION_QUERY_KEYS) {
    if (typeof candidate[key] === "string" && candidate[key].trim()) {
      cleaned[key] = candidate[key].trim().slice(0, MAX_PARAM_LENGTH);
      hasAny = true;
    }
  }
  if (!hasAny) {
    return null;
  }
  if (typeof candidate.landing_page === "string" && candidate.landing_page.trim()) {
    cleaned.landing_page = candidate.landing_page.trim().slice(0, MAX_PARAM_LENGTH);
  }
  if (typeof candidate.captured_at === "number" && Number.isFinite(candidate.captured_at)) {
    cleaned.captured_at = candidate.captured_at;
  }
  return cleaned;
}

export function readStoredAttribution(cookieString?: string): AttributionData | null {
  return parseAttributionCookie(readCookie(ATTRIBUTION_COOKIE_NAME, cookieString));
}

/**
 * Persists attribution into a first-party cookie on .answel.com ONLY when advertising consent
 * is granted. Returns false and writes nothing when advertising consent is denied.
 */
export function saveStoredAttribution(
  data: AttributionData,
  advertisingConsent: boolean,
  hostname?: string
): boolean {
  if (!advertisingConsent) {
    return false;
  }
  writeCookie(ATTRIBUTION_COOKIE_NAME, JSON.stringify(data), {
    maxAgeSeconds: ATTRIBUTION_MAX_AGE_SECONDS,
    domain: resolveSharedCookieDomain(hostname),
  });
  return true;
}

export function clearStoredAttribution(hostname?: string): void {
  deleteCookie(ATTRIBUTION_COOKIE_NAME, { domain: resolveSharedCookieDomain(hostname) });
}

export function toEventAttributionParams(
  data: AttributionData | null,
  advertisingConsent: boolean
): Record<string, string> {
  if (!advertisingConsent || !data) {
    return {};
  }
  const params: Record<string, string> = {};
  for (const key of ATTRIBUTION_QUERY_KEYS) {
    const value = data[key];
    if (value) {
      params[key] = value;
    }
  }
  return params;
}
