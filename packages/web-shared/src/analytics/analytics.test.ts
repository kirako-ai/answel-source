import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTRIBUTION_COOKIE_NAME,
  AnalyticsController,
  CONSENT_COOKIE_NAME,
  CONSENT_MAX_AGE_MS,
  GTAG_SCRIPT_ID,
  GTM_SCRIPT_ID,
  X_PIXEL_SCRIPT_ID,
  buildConsentBootstrapScript,
  clearStoredAttribution,
  clearStoredConsent,
  extractAttributionFromSearch,
  hashEmailForEnhancedConversions,
  normalizeEmailForEnhancedConversions,
  parseConsent,
  parseGaClientId,
  parseGaSessionId,
  readPublicAnalyticsConfig,
  readStoredAttribution,
  readStoredConsent,
  resetEventDedupForTests,
  resolveSharedCookieDomain,
  sanitizeUrlForAnalytics,
  saveStoredConsent,
} from "./index";

type TestWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  twq?: ((...args: unknown[]) => void) & { queue?: unknown[][] };
  __answelConsentDefaultSet?: boolean;
};

function clearAllCookies(): void {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) {
      document.cookie = `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    }
  }
}

function resetAnalyticsDom(): void {
  const win = window as TestWindow;
  delete win.dataLayer;
  delete win.gtag;
  delete win.twq;
  delete win.__answelConsentDefaultSet;
  for (const id of [GTM_SCRIPT_ID, GTAG_SCRIPT_ID, X_PIXEL_SCRIPT_ID]) {
    document.getElementById(id)?.remove();
  }
  clearAllCookies();
  resetEventDedupForTests();
}

function getGtagCalls(dataLayer: unknown[] | undefined): unknown[][] {
  if (!dataLayer) {
    return [];
  }
  return dataLayer
    .filter((entry) => entry && typeof entry === "object" && "length" in (entry as object))
    .map((entry) => Array.from(entry as ArrayLike<unknown>));
}

describe("analytics consent, attribution, enhanced conversions and deduplication", () => {
  beforeEach(() => {
    resetAnalyticsDom();
  });

  afterEach(() => {
    resetAnalyticsDom();
    vi.restoreAllMocks();
  });

  it("no-ops completely when no tracking IDs are configured", () => {
    const config = readPublicAnalyticsConfig({
      NEXT_PUBLIC_GTM_ID: "",
      NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-XXXXXXXXXX",
      NEXT_PUBLIC_X_PIXEL_ID: "   ",
    });
    const controller = new AnalyticsController(config);
    expect(controller.isEnabled()).toBe(false);

    controller.init({ pathname: "/", search: "?gclid=abc&utm_source=google" });
    controller.trackPageView({ path: "/" });
    expect(document.getElementById(GTM_SCRIPT_ID)).toBeNull();
    expect(document.getElementById(GTAG_SCRIPT_ID)).toBeNull();
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();
    expect((window as TestWindow).dataLayer).toBeUndefined();
    expect(readStoredAttribution()).toBeNull();
  });

  it("sets Consent Mode v2 default denied before loading GTM and blocks X Pixel before advertising consent", () => {
    const controller = new AnalyticsController({
      gtmId: "GTM-TEST123",
      gaMeasurementId: "G-TEST123456",
      xPixelId: "xpixel123",
      xSignupEventId: "tw-xpixel123-signup",
      xPurchaseEventId: "tw-xpixel123-purchase",
    });

    controller.init({ pathname: "/", search: "" });

    const win = window as TestWindow;
    const dataLayer = win.dataLayer ?? [];
    const defaultIndex = dataLayer.findIndex((entry) => {
      if (!entry || typeof entry !== "object" || !("length" in (entry as object))) {
        return false;
      }
      const args = Array.from(entry as ArrayLike<unknown>);
      return args[0] === "consent" && args[1] === "default";
    });
    const gtmStartIndex = dataLayer.findIndex(
      (entry) =>
        Boolean(entry) &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>).event === "gtm.js"
    );

    expect(defaultIndex).toBe(0);
    expect(gtmStartIndex).toBeGreaterThan(defaultIndex);

    const gtagCalls = getGtagCalls(win.dataLayer);
    expect(gtagCalls[0]).toEqual([
      "consent",
      "default",
      {
        ad_storage: "denied",
        analytics_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        wait_for_update: 500,
      },
    ]);
    expect(gtagCalls).toContainEqual(["set", "url_passthrough", true]);
    expect(gtagCalls).toContainEqual(["set", "ads_data_redaction", true]);

    // Single entry point: GTM loads, gtag.js does NOT double-load.
    expect(document.getElementById(GTM_SCRIPT_ID)).not.toBeNull();
    expect(document.getElementById(GTAG_SCRIPT_ID)).toBeNull();

    // X Pixel MUST NOT load before advertising consent.
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();
    expect(win.twq).toBeUndefined();

    // Analytics-only consent still blocks X Pixel.
    controller.updateConsent({ analytics: true, advertising: false });
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();
    expect(getGtagCalls(win.dataLayer)).toContainEqual([
      "consent",
      "update",
      {
        ad_storage: "denied",
        analytics_storage: "granted",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);

    // Advertising consent updates Consent Mode v2 and loads X Pixel once.
    controller.updateConsent({ analytics: true, advertising: true });
    expect(getGtagCalls(win.dataLayer)).toContainEqual([
      "consent",
      "update",
      {
        ad_storage: "granted",
        analytics_storage: "granted",
        ad_user_data: "granted",
        ad_personalization: "granted",
      },
    ]);
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).not.toBeNull();
    expect(win.twq?.queue).toContainEqual(["config", "xpixel123"]);
  });

  it("falls back to direct gtag.js when only GA4 measurement ID is set", () => {
    const controller = new AnalyticsController({
      gaMeasurementId: "G-ONLY123456",
    });

    controller.init({ pathname: "/pricing", search: "" });

    expect(document.getElementById(GTM_SCRIPT_ID)).toBeNull();
    expect(document.getElementById(GTAG_SCRIPT_ID)).not.toBeNull();
    const gtagCalls = getGtagCalls((window as TestWindow).dataLayer);
    expect(gtagCalls[0]?.[0]).toBe("consent");
    expect(gtagCalls[0]?.[1]).toBe("default");
    expect(gtagCalls).toContainEqual([
      "config",
      "G-ONLY123456",
      { send_page_view: false, cookie_domain: "auto", allow_google_signals: false },
    ]);
  });

  it("enforces 6-month (180-day) consent expiry and shared .answel.com domain", () => {
    expect(resolveSharedCookieDomain("answel.com")).toBe(".answel.com");
    expect(resolveSharedCookieDomain("app.answel.com")).toBe(".answel.com");
    expect(resolveSharedCookieDomain("localhost")).toBeUndefined();

    const now = Date.UTC(2026, 11, 16, 12, 0, 0);
    const saved = saveStoredConsent({ analytics: true, advertising: false }, { now });
    expect(readStoredConsent(now + CONSENT_MAX_AGE_MS - 1000)).toEqual(saved);
    expect(readStoredConsent(now + CONSENT_MAX_AGE_MS + 1000)).toBeNull();

    // Corrupted or future cookie is ignored.
    expect(parseConsent("not-json", now)).toBeNull();
    expect(
      parseConsent(JSON.stringify({ version: 1, analytics: true, advertising: true, updatedAt: now + 120_000 }), now)
    ).toBeNull();
    clearStoredConsent();
    expect(document.cookie).not.toContain(`${CONSENT_COOKIE_NAME}=`);
  });

  it("captures UTMs and click IDs in memory before consent, persists on accept, and deletes on revoke", () => {
    const controller = new AnalyticsController({
      gtmId: "GTM-ATTR123",
      xPixelId: "xpixel123",
    });

    const landingSearch =
      "?utm_source=google&utm_medium=cpc&utm_campaign=launch&gclid=GCLID_123&gbraid=GB_1&wbraid=WB_1&twclid=TW_99";
    expect(extractAttributionFromSearch(landingSearch, "/founder")).toMatchObject({
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "launch",
      gclid: "GCLID_123",
      gbraid: "GB_1",
      wbraid: "WB_1",
      twclid: "TW_99",
      landing_page: "/founder",
    });

    // Before consent: NO attribution cookie written.
    controller.init({ pathname: "/founder", search: landingSearch });
    expect(document.cookie).not.toContain(`${ATTRIBUTION_COOKIE_NAME}=`);
    expect(readStoredAttribution()).toBeNull();

    // User clicks Accept all on the same landing page -> landing attribution persists!
    controller.updateConsent({ analytics: true, advertising: true });
    expect(readStoredAttribution()).toMatchObject({
      utm_source: "google",
      utm_campaign: "launch",
      gclid: "GCLID_123",
      twclid: "TW_99",
    });

    // Conversion event includes attribution while advertising consent is granted.
    controller.trackBeginCheckout({
      currency: "usd",
      value: 19,
      items: [{ item_id: "plan_founder_month", item_name: "Founder", price: 19, quantity: 1 }],
    });
    const dataLayer = (window as TestWindow).dataLayer ?? [];
    const checkoutPush = dataLayer.find(
      (entry) =>
        Boolean(entry) &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>).event === "begin_checkout"
    ) as Record<string, unknown> | undefined;
    expect(checkoutPush?.utm_source).toBe("google");
    expect(checkoutPush?.gclid).toBe("GCLID_123");
    expect(checkoutPush?.twclid).toBe("TW_99");

    // Revoking advertising consent deletes the attribution cookie and clears user_data.
    controller.updateConsent({ analytics: true, advertising: false });
    expect(readStoredAttribution()).toBeNull();
    clearStoredAttribution();
    expect(getGtagCalls(dataLayer)).toContainEqual(["set", "user_data", null]);
  });

  it("normalizes and SHA-256 hashes emails for Enhanced Conversions only with advertising consent", async () => {
    expect(normalizeEmailForEnhancedConversions("  Jane.Doe+Promo@Gmail.com  ")).toBe(
      "janedoe@gmail.com"
    );
    expect(normalizeEmailForEnhancedConversions("a.b+tag@googlemail.com")).toBe(
      "ab@googlemail.com"
    );
    expect(normalizeEmailForEnhancedConversions("Jane.Doe+tag@Kirako.AI")).toBe(
      "jane.doe+tag@kirako.ai"
    );
    expect(normalizeEmailForEnhancedConversions("invalid-email")).toBeNull();

    const gmailHash = await hashEmailForEnhancedConversions("John.Doe+ads@Gmail.com");
    const canonicalHash = await hashEmailForEnhancedConversions("johndoe@gmail.com");
    expect(gmailHash).toMatch(/^[a-f0-9]{64}$/);
    expect(gmailHash).toBe(canonicalHash);

    // Without advertising consent: never sets user_data and never sends plain email.
    const deniedController = new AnalyticsController({
      gtmId: "GTM-EC123",
      xPixelId: "xpixel123",
      xSignupEventId: "tw-xpixel123-signup",
    });
    deniedController.init({ pathname: "/signup", search: "" });
    deniedController.updateConsent({ analytics: true, advertising: false });
    await deniedController.trackSignUp({
      method: "email",
      userId: "user_denied_1",
      email: "John.Doe+ads@Gmail.com",
    });
    const deniedLayerJson = JSON.stringify((window as TestWindow).dataLayer ?? []);
    expect(deniedLayerJson).not.toContain("John.Doe");
    expect(deniedLayerJson).not.toContain("sha256_email_address");

    // With advertising consent: sets sha256_email_address only, never plain email.
    resetAnalyticsDom();
    const grantedController = new AnalyticsController({
      gtmId: "GTM-EC123",
      xPixelId: "xpixel123",
      xSignupEventId: "tw-xpixel123-signup",
    });
    grantedController.init({ pathname: "/signup", search: "" });
    grantedController.updateConsent({ analytics: true, advertising: true });
    await grantedController.trackSignUp({
      method: "google",
      userId: "user_granted_1",
      email: "John.Doe+ads@Gmail.com",
    });
    const gtagCalls = getGtagCalls((window as TestWindow).dataLayer);
    expect(gtagCalls).toContainEqual(["set", "user_data", { sha256_email_address: canonicalHash }]);
    expect(JSON.stringify((window as TestWindow).dataLayer ?? [])).not.toContain("Gmail.com");
    expect((window as TestWindow).twq?.queue).toContainEqual([
      "event",
      "tw-xpixel123-signup",
      { conversion_id: "signup_user_granted_1" },
    ]);
  });

  it("deduplicates purchase and sign_up events and sanitizes sensitive query params", async () => {
    const controller = new AnalyticsController({
      gtmId: "GTM-DEDUP",
      xPixelId: "xpixel123",
      xPurchaseEventId: "tw-xpixel123-purchase",
    });
    controller.init({ pathname: "/settings", search: "" });
    controller.updateConsent({ analytics: true, advertising: true });

    const purchaseInput = {
      transactionId: "cs_live_unique_1",
      value: 19,
      currency: "eur",
      items: [{ item_id: "plan_founder_month", item_name: "Founder", price: 19, quantity: 1 }],
    };
    expect(await controller.trackPurchase(purchaseInput)).toBe(true);
    expect(await controller.trackPurchase(purchaseInput)).toBe(false);

    const dataLayer = (window as TestWindow).dataLayer ?? [];
    const purchaseEvents = dataLayer.filter(
      (entry) =>
        Boolean(entry) &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>).event === "purchase"
    );
    expect(purchaseEvents).toHaveLength(1);
    expect((purchaseEvents[0] as Record<string, unknown>).ecommerce).toMatchObject({
      transaction_id: "cs_live_unique_1",
      value: 19,
      currency: "EUR",
    });

    const xPurchaseEvents = ((window as TestWindow).twq?.queue ?? []).filter(
      (args) => args[0] === "event" && args[1] === "tw-xpixel123-purchase"
    );
    expect(xPurchaseEvents).toHaveLength(1);
    expect(xPurchaseEvents[0]?.[2]).toEqual({
      value: 19,
      currency: "EUR",
      conversion_id: "cs_live_unique_1",
    });

    expect(
      sanitizeUrlForAnalytics(
        "https://app.answel.com/settings?section=billing&checkout=success&session_id=cs_123&code=secret&email=a@b.com"
      )
    ).toBe("https://app.answel.com/settings?section=billing&checkout=success");
  });

  it("reads GA4 client_id and session_id cookies and gates checkout context by analytics consent", () => {
    expect(parseGaClientId("_ga=GA1.1.123456789.1712345678")).toBe("123456789.1712345678");
    expect(parseGaSessionId("_ga_ABCDEF123=GS1.1.1712345678.2.1.1712346000.0.0.0", "G-ABCDEF123")).toBe(
      "1712345678"
    );
    expect(parseGaSessionId("_ga_ABCDEF123=GS2.1.s1712349999$o1$g1$t1712350000", "G-ABCDEF123")).toBe(
      "1712349999"
    );

    document.cookie = "_ga=GA1.1.987654321.1700000000; Path=/";
    document.cookie = "_ga_TEST123456=GS2.1.s1700001111$o1$g1; Path=/";

    const controller = new AnalyticsController({
      gtmId: "GTM-CTX",
      gaMeasurementId: "G-TEST123456",
    });
    controller.init({ pathname: "/settings", search: "?utm_source=x&utm_campaign=launch" });

    // Refused analytics -> no identifiers exposed.
    expect(controller.getCheckoutAnalyticsContext()).toEqual({ analyticsConsent: false });

    // Granted analytics only -> clientId/sessionId included, UTMs excluded.
    controller.updateConsent({ analytics: true, advertising: false });
    expect(controller.getCheckoutAnalyticsContext()).toEqual({
      analyticsConsent: true,
      adUserDataConsent: false,
      adPersonalizationConsent: false,
      clientId: "987654321.1700000000",
      sessionId: "1700001111",
    });

    // Granted both -> UTMs included as well.
    controller.init({ pathname: "/settings", search: "" });
    controller.updateConsent({ analytics: true, advertising: true });
    expect(controller.getCheckoutAnalyticsContext()).toMatchObject({
      analyticsConsent: true,
      adUserDataConsent: true,
      adPersonalizationConsent: true,
      clientId: "987654321.1700000000",
      sessionId: "1700001111",
    });
  });

  it("generates a safe synchronous consent bootstrap script that honors excluded paths", () => {
    const script = buildConsentBootstrapScript({
      excludedPathPrefixes: ["/widget-demo", "/widget-preview", "/hc"],
      excludedHosts: ["help.answel.com"],
    });
    expect(script).toContain("gtag('consent','default'");
    expect(script).toContain("ads_data_redaction");
    expect(script).toContain("url_passthrough");
    expect(script).toContain("/widget-demo");
    expect(script).toContain("help.answel.com");
  });
  it("marks and unmarks a Kirako browser as internal traffic from the URL", () => {
    const script = buildConsentBootstrapScript();
    const run = (search: string, cookie: string) => {
      const dataLayer: unknown[] = [];
      const fakeDocument = { cookie };
      const cookieWrites: string[] = [];
      Object.defineProperty(fakeDocument, "cookie", {
        get: () => cookie,
        set: (value: string) => {
          cookieWrites.push(value);
          const [pair] = value.split(";");
          cookie = /max-age=0/.test(value) ? "" : pair;
        },
      });
      const fakeWindow = { dataLayer } as { dataLayer: unknown[] };
      new Function("window", "document", "location", script)(fakeWindow, fakeDocument, {
        pathname: "/",
        hostname: "answel.com",
        search,
      });
      const internal = dataLayer.some(
        (entry) =>
          Array.from(entry as ArrayLike<unknown>)[0] === "set" &&
          (Array.from(entry as ArrayLike<unknown>)[1] as { traffic_type?: string })?.traffic_type ===
            "internal"
      );
      return { internal, cookieWrites };
    };
    const marked = run("?internal=1", "");
    expect(marked.internal).toBe(true);
    expect(marked.cookieWrites[0]).toContain("answel_internal=1;max-age=63072000");
    expect(marked.cookieWrites[0]).toContain("domain=.answel.com");
    expect(run("", "answel_internal=1").internal).toBe(true);
    expect(run("", "other=1").internal).toBe(false);
    const unmarked = run("?internal=0", "answel_internal=1");
    expect(unmarked.internal).toBe(false);
    expect(unmarked.cookieWrites[0]).toContain("max-age=0");
  });
});
