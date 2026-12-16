import {
  clearStoredAttribution,
  extractAttributionFromSearch,
  readStoredAttribution,
  saveStoredAttribution,
  toEventAttributionParams,
  type AttributionData,
} from "./attribution";
import {
  DEFAULT_DENIED_CONSENT,
  DEFAULT_DENIED_GOOGLE_CONSENT,
  readStoredConsent,
  saveStoredConsent,
  toGoogleConsentParams,
  type ConsentPreferences,
} from "./consent";
import { claimEventOnce } from "./dedup";
import { hashEmailForEnhancedConversions } from "./enhancedConversions";
import { parseGaClientId, parseGaSessionId } from "./gaCookies";

export const GTM_SCRIPT_ID = "answel-gtm-script";
export const GTAG_SCRIPT_ID = "answel-gtag-script";
export const X_PIXEL_SCRIPT_ID = "answel-x-pixel-script";

export interface AnalyticsConfig {
  gtmId?: string;
  gaMeasurementId?: string;
  xPixelId?: string;
  xSignupEventId?: string;
  xPurchaseEventId?: string;
  excludedPathPrefixes?: readonly string[];
}

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  item_category?: string;
  item_variant?: string;
}

export interface PageViewInput {
  path: string;
  title?: string;
  location?: string;
}

export interface CtaClickInput {
  location: string;
  label: string;
  destination: string;
  plan?: string;
}

export interface SignUpInput {
  method: "email" | "google" | "github" | "apple";
  userId: string;
  email?: string;
}

export interface BeginCheckoutInput {
  currency: string;
  value: number;
  items: AnalyticsItem[];
}

export interface PurchaseInput {
  transactionId: string;
  value: number;
  currency: string;
  tax?: number;
  items: AnalyticsItem[];
  email?: string;
}

export interface GenerateLeadInput {
  currency?: string;
  value?: number;
  leadType?: string;
}

