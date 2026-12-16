"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isSiteAnalyticsEnabled, siteAnalytics } from "@/lib/analytics";
import { isFounderOfferOpen } from "@/lib/pricing";
import { links } from "@/lib/shared";
import { SiteConsentBanner } from "./consent-banner";

function resolveCtaTarget(target: EventTarget | null): {
  location: string;
  label: string;
  destination: string;
  plan?: string;
} | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const anchor = target.closest("a");
  if (!anchor) {
    return null;
  }
  const href = anchor.getAttribute("href") ?? "";
  const explicitLocation = anchor.getAttribute("data-analytics-cta");
  const isSignupLink = href === links.signup || href.startsWith(`${links.signup}?`);
  const isFounderLink = href === "/founder" || href.startsWith("/founder?");

  if (!explicitLocation && !isSignupLink && !isFounderLink) {
    return null;
  }
  const label = (anchor.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 100) || href;
  const plan = anchor.getAttribute("data-analytics-plan") ?? undefined;
  return {
    location: explicitLocation ?? (isFounderLink ? "founder_link" : "signup_link"),
    label,
    destination: href,
    plan,
  };
}

export function SiteAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isSiteAnalyticsEnabled) {
      return;
    }
    siteAnalytics.init();
  }, []);

  useEffect(() => {
    if (!isSiteAnalyticsEnabled || !pathname) {
      return;
    }
    siteAnalytics.trackPageView({ path: pathname });
    if (pathname === "/founder") {
      siteAnalytics.trackFounderView({ offerOpen: isFounderOfferOpen() });
    }
  }, [pathname]);

  useEffect(() => {
    if (!isSiteAnalyticsEnabled) {
      return;
    }
    const onClick = (event: MouseEvent) => {
      const cta = resolveCtaTarget(event.target);
      if (cta) {
        siteAnalytics.trackCtaClick(cta);
      }
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  if (!isSiteAnalyticsEnabled) {
    return null;
  }

  return <SiteConsentBanner />;
}
