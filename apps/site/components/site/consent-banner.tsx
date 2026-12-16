"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { isSiteAnalyticsEnabled, siteAnalytics } from "@/lib/analytics";
import type { AnalyticsUiSnapshot } from "@answel/web-shared/analytics";

const SERVER_SNAPSHOT: AnalyticsUiSnapshot = {
  enabled: false,
  consent: { analytics: false, advertising: false },
  hasSavedChoice: true,
  settingsOpen: false,
};

function subscribe(listener: () => void): () => void {
  return siteAnalytics.subscribe(listener);
}

function getClientSnapshot(): AnalyticsUiSnapshot {
  return siteAnalytics.getSnapshot();
}

function getServerSnapshot(): AnalyticsUiSnapshot {
  return SERVER_SNAPSHOT;
}

export function CookieSettingsButton({ className }: { className?: string }) {
  if (!isSiteAnalyticsEnabled) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => siteAnalytics.openSettings()}
      className={
        className ??
        "site-link inline-flex min-h-8 cursor-pointer items-center text-left text-sm"
      }
      data-testid="cookie-settings-trigger"
    >
      Cookie settings
    </button>
  );
}

function PreferenceToggle({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-a-line bg-a-bg/60 p-3.5">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium text-a-text">
          {label}
        </label>
        <p className="text-xs leading-relaxed text-a-muted">{description}</p>
      </div>
      {disabled ? (
        <span className="mt-0.5 shrink-0 rounded-full border border-a-line px-2.5 py-0.5 font-mono text-[11px] text-a-muted">
          Always on
        </span>
      ) : (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => onChange?.(!checked)}
          className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
            checked
              ? "border-a-accent bg-a-accent"
              : "border-a-strong bg-a-surface-2"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 rounded-full transition-transform ${
              checked
                ? "translate-x-5 bg-a-on-accent"
                : "translate-x-1 bg-a-text"
            }`}
          />
        </button>
      )}
    </div>
  );
}

export function SiteConsentBanner() {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const [analyticsDraft, setAnalyticsDraft] = useState(snapshot.consent.analytics);
  const [advertisingDraft, setAdvertisingDraft] = useState(snapshot.consent.advertising);

  useEffect(() => {
    if (snapshot.settingsOpen) {
      setAnalyticsDraft(snapshot.consent.analytics);
      setAdvertisingDraft(snapshot.consent.advertising);
    }
  }, [snapshot.settingsOpen, snapshot.consent.analytics, snapshot.consent.advertising]);

  useEffect(() => {
    if (!snapshot.settingsOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        siteAnalytics.closeSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [snapshot.settingsOpen]);

  if (!snapshot.enabled) {
    return null;
  }

  const acceptAll = () => siteAnalytics.updateConsent({ analytics: true, advertising: true });
  const rejectAll = () => siteAnalytics.updateConsent({ analytics: false, advertising: false });
  const savePreferences = () =>
    siteAnalytics.updateConsent({ analytics: analyticsDraft, advertising: advertisingDraft });

  // Equal visual prominence for Reject all and Accept all (CNIL requirement).
  const equalChoiceButtonClass =
    "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-full border border-a-strong bg-a-surface-2 px-4 text-[13px] font-medium text-a-text transition-colors hover:border-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent";

  if (snapshot.settingsOpen) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            siteAnalytics.closeSettings();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-cookie-settings-title"
          data-testid="cookie-settings-dialog"
          className="flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-a-strong bg-a-surface p-6 text-a-text shadow-2xl"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <p className="answel-label">Privacy</p>
              <h2 id="site-cookie-settings-title" className="text-lg font-medium tracking-[-0.02em]">
                Cookie settings
              </h2>
            </div>
            <button
              type="button"
              onClick={() => siteAnalytics.closeSettings()}
              aria-label="Close cookie settings"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-a-line text-sm text-a-muted hover:border-a-strong hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              ×
            </button>
          </div>
          <p className="text-xs leading-relaxed text-a-muted">
            Choose which optional cookies answel may use across answel.com and app.answel.com. Your
            choice is stored for up to 6 months and can be changed anytime from the footer.{" "}
            <Link
              href="/privacy"
              onClick={() => siteAnalytics.closeSettings()}
              className="text-a-accent underline underline-offset-2"
            >
              Privacy Policy
            </Link>
          </p>
          <div className="flex flex-col gap-2.5">
            <PreferenceToggle
              id="cookie-essential"
              label="Essential"
              description="Theme preference, session state, and storing your cookie choice."
              checked
              disabled
            />
            <PreferenceToggle
              id="cookie-analytics"
              label="Analytics"
              description="Google Analytics 4 to understand page visits, documentation usage, and sign-up and checkout funnels."
              checked={analyticsDraft}
              onChange={setAnalyticsDraft}
            />
            <PreferenceToggle
              id="cookie-advertising"
              label="Advertising"
              description="Google Ads and X Ads conversion measurement, campaign attribution parameters, and privacy-safe SHA-256 hashed email matching."
              checked={advertisingDraft}
              onChange={setAdvertisingDraft}
            />
          </div>
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button type="button" onClick={rejectAll} className={equalChoiceButtonClass}>
              Reject all
            </button>
            <button type="button" onClick={acceptAll} className={equalChoiceButtonClass}>
              Accept all
            </button>
            <button
              type="button"
              onClick={savePreferences}
              className="inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-full bg-a-text px-4 text-[13px] font-medium text-a-bg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              Save preferences
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (snapshot.hasSavedChoice) {
    return null;
  }

  return (
    <aside
      aria-label="Cookie preferences"
      data-testid="cookie-consent-banner"
      className="fixed right-4 bottom-4 left-4 z-50 max-w-md rounded-2xl border border-a-strong bg-a-surface/95 p-5 text-a-text shadow-2xl backdrop-blur-md sm:right-auto"
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <p className="answel-label">Cookies</p>
          <p className="text-[13px] leading-relaxed text-a-muted">
            We use optional cookies for audience measurement (Google Analytics) and campaign
            attribution (Google Ads, X Ads). Both stay off unless you allow them.{" "}
            <Link href="/privacy" className="text-a-accent underline underline-offset-2">
              Privacy Policy
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={rejectAll}
            data-testid="cookie-reject-all"
            className={equalChoiceButtonClass}
          >
            Reject all
          </button>
          <button
            type="button"
            onClick={acceptAll}
            data-testid="cookie-accept-all"
            className={equalChoiceButtonClass}
          >
            Accept all
          </button>
          <button
            type="button"
            onClick={() => siteAnalytics.openSettings()}
            data-testid="cookie-customize"
            className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] font-medium text-a-muted transition-colors hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
          >
            Customize
          </button>
        </div>
      </div>
    </aside>
  );
}
