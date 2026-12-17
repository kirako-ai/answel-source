import { StrictMode, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Id } from "@answel/convex/dataModel";
import { Widget } from "./Widget";
import { AuthoringOverlay } from "./AuthoringOverlay";
import { TooltipAuthoringOverlay } from "./TooltipAuthoringOverlay";
import widgetStyles from "./styles.css?inline";
import { setPortalTarget, setShadowHost } from "./portal";
import { WidgetConvexProvider, useRealtimeDemand } from "./lib/convex/transport";
import { initWidgetErrorReporting, reportWidgetError } from "./lib/errorReporting";
import { clearStoredSession } from "./utils/session";
import { invokeDestroySessionCallback } from "./lib/sessionBridge";
import {
  getPreviewSettings,
  setPreviewSettings,
  type PreviewSettings,
} from "./lib/previewSettings";

interface UserIdentification {
  email?: string;
  name?: string;
  userId?: string;
  userHash?: string; // HMAC-SHA256 hash of userId for identity verification
  company?: string;
  customAttributes?: Record<string, unknown>;
}

interface WidgetConfig {
  workspaceId?: string;
  convexUrl: string;
  onboardingVerificationToken?: string;
  verificationToken?: string; // Deprecated alias for onboardingVerificationToken
  clientIdentifier?: string;
  user?: UserIdentification;
  trackPageViews?: boolean;
  /** Widget language ("en", "fr", "es", "de"); by default the visitor's browser language. */
  language?: string;
  /**
   * Settings preview of the admin app (#517): settings shown over the saved ones. The widget
   * starts open and starts no visitor session. Not for customer sites.
   */
  previewSettings?: PreviewSettings;
}

declare const __ANSWEL_WIDGET_VERSION__: string;

function getAuthoringToken(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("answel_authoring");
}

function getTooltipAuthoringToken(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("answel_tooltip_authoring");
}

function WidgetOrAuthoring({
  workspaceId,
  initialUser,
  convexUrl,
  trackPageViews,
  onboardingVerificationToken,
  clientVersion,
  clientIdentifier,
  language,
}: {
  workspaceId?: string;
  initialUser?: UserIdentification;
  convexUrl?: string;
  trackPageViews?: boolean;
  onboardingVerificationToken?: string;
  clientVersion?: string;
  clientIdentifier?: string;
  language?: string;
}) {
  const [authoringToken, setAuthoringToken] = useState<string | null>(getAuthoringToken);
  const [tooltipAuthoringToken, setTooltipAuthoringToken] = useState<string | null>(
    getTooltipAuthoringToken
  );
  // Authoring overlays follow live edits from the dashboard
  useRealtimeDemand(Boolean(authoringToken || tooltipAuthoringToken));

  const handleExitAuthoring = () => {
    // Remove the authoring param from URL
    const url = new URL(window.location.href);
    url.searchParams.delete("answel_authoring");
    window.history.replaceState({}, "", url.toString());
    setAuthoringToken(null);
  };

  const handleExitTooltipAuthoring = () => {
    // Remove the tooltip authoring param from URL
    const url = new URL(window.location.href);
    url.searchParams.delete("answel_tooltip_authoring");
    window.history.replaceState({}, "", url.toString());
    setTooltipAuthoringToken(null);
  };

  // Listen for URL changes (in case of SPA navigation)
  useEffect(() => {
    const checkToken = () => {
      const token = getAuthoringToken();
      if (token !== authoringToken) {
        setAuthoringToken(token);
      }
      const tooltipToken = getTooltipAuthoringToken();
      if (tooltipToken !== tooltipAuthoringToken) {
        setTooltipAuthoringToken(tooltipToken);
      }
    };

    window.addEventListener("popstate", checkToken);
    return () => window.removeEventListener("popstate", checkToken);
  }, [authoringToken, tooltipAuthoringToken]);

  if (tooltipAuthoringToken) {
    if (!workspaceId || !/^[a-z0-9]{32}$/.test(workspaceId)) {
      return (
        <div
          className="answel-tooltip-authoring-overlay answel-theme-dark answel-authoring-error"
          data-testid="tooltip-authoring-workspace-error"
        >
          <div className="answel-authoring-error-content">
            <h3>Session Error</h3>
            <p>Valid workspaceId is required for tooltip authoring.</p>
            <button onClick={handleExitTooltipAuthoring} className="answel-authoring-btn">
              Close
            </button>
          </div>
        </div>
      );
    }
    return (
      <TooltipAuthoringOverlay
        token={tooltipAuthoringToken}
        workspaceId={workspaceId as Id<"workspaces">}
        onExit={handleExitTooltipAuthoring}
      />
    );
  }

  if (authoringToken) {
    return <AuthoringOverlay token={authoringToken} onExit={handleExitAuthoring} />;
  }

  return (
    <Widget
      workspaceId={workspaceId}
      initialUser={initialUser}
      convexUrl={convexUrl}
      trackPageViews={trackPageViews}
      onboardingVerificationToken={onboardingVerificationToken}
      clientVersion={clientVersion}
      clientIdentifier={clientIdentifier}
      language={language}
    />
  );
}