export interface CheckoutAnalyticsContext {
  analyticsConsent: boolean;
  adUserDataConsent?: boolean;
  adPersonalizationConsent?: boolean;
  clientId?: string;
  sessionId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

export interface AnalyticsUiSnapshot {
  enabled: boolean;
  consent: ConsentPreferences;
  hasSavedChoice: boolean;
  settingsOpen: boolean;
}

type GtagFn = (...args: unknown[]) => void;

type TwqFn = ((...args: unknown[]) => void) & {
  exe?: (...args: unknown[]) => void;
  queue?: unknown[][];
  version?: string;
};

interface AnalyticsWindow extends Window {
  dataLayer?: unknown[];
  gtag?: GtagFn;
  twq?: TwqFn;
  __answelConsentDefaultSet?: boolean;
}

const SENSITIVE_QUERY_PARAMS = new Set([
  "code",
  "token",
  "state",
  "email",
  "otp",
  "secret",
  "key",
  "session_id",
  "invite",
  "invitation",
]);

function normalizeId(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return undefined;
  }
  // Reject unconfigured placeholder strings from docs/templates.
  if (/^(?:GTM|G)-X+$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function readPublicAnalyticsConfig(
  env: Record<string, string | undefined>,
  excludedPathPrefixes?: readonly string[]
): AnalyticsConfig {
  return {
    gtmId: normalizeId(env.NEXT_PUBLIC_GTM_ID),
    gaMeasurementId: normalizeId(env.NEXT_PUBLIC_GA_MEASUREMENT_ID),
    xPixelId: normalizeId(env.NEXT_PUBLIC_X_PIXEL_ID),
    xSignupEventId: normalizeId(env.NEXT_PUBLIC_X_SIGNUP_EVENT_ID),
    xPurchaseEventId: normalizeId(env.NEXT_PUBLIC_X_PURCHASE_EVENT_ID),
    excludedPathPrefixes,
  };
}

export function isAnalyticsConfigured(config: AnalyticsConfig): boolean {
  return Boolean(config.gtmId || config.gaMeasurementId || config.xPixelId);
}

export function isPathExcluded(
  pathname: string,
  excludedPathPrefixes?: readonly string[]
): boolean {
  if (!excludedPathPrefixes || excludedPathPrefixes.length === 0) {
    return false;
  }
  const normalized = pathname || "/";
  return excludedPathPrefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function sanitizeUrlForAnalytics(href: string): string {
  try {
    const parsed = new URL(href);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return href.split("?")[0] ?? href;
  }
}

function getAnalyticsWindow(): AnalyticsWindow | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window as AnalyticsWindow;
}

function appendScript(id: string, src: string): void {
  if (typeof document === "undefined") {
    return;
  }
  if (document.getElementById(id)) {
    return;
  }
  const script = document.createElement("script");
  script.id = id;
  script.async = true;
  script.src = src;
  (document.head ?? document.body ?? document.documentElement).appendChild(script);
}

export class AnalyticsController {
  private readonly config: AnalyticsConfig;
  private consent: ConsentPreferences = { ...DEFAULT_DENIED_CONSENT };
  private hasSavedChoice = false;
  private settingsOpen = false;
  private initialized = false;
  private googleLoaded = false;
  private xPixelLoaded = false;
  private xInitialPageViewSent = false;
  private pendingAttribution: AttributionData | null = null;
  private lastPagePath: string | null = null;
  private readonly listeners = new Set<() => void>();
  private snapshotCache: AnalyticsUiSnapshot | null = null;

  constructor(config: AnalyticsConfig) {
    this.config = config;
  }

  public isEnabled(): boolean {
    return isAnalyticsConfigured(this.config);
  }

  public isActiveOnPath(pathname: string): boolean {
    return this.isEnabled() && !isPathExcluded(pathname, this.config.excludedPathPrefixes);
  }

  public getSnapshot(): AnalyticsUiSnapshot {
    if (!this.snapshotCache) {
      this.snapshotCache = {
        enabled: this.isEnabled(),
        consent: { ...this.consent },
        hasSavedChoice: this.hasSavedChoice,
        settingsOpen: this.settingsOpen,
      };
    }
    return this.snapshotCache;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.snapshotCache = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  public openSettings(): void {
    if (!this.isEnabled()) {
      return;
    }
    this.settingsOpen = true;
    this.emitChange();
  }

  public closeSettings(): void {
    if (!this.settingsOpen) {
      return;
    }
    this.settingsOpen = false;
    this.emitChange();
  }

  private ensureGtag(): GtagFn | null {
    const win = getAnalyticsWindow();
    if (!win) {
      return null;
    }
    win.dataLayer = win.dataLayer ?? [];
    if (typeof win.gtag !== "function") {
      win.gtag = function gtag() {
        // Google's gtag expects the Arguments object pushed to dataLayer.
        // eslint-disable-next-line prefer-rest-params
        win.dataLayer?.push(arguments);
      };
    }
    return win.gtag;
  }

  private ensureConsentDefault(): void {
    const win = getAnalyticsWindow();
    if (!win) {
      return;
    }
    const gtag = this.ensureGtag();
    if (!gtag) {
      return;
    }
    if (!win.__answelConsentDefaultSet) {
      gtag("consent", "default", {
        ...DEFAULT_DENIED_GOOGLE_CONSENT,
        wait_for_update: 500,
      });
      gtag("set", "url_passthrough", true);
      gtag("set", "ads_data_redaction", true);
      win.__answelConsentDefaultSet = true;
    }
  }

  private loadGoogleTag(): void {
    if (this.googleLoaded) {
      return;
    }
    const win = getAnalyticsWindow();
    if (!win) {
      return;
    }
    // Always enforce Consent Mode v2 default denied before any Google script loads.
    this.ensureConsentDefault();

    // Single Google entry point: prefer GTM when configured; fall back to gtag.js only when GTM is absent.
    if (this.config.gtmId) {
      win.dataLayer = win.dataLayer ?? [];
      win.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(
        GTM_SCRIPT_ID,
        `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(this.config.gtmId)}`
      );
      this.googleLoaded = true;
      return;
    }

    if (this.config.gaMeasurementId) {
      const gtag = this.ensureGtag();
      appendScript(
        GTAG_SCRIPT_ID,
        `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(this.config.gaMeasurementId)}`
      );
      gtag?.("js", new Date());
      gtag?.("config", this.config.gaMeasurementId, {
        send_page_view: false,
        cookie_domain: "auto",
        allow_google_signals: false,
      });
      this.googleLoaded = true;
    }
  }

  private loadXPixelIfConsented(): void {
    if (this.xPixelLoaded || !this.config.xPixelId || !this.consent.advertising) {
      return;
    }
    const win = getAnalyticsWindow();
    if (!win) {
      return;
    }
    if (!win.twq) {
      const twq: TwqFn = function twq(...args: unknown[]) {
        const fn = win.twq;
        if (fn?.exe) {
          fn.exe(...args);
        } else {
          fn?.queue?.push(args);
        }
      };
      twq.version = "1.1";
      twq.queue = [];
      win.twq = twq;
    }
    appendScript(X_PIXEL_SCRIPT_ID, "https://static.ads-twitter.com/uwt.js");
    win.twq("config", this.config.xPixelId);
    this.xPixelLoaded = true;
    // X Pixel v1.1 sends an initial PageView on twq('config', pixelId).
    this.xInitialPageViewSent = true;
  }

  private captureLandingAttribution(search: string, pathname: string): void {
    const incoming = extractAttributionFromSearch(search, pathname);
    if (!incoming) {
      return;
    }
    if (this.consent.advertising) {
      saveStoredAttribution(incoming, true);
      this.pendingAttribution = null;
    } else if (!this.hasSavedChoice) {
      // Hold in memory only until the visitor answers the banner on this page.
      this.pendingAttribution = incoming;
    }
  }

  private getActiveAttribution(): AttributionData | null {
    if (!this.consent.advertising) {
      return null;
    }
    return readStoredAttribution();
  }

  public init(options?: { pathname?: string; search?: string }): void {
    if (this.initialized) {
      return;
    }
    const win = getAnalyticsWindow();
    if (!win || !this.isEnabled()) {
      return;
    }
    const pathname = options?.pathname ?? win.location.pathname;
    if (isPathExcluded(pathname, this.config.excludedPathPrefixes)) {
      return;
    }

    this.initialized = true;
    this.ensureConsentDefault();

    const stored = readStoredConsent();
    if (stored) {
      this.consent = { analytics: stored.analytics, advertising: stored.advertising };
      this.hasSavedChoice = true;
      const gtag = this.ensureGtag();
      gtag?.("consent", "update", toGoogleConsentParams(this.consent));
    } else {
      this.consent = { ...DEFAULT_DENIED_CONSENT };
      this.hasSavedChoice = false;
    }

    this.captureLandingAttribution(options?.search ?? win.location.search, pathname);

    if (this.config.gtmId || this.config.gaMeasurementId) {
      this.loadGoogleTag();
    }
    this.loadXPixelIfConsented();
    this.emitChange();
  }

  public updateConsent(preferences: ConsentPreferences): void {
    if (!this.isEnabled()) {
      return;
    }
    const next: ConsentPreferences = {
      analytics: Boolean(preferences.analytics),
      advertising: Boolean(preferences.advertising),
    };
    this.consent = next;
    this.hasSavedChoice = true;
    this.settingsOpen = false;
    saveStoredConsent(next);

    this.ensureConsentDefault();
    const gtag = this.ensureGtag();
    gtag?.("consent", "update", toGoogleConsentParams(next));

    if (next.advertising) {
      if (this.pendingAttribution) {
        saveStoredAttribution(this.pendingAttribution, true);
        this.pendingAttribution = null;
      }
      this.loadXPixelIfConsented();
    } else {
      this.pendingAttribution = null;
      clearStoredAttribution();
      gtag?.("set", "user_data", null);
    }

    this.emitChange();
  }

  private pushGoogleEvent(
    eventName: string,
    params: Record<string, unknown>,
    ecommerce?: Record<string, unknown>
  ): void {
    const win = getAnalyticsWindow();
    if (!win || (!this.config.gtmId && !this.config.gaMeasurementId)) {
      return;
    }
    if (this.config.gtmId) {
      win.dataLayer = win.dataLayer ?? [];
      if (ecommerce) {
        // Google's GTM GA4 ecommerce spec requires clearing previous ecommerce state first.
        win.dataLayer.push({ ecommerce: null });
        win.dataLayer.push({ event: eventName, ecommerce, ...params });
      } else {
        win.dataLayer.push({ event: eventName, ...params });
      }
      return;
    }
    const gtag = this.ensureGtag();
    gtag?.("event", eventName, ecommerce ? { ...ecommerce, ...params } : params);
  }

  private async maybeSetEnhancedConversionEmail(email?: string): Promise<void> {
    if (!email || !this.consent.advertising) {
      return;
    }
    const hashed = await hashEmailForEnhancedConversions(email);
    if (!hashed) {
      return;
    }
    const gtag = this.ensureGtag();
    gtag?.("set", "user_data", { sha256_email_address: hashed });
  }

  public trackPageView(input: PageViewInput): void {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(input.path)) {
      return;
    }
    if (!this.initialized) {
      this.init({ pathname: input.path, search: win.location.search });
    } else {
      this.captureLandingAttribution(win.location.search, input.path);
    }
    const cleanLocation = sanitizeUrlForAnalytics(input.location ?? win.location.href);
    const title = input.title ?? (typeof document !== "undefined" ? document.title : "");
    const isRepeatPath = this.lastPagePath === input.path;
    this.lastPagePath = input.path;
    if (isRepeatPath) {
      return;
    }

    const eventName = this.config.gtmId ? "answel_page_view" : "page_view";
    this.pushGoogleEvent(eventName, {
      page_path: input.path,
      page_location: cleanLocation,
      page_title: title,
    });

    if (this.xPixelLoaded && this.consent.advertising && win.twq) {
      if (this.xInitialPageViewSent) {
        this.xInitialPageViewSent = false;
      } else {
        win.twq("track", "PageView");
      }
    }
  }

  public trackCtaClick(input: CtaClickInput): void {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return;
    }
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("cta_click", {
      cta_location: input.location,
      cta_label: input.label,
      cta_destination: input.destination,
      ...(input.plan ? { plan: input.plan } : {}),
      ...attribution,
    });
  }

  public trackFounderView(input: { offerOpen: boolean }): void {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return;
    }
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("view_founder_offer", {
      offer_open: input.offerOpen,
      ...attribution,
    });
  }

