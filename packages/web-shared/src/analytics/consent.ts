import { deleteCookie, readCookie, resolveSharedCookieDomain, writeCookie } from "./cookies";

export const CONSENT_COOKIE_NAME = "answel_consent";
export const CONSENT_COOKIE_VERSION = 1;
// CNIL guidance caps consent/refusal storage at 6 months (180 days).
export const CONSENT_MAX_AGE_DAYS = 180;
export const CONSENT_MAX_AGE_SECONDS = CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;
export const CONSENT_MAX_AGE_MS = CONSENT_MAX_AGE_SECONDS * 1000;

export interface ConsentPreferences {
  analytics: boolean;
  advertising: boolean;
}

export interface StoredConsent extends ConsentPreferences {
  version: typeof CONSENT_COOKIE_VERSION;
  updatedAt: number;
}

export type GoogleConsentState = "granted" | "denied";

export interface GoogleConsentParams {
  ad_storage: GoogleConsentState;
  analytics_storage: GoogleConsentState;
  ad_user_data: GoogleConsentState;
  ad_personalization: GoogleConsentState;
}

export const DEFAULT_DENIED_CONSENT: ConsentPreferences = {
  analytics: false,
  advertising: false,
};

export const DEFAULT_DENIED_GOOGLE_CONSENT: GoogleConsentParams = {
  ad_storage: "denied",
  analytics_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
};

export function toGoogleConsentParams(preferences: ConsentPreferences): GoogleConsentParams {
  const analyticsState: GoogleConsentState = preferences.analytics ? "granted" : "denied";
  const adState: GoogleConsentState = preferences.advertising ? "granted" : "denied";
  return {
    ad_storage: adState,
    analytics_storage: analyticsState,
    ad_user_data: adState,
    ad_personalization: adState,
  };
}

export function serializeConsent(preferences: ConsentPreferences, now = Date.now()): string {
  const payload: StoredConsent = {
    version: CONSENT_COOKIE_VERSION,
    analytics: Boolean(preferences.analytics),
    advertising: Boolean(preferences.advertising),
    updatedAt: now,
  };
  return JSON.stringify(payload);
}

export function parseConsent(raw: string | null | undefined, now = Date.now()): StoredConsent | null {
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
  const candidate = parsed as Partial<StoredConsent>;
  if (
    candidate.version !== CONSENT_COOKIE_VERSION ||
    typeof candidate.analytics !== "boolean" ||
    typeof candidate.advertising !== "boolean" ||
    typeof candidate.updatedAt !== "number" ||
    !Number.isFinite(candidate.updatedAt)
  ) {
    return null;
  }
  if (candidate.updatedAt > now + 60_000) {
    return null;
  }
  if (now - candidate.updatedAt > CONSENT_MAX_AGE_MS) {
    return null;
  }
  return {
    version: CONSENT_COOKIE_VERSION,
    analytics: candidate.analytics,
    advertising: candidate.advertising,
    updatedAt: candidate.updatedAt,
  };
}

export function readStoredConsent(now = Date.now(), cookieString?: string): StoredConsent | null {
  return parseConsent(readCookie(CONSENT_COOKIE_NAME, cookieString), now);
}

export function saveStoredConsent(
  preferences: ConsentPreferences,
  options?: { now?: number; hostname?: string }
): StoredConsent {
  const now = options?.now ?? Date.now();
  const payload: StoredConsent = {
    version: CONSENT_COOKIE_VERSION,
    analytics: Boolean(preferences.analytics),
    advertising: Boolean(preferences.advertising),
    updatedAt: now,
  };
  writeCookie(CONSENT_COOKIE_NAME, JSON.stringify(payload), {
    maxAgeSeconds: CONSENT_MAX_AGE_SECONDS,
    domain: resolveSharedCookieDomain(options?.hostname),
  });
  return payload;
}

export function clearStoredConsent(hostname?: string): void {
  deleteCookie(CONSENT_COOKIE_NAME, { domain: resolveSharedCookieDomain(hostname) });
}

/** First-party cookie marking a browser used by the Kirako team (#434). */
export const INTERNAL_TRAFFIC_COOKIE_NAME = "answel_internal";

export interface ConsentBootstrapOptions {
  excludedPathPrefixes?: readonly string[];
  excludedHosts?: readonly string[];
}

/**
 * Synchronous inline script placed in <head> before any Google tag loads.
 * Sets Google Consent Mode v2 defaults to "denied", enables url_passthrough and
 * ads_data_redaction, and immediately applies any valid returning-visitor choice
 * from the shared .answel.com cookie.
 */
export function buildConsentBootstrapScript(options?: ConsentBootstrapOptions): string {
  const prefixes = JSON.stringify(options?.excludedPathPrefixes ?? []);
  const hosts = JSON.stringify((options?.excludedHosts ?? []).map((h) => h.toLowerCase()));
  return [
    "(function(){",
    "try{",
    `var p=${prefixes};var h=${hosts};`,
    "var path=location.pathname||'';var host=(location.hostname||'').toLowerCase();",
    "for(var i=0;i<p.length;i++){if(path===p[i]||path.indexOf(p[i]+'/')===0)return;}",
    "for(var j=0;j<h.length;j++){if(host===h[j])return;}",
    "window.dataLayer=window.dataLayer||[];",
    "window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};",
    "window.gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',wait_for_update:500});",
    "window.gtag('set','url_passthrough',true);",
    "window.gtag('set','ads_data_redaction',true);",
    "window.__answelConsentDefaultSet=true;",
    // Kirako's own visits (#434): ?internal=1 marks this browser for 2 years, ?internal=0 unmarks it.
    // GA4's "Internal Traffic" data filter then drops events carrying traffic_type=internal.
    "var dom=(host==='answel.com'||/\\.answel\\.com$/.test(host))?';domain=.answel.com':'';",
    `var im=/[?&]internal=([01])(&|$)/.exec(location.search||'');`,
    `if(im){document.cookie='${INTERNAL_TRAFFIC_COOKIE_NAME}='+(im[1]==='1'?'1;max-age=63072000':';max-age=0')+';path=/;SameSite=Lax;Secure'+dom;}`,
    `if((';'+(document.cookie||'').replace(/\\s/g,'')+';').indexOf(';${INTERNAL_TRAFFIC_COOKIE_NAME}=1;')>=0){window.gtag('set',{traffic_type:'internal'});}`,
    `var prefix='${CONSENT_COOKIE_NAME}=';var parts=(document.cookie||'').split(';');`,
    "for(var k=0;k<parts.length;k++){",
    "var c=parts[k].trim();",
    "if(c.indexOf(prefix)===0){",
    "var raw=decodeURIComponent(c.slice(prefix.length));",
    "var d=JSON.parse(raw);",
    `if(d&&d.version===${CONSENT_COOKIE_VERSION}&&typeof d.analytics==='boolean'&&typeof d.advertising==='boolean'&&typeof d.updatedAt==='number'&&(Date.now()-d.updatedAt)<=${CONSENT_MAX_AGE_MS}){`,
    "window.gtag('consent','update',{",
    "ad_storage:d.advertising?'granted':'denied',",
    "analytics_storage:d.analytics?'granted':'denied',",
    "ad_user_data:d.advertising?'granted':'denied',",
    "ad_personalization:d.advertising?'granted':'denied'",
    "});",
    "}break;}",
    "}",
    "}catch(e){}",
    "})();",
  ].join("");
}
