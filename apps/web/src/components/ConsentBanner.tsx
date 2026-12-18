"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { appAnalytics, isAppAnalyticsEnabled } from "@/lib/analytics";
import { isEventInsideWidget } from "@/lib/keyboardShortcuts";
import type { AnalyticsUiSnapshot } from "@answel/web-shared/analytics";

const PRIVACY_POLICY_URL = "https://answel.com/privacy";

const SERVER_SNAPSHOT: AnalyticsUiSnapshot = {
  enabled: false,
  consent: { analytics: false, advertising: false },
  hasSavedChoice: true,
  settingsOpen: false,
};

function subscribe(listener: () => void): () => void {
  return appAnalytics.subscribe(listener);
}

function getClientSnapshot(): AnalyticsUiSnapshot {
  return appAnalytics.getSnapshot();
}

function getServerSnapshot(): AnalyticsUiSnapshot {
  return SERVER_SNAPSHOT;
}

export function AppCookieSettingsLink({ className }: { className?: string }): React.JSX.Element | null {
  if (!isAppAnalyticsEnabled) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => appAnalytics.openSettings()}
      className={
        className ??
        "text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      }
      data-testid="app-cookie-settings-trigger"
    >
      Cookie settings
    </button>
  );
}

function ConsentSwitchRow({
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
  onChange?: (next: boolean) => void;
}): React.JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-background/60 p-3.5">
      <div className="space-y-1">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </label>
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {disabled ? (
        <span className="mt-0.5 shrink-0 rounded-full border border-border px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
          Always on
        </span>
      ) : (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => onChange?.(!checked)}
          className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            checked ? "border-primary bg-primary" : "border-border-strong bg-surface-2"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 rounded-full transition-transform ${
              checked ? "translate-x-5 bg-primary-foreground" : "translate-x-1 bg-foreground"
            }`}
          />
        </button>
      )}
    </div>
  );
}

export function AppConsentBanner(): React.JSX.Element | null {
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
      if (event.key === "Escape" && !isEventInsideWidget(event)) {
        appAnalytics.closeSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [snapshot.settingsOpen]);

  if (!snapshot.enabled) {
    return null;
  }

  const acceptAll = () => appAnalytics.updateConsent({ analytics: true, advertising: true });
  const rejectAll = () => appAnalytics.updateConsent({ analytics: false, advertising: false });
  const savePreferences = () =>
    appAnalytics.updateConsent({ analytics: analyticsDraft, advertising: advertisingDraft });

  // Equal visual prominence for Reject all and Accept all (CNIL requirement).
  const equalChoiceClass =
    "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-2 px-4 text-xs font-medium text-foreground transition-colors hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  if (snapshot.settingsOpen) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            appAnalytics.closeSettings();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-cookie-settings-title"
          data-testid="app-cookie-settings-dialog"
          className="flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-border-strong bg-surface p-6 text-foreground shadow-2xl"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="label-mono text-muted-foreground">Privacy</p>
              <h2 id="app-cookie-settings-title" className="text-lg font-medium tracking-[-0.02em]">
                Cookie settings
              </h2>
            </div>
            <button
              type="button"
              onClick={() => appAnalytics.closeSettings()}
              aria-label="Close cookie settings"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border text-sm text-muted-foreground hover:border-border-strong hover:text-foreground"
            >
              ×
            </button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Choose which optional cookies answel may use across answel.com and app.answel.com. Your
            choice is stored for up to 6 months. No session recording is used in the app.{" "}
            <a
              href={PRIVACY_POLICY_URL}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline underline-offset-2"
            >
              Privacy Policy
            </a>
          </p>
          <div className="space-y-2.5">
            <ConsentSwitchRow
              id="app-cookie-essential"
              label="Essential"
              description="Sign-in session, active workspace, theme preference, and storing your cookie choice."
              checked
              disabled
            />
            <ConsentSwitchRow
              id="app-cookie-analytics"
              label="Analytics"
              description="Google Analytics 4 for page views and conversion events (sign-up and checkout)."
              checked={analyticsDraft}
              onChange={setAnalyticsDraft}
            />
            <ConsentSwitchRow
              id="app-cookie-advertising"
              label="Advertising"
              description="Google Ads and X Ads conversion measurement, campaign attribution parameters, and SHA-256 hashed email matching."
              checked={advertisingDraft}
              onChange={setAdvertisingDraft}
            />
          </div>
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button type="button" onClick={rejectAll} className={equalChoiceClass}>
              Reject all
            </button>
            <button type="button" onClick={acceptAll} className={equalChoiceClass}>
              Accept all
            </button>
            <button
              type="button"
              onClick={savePreferences}
              className="inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      data-testid="app-cookie-consent-banner"
      className="fixed bottom-4 left-4 right-4 z-50 max-w-md rounded-2xl border border-border-strong bg-surface/95 p-5 text-foreground shadow-2xl backdrop-blur-md sm:right-auto"
    >
      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <p className="label-mono text-muted-foreground">Cookies</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            We use optional cookies for conversion analytics (Google Analytics) and campaign
            attribution (Google Ads, X Ads). Both stay off unless you allow them.{" "}
            <a
              href={PRIVACY_POLICY_URL}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline underline-offset-2"
            >
              Privacy Policy
            </a>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={rejectAll}
            data-testid="app-cookie-reject-all"
            className={equalChoiceClass}
          >
            Reject all
          </button>
          <button
            type="button"
            onClick={acceptAll}
            data-testid="app-cookie-accept-all"
            className={equalChoiceClass}
          >
            Accept all
          </button>
          <button
            type="button"
            onClick={() => appAnalytics.openSettings()}
            data-testid="app-cookie-customize"
            className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Customize
          </button>
        </div>
      </div>
    </aside>
  );
}
