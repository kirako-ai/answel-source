"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuthToken } from "@convex-dev/auth/react";
import { useAuthOptional } from "@/contexts/AuthContext";

/*
 * answel supports its own customers with answel (#56): signed-in members get the widget of the
 * support workspace, identified by the HMAC computed in /api/support-identity. The workspace and
 * the secret are runtime configuration of the server: without them the route answers 404 and
 * nothing is shown.
 */

export const SUPPORT_EMAIL = "support@answel.com";
const WIDGET_SCRIPT_ID = "answel-support-widget-script";
const IDENTITY_ROUTE = "/api/support-identity";

// Pages that run a widget of their own: a second instance would replace it.
const PAGES_WITH_OWN_WIDGET = ["/widget-preview", "/widget-demo"];

type SupportIdentityResponse = {
  convexUrl: string;
  workspaceId: string;
  user: Record<string, unknown>;
};

type WidgetApi = {
  init: (config: Record<string, unknown>) => void;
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
  const auth = useAuthOptional();
  const token = useAuthToken();
  const userId = auth?.user?._id;
  const workspaceId = auth?.activeWorkspace?._id;
  const enabled =
    Boolean(token && userId) && !PAGES_WITH_OWN_WIDGET.some((page) => pathname?.startsWith(page));

  useEffect(() => {
    if (!enabled || !token) {
      return;
    }
    let cancelled = false;
    let started = false;

    async function start(authToken: string) {
      try {
        const response = await fetch(IDENTITY_ROUTE, {
          method: "POST",
          headers: { Authorization: `Bearer ${authToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        });
        if (!response.ok) {
          return;
        }
        const identity = (await response.json()) as SupportIdentityResponse;
        await loadWidgetScript();
        const widget = getWidgetApi();
        if (cancelled || !widget) {
          return;
        }
        widget.init({
          convexUrl: identity.convexUrl,
          workspaceId: identity.workspaceId,
          user: identity.user,
        });
        started = true;
      } catch {
        // Support chat is optional: the app works without it.
      }
    }

    void start(token);
    return () => {
      cancelled = true;
      if (started) {
        getWidgetApi()?.destroy();
      }
    };
    // The token rotates on refresh: identity and workspace are what restart the widget.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, userId, workspaceId]);

  return null;
}