interface TourInfo {
  id: string;
  name: string;
  description?: string;
  status: "new" | "in_progress" | "completed";
  elementsAvailable: boolean;
}

interface EventProperties {
  [key: string]: unknown;
}

declare global {
  interface Window {
    AnswelWidget?: {
      init: (config: WidgetConfig) => void;
      updatePreviewSettings: (settings: PreviewSettings) => void;
      identify: (user: UserIdentification) => void;
      trackEvent: (name: string, properties?: EventProperties) => void;
      startTour: (tourId: string) => void;
      getAvailableTours: () => TourInfo[];
      destroy: () => void;
    };
    answelSettings?: Partial<WidgetConfig>;
    __ANSWEL_WIDGET_AUTO_INIT_CONFIG?: Partial<WidgetConfig>;
    __ANSWEL_WIDGET_DEPLOY_VERSION?: string;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function parseBooleanAttribute(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === "") return true;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return undefined;
}

function sanitizeAutoInitConfig(source: unknown): WidgetConfig | null {
  if (!isRecord(source)) return null;

  const convexUrl = typeof source.convexUrl === "string" ? source.convexUrl.trim() : "";
  if (!convexUrl) return null;

  const config: WidgetConfig = { convexUrl };

  if (typeof source.workspaceId === "string" && source.workspaceId.trim()) {
    config.workspaceId = source.workspaceId.trim();
  }

  if (
    typeof source.onboardingVerificationToken === "string" &&
    source.onboardingVerificationToken.trim()
  ) {
    config.onboardingVerificationToken = source.onboardingVerificationToken.trim();
  } else if (typeof source.verificationToken === "string" && source.verificationToken.trim()) {
    config.onboardingVerificationToken = source.verificationToken.trim();
  }

  if (typeof source.clientIdentifier === "string" && source.clientIdentifier.trim()) {
    config.clientIdentifier = source.clientIdentifier.trim();
  }

  if (typeof source.language === "string" && source.language.trim()) {
    config.language = source.language.trim();
  }

  if (typeof source.trackPageViews === "boolean") {
    config.trackPageViews = source.trackPageViews;
  }

  if (isRecord(source.user)) {
    config.user = source.user as UserIdentification;
  }

  return config;
}

function getScriptTagRawConfig(): Record<string, unknown> | null {
  const scriptEl = document.currentScript as HTMLScriptElement | null;
  if (!scriptEl) return null;

  return {
    convexUrl: scriptEl.dataset.answelConvexUrl,
    workspaceId: scriptEl.dataset.answelWorkspaceId,
    onboardingVerificationToken:
      scriptEl.dataset.answelOnboardingVerificationToken ??
      scriptEl.dataset.answelVerificationToken,
    clientIdentifier: scriptEl.dataset.answelClientIdentifier,
    trackPageViews: parseBooleanAttribute(scriptEl.dataset.answelTrackPageViews),
    language: scriptEl.dataset.answelLanguage,
  };
}

function resolveAutoInitConfig(): WidgetConfig | null {
  const bootstrapConfig = sanitizeAutoInitConfig(window.__ANSWEL_WIDGET_AUTO_INIT_CONFIG);
  if (bootstrapConfig) {
    delete window.__ANSWEL_WIDGET_AUTO_INIT_CONFIG;
    return bootstrapConfig;
  }

  const scriptRaw = getScriptTagRawConfig();
  const settingsRaw = isRecord(window.answelSettings) ? window.answelSettings : null;
  if (!scriptRaw && !settingsRaw) {
    return null;
  }

  const merged: Record<string, unknown> = { ...(scriptRaw ?? {}) };
  if (settingsRaw) {
    for (const [key, value] of Object.entries(settingsRaw)) {
      if (value !== undefined) {
        merged[key] = value;
      }
    }
  }

  return sanitizeAutoInitConfig(merged);
}

// References for cleanup
let activeRoot: ReturnType<typeof createRoot> | null = null;

function getWidgetClientVersion(): string {
  if (
    typeof window.__ANSWEL_WIDGET_DEPLOY_VERSION === "string" &&
    window.__ANSWEL_WIDGET_DEPLOY_VERSION.trim().length > 0
  ) {
    return window.__ANSWEL_WIDGET_DEPLOY_VERSION.trim();
  }
  return typeof __ANSWEL_WIDGET_VERSION__ === "string" ? __ANSWEL_WIDGET_VERSION__ : "0.0.0-dev";
}

function init(config: WidgetConfig) {
  let container = document.getElementById("answel-widget");

  if (!container) {
    container = document.createElement("div");
    container.id = "answel-widget";
    document.body.appendChild(container);
  }

  // Use Shadow DOM for CSS isolation — host page styles cannot leak in
  const shadow = container.shadowRoot || container.attachShadow({ mode: "open" });

  // Inject widget CSS into shadow root (scoped, not in document.head).
  // Replace :root with :host so custom properties are scoped to the shadow.
  if (!shadow.querySelector("style[data-answel]")) {
    const styleEl = document.createElement("style");
    styleEl.setAttribute("data-answel", "");
    styleEl.textContent = widgetStyles.replace(/:root/g, ":host");
    shadow.appendChild(styleEl);
  }

  // React render target inside shadow root
  let renderTarget = shadow.querySelector("#answel-shadow-root") as HTMLElement | null;
  if (!renderTarget) {
    renderTarget = document.createElement("div");
    renderTarget.id = "answel-shadow-root";
    shadow.appendChild(renderTarget);
  }

  // Portal target for overlays (tours, tooltips) — must be inside the
  // shadow root so their CSS applies, but as a sibling of the render
  // target so they escape overflow:hidden on .answel-chat.
  let portalEl = shadow.querySelector("#answel-portal") as HTMLElement | null;
  if (!portalEl) {
    portalEl = document.createElement("div");
    portalEl.id = "answel-portal";
    shadow.appendChild(portalEl);
  }
  setPortalTarget(portalEl);
  setShadowHost(container);

  // Clean up any previous instance
  if (activeRoot) {
    activeRoot.unmount();
  }

  setPreviewSettings(config.previewSettings ?? null);

  initWidgetErrorReporting();
  const root = createRoot(renderTarget, {
    // Errors thrown while rendering the widget; the console output React gives by default stays
    onUncaughtError: (error) => {
      console.error(error);
      reportWidgetError(error);
    },
    onCaughtError: (error) => {
      console.error(error);
      reportWidgetError(error);
    },
  });
  activeRoot = root;
  root.render(
    <StrictMode>
      <WidgetConvexProvider convexUrl={config.convexUrl}>
        <WidgetOrAuthoring
          workspaceId={config.workspaceId}
          initialUser={config.user}
          convexUrl={config.convexUrl}
          trackPageViews={config.trackPageViews}
          onboardingVerificationToken={
            config.onboardingVerificationToken ?? config.verificationToken
          }
          clientVersion={getWidgetClientVersion()}
          clientIdentifier={config.clientIdentifier}
          language={config.language}
        />
      </WidgetConvexProvider>
    </StrictMode>
  );
}

let currentIdentifyCallback: ((user: UserIdentification) => void) | null = null;
let currentTrackEventCallback: ((name: string, properties?: EventProperties) => void) | null = null;
let currentStartTourCallback: ((tourId: string) => void) | null = null;
let currentGetAvailableToursCallback: (() => TourInfo[]) | null = null;
let pendingIdentifyQueue: UserIdentification[] = [];

function identify(user: UserIdentification) {
  if (currentIdentifyCallback) {
    currentIdentifyCallback(user);
  } else {
    // Queue calls made while the widget runtime is mounting so none are dropped (#285)
    pendingIdentifyQueue.push(user);
  }
}

function trackEvent(name: string, properties?: EventProperties) {
  if (currentTrackEventCallback) {
    currentTrackEventCallback(name, properties);
  } else {
    console.warn("[answel widget] Widget not initialized, event not tracked:", name);
  }
}

function startTour(tourId: string) {
  if (currentStartTourCallback) {
    currentStartTourCallback(tourId);
  } else {
    console.error("[answel widget] Widget not initialized or tour not found");
  }
}

function getAvailableTours(): TourInfo[] {
  if (currentGetAvailableToursCallback) {
    return currentGetAvailableToursCallback();
  }
  console.warn("[answel widget] Widget not initialized");
  return [];
}

/** Shows new settings in a running preview (#517); does nothing outside a preview. */
function updatePreviewSettings(settings: PreviewSettings) {
  if (getPreviewSettings() !== null) {
    setPreviewSettings(settings);
  }
}

function destroy() {
  invokeDestroySessionCallback();
  pendingIdentifyQueue = [];
  clearStoredSession();
  if (activeRoot) {
    activeRoot.unmount();
    activeRoot = null;
  }
  const container = document.getElementById("answel-widget");
  if (container) {
    container.remove();
  }
  currentIdentifyCallback = null;
  currentTrackEventCallback = null;
  currentStartTourCallback = null;
  currentGetAvailableToursCallback = null;
  setPreviewSettings(null);
  setPortalTarget(null);
  setShadowHost(null);
}

export function setIdentifyCallback(callback: ((user: UserIdentification) => void) | null) {
  currentIdentifyCallback = callback;
  if (callback && pendingIdentifyQueue.length > 0) {
    const queued = pendingIdentifyQueue.splice(0);
    for (const user of queued) {
      callback(user);
    }
  }
}

export function setTrackEventCallback(
  callback: ((name: string, properties?: EventProperties) => void) | null
) {
  currentTrackEventCallback = callback;
}

export function setStartTourCallback(callback: ((tourId: string) => void) | null) {
  currentStartTourCallback = callback;
}

export function setGetAvailableToursCallback(callback: (() => TourInfo[]) | null) {
  currentGetAvailableToursCallback = callback;
}

window.AnswelWidget = {
  init,
  updatePreviewSettings,
  identify,
  trackEvent,
  startTour,
  getAvailableTours,
  destroy,
};

const autoInitConfig = resolveAutoInitConfig();

if (autoInitConfig) {
  init(autoInitConfig);
} else if (import.meta.env.DEV && import.meta.env.MODE !== "test") {
  const devConvexUrl = import.meta.env.VITE_CONVEX_URL;
  const devWorkspaceId = import.meta.env.VITE_WORKSPACE_ID;
  if (!devWorkspaceId) {
    console.warn("[answel widget] VITE_WORKSPACE_ID not set. Set it in .env.local");
  }
  init({
    convexUrl: devConvexUrl,
    workspaceId: devWorkspaceId,
  });
}

export { init, updatePreviewSettings, identify, trackEvent, startTour, getAvailableTours, destroy };
export type { UserIdentification, WidgetConfig, EventProperties, PreviewSettings };
