import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  AnalyticsController,
  GTM_SCRIPT_ID,
  X_PIXEL_SCRIPT_ID,
  clearStoredConsent,
  resetEventDedupForTests,
} from "@answel/web-shared/analytics";

const navState = vi.hoisted(() => ({
  pathname: "/settings",
  segment: "settings" as string | null,
}));

const authState = vi.hoisted(() => ({
  user: null as { _id: string; email: string; createdAt?: number } | null,
}));

const analyticsMock = vi.hoisted(() => ({
  enabled: true,
  controller: null as AnalyticsController | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navState.pathname,
  useSelectedLayoutSegment: () => navState.segment,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => ({ user: authState.user }),
}));

vi.mock("@/lib/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/analytics")>();
  return {
    ...actual,
    get isAppAnalyticsEnabled() {
      return analyticsMock.enabled;
    },
    get appAnalytics() {
      if (!analyticsMock.controller) {
        analyticsMock.controller = new AnalyticsController({
          gtmId: "GTM-WEBTEST",
          xPixelId: "xwebtest",
          excludedPathPrefixes: actual.APP_ANALYTICS_EXCLUDED_PREFIXES,
        });
      }
      return analyticsMock.controller;
    },
  };
});

import { AppAnalytics } from "./AppAnalytics";

function cleanupDom() {
  clearStoredConsent();
  resetEventDedupForTests();
  document.getElementById(GTM_SCRIPT_ID)?.remove();
  document.getElementById(X_PIXEL_SCRIPT_ID)?.remove();
  const win = window as unknown as Record<string, unknown>;
  delete win.dataLayer;
  delete win.gtag;
  delete win.twq;
  delete win.__answelConsentDefaultSet;
}

describe("AppAnalytics", () => {
  beforeEach(() => {
    cleanupDom();
    navState.pathname = "/settings";
    navState.segment = "settings";
    authState.user = null;
    analyticsMock.enabled = true;
    analyticsMock.controller = new AnalyticsController({
      gtmId: "GTM-WEBTEST",
      xPixelId: "xwebtest",
      excludedPathPrefixes: ["/widget-demo", "/widget-preview", "/hc"],
    });
  });

  afterEach(() => {
    cleanupDom();
    vi.restoreAllMocks();
  });

  it("loads nothing and renders no banner on /widget-demo, /widget-preview, or /hc", () => {
    for (const excluded of [
      { pathname: "/widget-demo", segment: "widget-demo" },
      { pathname: "/widget-preview", segment: "widget-preview" },
      { pathname: "/acme-help", segment: "hc" },
      { pathname: "/hc/acme", segment: "hc" },
    ]) {
      cleanupDom();
      navState.pathname = excluded.pathname;
      navState.segment = excluded.segment;
      analyticsMock.controller = new AnalyticsController({
        gtmId: "GTM-WEBTEST",
        xPixelId: "xwebtest",
        excludedPathPrefixes: ["/widget-demo", "/widget-preview", "/hc"],
      });

      const { unmount } = render(<AppAnalytics />);
      expect(screen.queryByTestId("app-cookie-consent-banner")).toBeNull();
      expect(document.getElementById(GTM_SCRIPT_ID)).toBeNull();
      expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();
      unmount();
    }
  });

  it("renders nothing when analytics IDs are unset", () => {
    analyticsMock.enabled = false;
    render(<AppAnalytics />);
    expect(screen.queryByTestId("app-cookie-consent-banner")).toBeNull();
    expect(document.getElementById(GTM_SCRIPT_ID)).toBeNull();
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();
  });

  it("shows equal Reject all / Accept all banner and gates X Pixel until advertising consent", () => {
    render(<AppAnalytics />);

    expect(screen.getByTestId("app-cookie-consent-banner")).toBeInTheDocument();
    expect(screen.getByTestId("app-cookie-reject-all")).toBeInTheDocument();
    expect(screen.getByTestId("app-cookie-accept-all")).toBeInTheDocument();
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).toBeNull();

    fireEvent.click(screen.getByTestId("app-cookie-accept-all"));

    expect(screen.queryByTestId("app-cookie-consent-banner")).toBeNull();
    expect(document.getElementById(X_PIXEL_SCRIPT_ID)).not.toBeNull();
  });
});
