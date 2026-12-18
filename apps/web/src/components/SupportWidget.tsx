"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuthToken } from "@convex-dev/auth/react";
import { useAuthOptional } from "@/contexts/AuthContext";

/*
 * answel talks to its own customers through answel (#56, #498): signed-in members get the widget
 * of the Kirako support workspace, identified by the HMAC computed in /api/support-identity.
 * Mounted once above page layouts so chat, banners, product tours, and surveys persist across
 * navigation. The workspace and secret are runtime server configuration: without them the route
 * answers 404 and nothing is loaded.
 */

export const SUPPORT_EMAIL = "support@answel.com";
const WIDGET_SCRIPT_ID = "answel-support-widget-script";
const IDENTITY_ROUTE = "/api/support-identity";
const HOST_ACTIVE_ATTR = "supportWidget";
const BANNER_OFFSET_VAR = "--answel-support-banner-offset";

const EXCLUDED_PATH_PREFIXES = [
  "/widget-preview",
  "/widget-demo",
  "/onboarding",
  "/hc",
  "/help",
  "/login",
  "/signup",
  "/invite",
  "/oauth",
];

function matchesPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Routes where the in-app support widget must stay off: pages with their own widget instance,
 * public help centers, auth/consent flows, root redirect, onboarding setup, and billing/payment
 * views.
 */
export function isSupportWidgetExcludedRoute(
  pathname: string | null | undefined,
  search = "",
  hash = ""
): boolean {
  if (!pathname || pathname === "/") {
    return true;
  }
  if (EXCLUDED_PATH_PREFIXES.some((prefix) => matchesPathPrefix(pathname, prefix))) {
    return true;
  }
  if (matchesPathPrefix(pathname, "/settings")) {
    const params = new URLSearchParams(search);
    const section = params.get("section")?.toLowerCase();
    const normalizedHash = hash.replace(/^#/, "").toLowerCase();
    if (
      section === "billing" ||
      normalizedHash === "billing" ||
      params.has("checkout") ||
      params.has("pack")
    ) {
      return true;
    }
  }
  return false;
}

type SupportIdentityResponse = {
  convexUrl: string;
  workspaceId: string;
  user: Record<string, unknown>;
};

type WidgetApi = {
  init: (config: Record<string, unknown>) => void;
  identify?: (user: Record<string, unknown>) => void;
  destroy: () => void;
};

function getWidgetApi(): WidgetApi | undefined {
  return (window as unknown as { AnswelWidget?: WidgetApi }).AnswelWidget;
}

function loadWidgetScript(): Promise<void> {
  if (getWidgetApi()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(WIDGET_SCRIPT_ID);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("widget script failed")), {
      once: true,
    });
    if (!existing) {
      script.id = WIDGET_SCRIPT_ID;
      (script as HTMLScriptElement).src =
        process.env.NEXT_PUBLIC_WIDGET_URL || "https://cdn.answel.com/widget.js";
      (script as HTMLScriptElement).async = true;
      document.body.appendChild(script);
    }
  });
}

function syncBannerOffsetVar(): void {
  const paddingTop = document.body?.style.paddingTop?.trim();
  if (paddingTop && paddingTop !== "0px") {
    document.documentElement.style.setProperty(BANNER_OFFSET_VAR, paddingTop);
  } else {
    document.documentElement.style.removeProperty(BANNER_OFFSET_VAR);
  }
}

/** Opens the support chat, or the support e-mail when the widget is not on the page. */
export function openSupport(): void {
  const launcher = document
    .getElementById("answel-widget")
    ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-testid="widget-launcher"]');
  if (launcher) {
    launcher.click();
    return;
  }
  window.location.href = `mailto:${SUPPORT_EMAIL}`;
}

export function SupportWidget(): null {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams?.toString() ?? "";
  const [hash, setHash] = useState("");
  const auth = useAuthOptional();
  const token = useAuthToken();
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const mountedUserIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const bodyObserverRef = useRef<MutationObserver | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const syncHash = () => setHash(window.location.hash);
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname, searchString]);

  const disconnectHostIntegration = useCallback(() => {
    bodyObserverRef.current?.disconnect();
    bodyObserverRef.current = null;
    if (typeof document !== "undefined") {
      delete document.documentElement.dataset[HOST_ACTIVE_ATTR];
      document.documentElement.style.removeProperty(BANNER_OFFSET_VAR);
    }
  }, []);

  const connectHostIntegration = useCallback(() => {
    if (typeof document === "undefined") {
      return;
    }
    document.documentElement.dataset[HOST_ACTIVE_ATTR] = "active";
    syncBannerOffsetVar();
    if (!bodyObserverRef.current && typeof MutationObserver !== "undefined" && document.body) {
      const observer = new MutationObserver(syncBannerOffsetVar);
      observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
      bodyObserverRef.current = observer;
    }
  }, []);

  const teardownWidget = useCallback(() => {
    if (mountedUserIdRef.current !== null) {
      mountedUserIdRef.current = null;
      getWidgetApi()?.destroy();
    }
    disconnectHostIntegration();
  }, [disconnectHostIntegration]);

  const userId = auth?.user?._id;
  const workspaceId = auth?.activeWorkspace?._id;
  const needsWorkspaceSelection = auth?.needsWorkspaceSelection ?? false;
  const enabled =
    Boolean(token && userId && workspaceId && !needsWorkspaceSelection) &&
    !isSupportWidgetExcludedRoute(pathname, searchString, hash);

  useEffect(() => {
    if (!enabled || !userId || !workspaceId) {
      requestSeqRef.current += 1;
      teardownWidget();
      return;
    }

    const authToken = tokenRef.current;
    if (!authToken) {
      return;
    }

    if (mountedUserIdRef.current !== null && mountedUserIdRef.current !== userId) {
      teardownWidget();
    }

    const seq = ++requestSeqRef.current;

    async function syncSupportWidget(
      bearerToken: string,
      activeUserId: string,
      activeWorkspaceId: string
    ) {
      try {
        const response = await fetch(IDENTITY_ROUTE, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ workspaceId: activeWorkspaceId }),
        });
        if (!response.ok || seq !== requestSeqRef.current) {
          return;
        }
        const identity = (await response.json()) as SupportIdentityResponse;
        if (seq !== requestSeqRef.current) {
          return;
        }

        if (mountedUserIdRef.current === activeUserId) {
          const widget = getWidgetApi();
          if (widget?.identify) {
            widget.identify(identity.user);
            return;
          }
          // Fallback if the loaded widget does not expose identify(): restart cleanly.
          teardownWidget();
        }

        await loadWidgetScript();
        const widget = getWidgetApi();
        if (seq !== requestSeqRef.current || !widget) {
          return;
        }
        widget.init({
          convexUrl: identity.convexUrl,
          workspaceId: identity.workspaceId,
          user: identity.user,
          trackPageViews: true,
        });
        mountedUserIdRef.current = activeUserId;
        connectHostIntegration();
      } catch {
        // Support widget is optional: the app works without it.
      }
    }

    void syncSupportWidget(authToken, userId, workspaceId);
  }, [connectHostIntegration, enabled, teardownWidget, userId, workspaceId]);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      teardownWidget();
    };
  }, [teardownWidget]);

  return null;
}