  public async trackSignUp(input: SignUpInput): Promise<boolean> {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return false;
    }
    if (!claimEventOnce(`sign_up:${input.userId}`)) {
      return false;
    }
    await this.maybeSetEnhancedConversionEmail(input.email);
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("sign_up", {
      method: input.method,
      ...attribution,
    });
    if (this.consent.advertising && this.config.xPixelId && this.config.xSignupEventId) {
      this.loadXPixelIfConsented();
      win.twq?.("event", this.config.xSignupEventId, {
        conversion_id: `signup_${input.userId}`,
      });
    }
    return true;
  }

  public trackBeginCheckout(input: BeginCheckoutInput): void {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return;
    }
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("begin_checkout", attribution, {
      currency: input.currency.toUpperCase(),
      value: input.value,
      items: input.items,
    });
  }

  public async trackPurchase(input: PurchaseInput): Promise<boolean> {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return false;
    }
    if (!claimEventOnce(`purchase:${input.transactionId}`)) {
      return false;
    }
    await this.maybeSetEnhancedConversionEmail(input.email);
    const currency = input.currency.toUpperCase();
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("purchase", attribution, {
      transaction_id: input.transactionId,
      value: input.value,
      currency,
      ...(typeof input.tax === "number" ? { tax: input.tax } : {}),
      items: input.items,
    });
    if (this.consent.advertising && this.config.xPixelId && this.config.xPurchaseEventId) {
      this.loadXPixelIfConsented();
      win.twq?.("event", this.config.xPurchaseEventId, {
        value: input.value,
        currency,
        conversion_id: input.transactionId,
      });
    }
    return true;
  }

  public trackGenerateLead(input: GenerateLeadInput): void {
    const win = getAnalyticsWindow();
    if (!win || !this.isActiveOnPath(win.location.pathname)) {
      return;
    }
    const attribution = toEventAttributionParams(
      this.getActiveAttribution(),
      this.consent.advertising
    );
    this.pushGoogleEvent("generate_lead", {
      ...(input.currency ? { currency: input.currency.toUpperCase() } : {}),
      ...(typeof input.value === "number" ? { value: input.value } : {}),
      ...(input.leadType ? { lead_type: input.leadType } : {}),
      ...attribution,
    });
  }

  /**
   * Returns the analytics context to pass to the Convex backend when starting Stripe Checkout.
   * When analytics consent is refused, returns { analyticsConsent: false } with no identifiers.
   */
  public getCheckoutAnalyticsContext(): CheckoutAnalyticsContext {
    if (!this.isEnabled() || !this.consent.analytics) {
      return { analyticsConsent: false };
    }
    const clientId = parseGaClientId();
    const sessionId = parseGaSessionId(undefined, this.config.gaMeasurementId);
    const attribution = this.getActiveAttribution();
    return {
      analyticsConsent: true,
      adUserDataConsent: this.consent.advertising,
      adPersonalizationConsent: this.consent.advertising,
      ...(clientId ? { clientId } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(this.consent.advertising && attribution?.utm_source
        ? { utmSource: attribution.utm_source }
        : {}),
      ...(this.consent.advertising && attribution?.utm_medium
        ? { utmMedium: attribution.utm_medium }
        : {}),
      ...(this.consent.advertising && attribution?.utm_campaign
        ? { utmCampaign: attribution.utm_campaign }
        : {}),
    };
  }
}
