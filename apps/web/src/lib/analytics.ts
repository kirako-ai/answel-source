import {
  AnalyticsController,
  isAnalyticsConfigured,
  readPublicAnalyticsConfig,
  type AnalyticsItem,
  type SignUpInput,
} from "@answel/web-shared/analytics";

export const APP_ANALYTICS_EXCLUDED_PREFIXES = [
  "/widget-demo",
  "/widget-preview",
  "/hc",
] as const;

function resolveExcludedHelpCenterHosts(): string[] {
  const raw = process.env.NEXT_PUBLIC_HELP_CENTER_URL?.trim();
  if (!raw) {
    return [];
  }
  try {
    return [new URL(raw).hostname.toLowerCase()];
  } catch {
    return [];
  }
}

export const APP_ANALYTICS_EXCLUDED_HOSTS = resolveExcludedHelpCenterHosts();

// Explicit static process.env reads so Next.js inlines NEXT_PUBLIC_* at build time.
export const appAnalyticsConfig = readPublicAnalyticsConfig(
  {
    NEXT_PUBLIC_GTM_ID: process.env.NEXT_PUBLIC_GTM_ID,
    NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
    NEXT_PUBLIC_X_PIXEL_ID: process.env.NEXT_PUBLIC_X_PIXEL_ID,
    NEXT_PUBLIC_X_SIGNUP_EVENT_ID: process.env.NEXT_PUBLIC_X_SIGNUP_EVENT_ID,
    NEXT_PUBLIC_X_PURCHASE_EVENT_ID: process.env.NEXT_PUBLIC_X_PURCHASE_EVENT_ID,
  },
  APP_ANALYTICS_EXCLUDED_PREFIXES
);

export const isAppAnalyticsEnabled = isAnalyticsConfigured(appAnalyticsConfig);

export const appAnalytics = new AnalyticsController(appAnalyticsConfig);

const PENDING_AUTH_METHOD_KEY = "answel_analytics_pending_auth_method";
const PENDING_CHECKOUT_KEY = "answel_analytics_pending_checkout";

export type AuthSignUpMethod = SignUpInput["method"];

export interface PendingCheckoutDescriptor {
  kind: "subscription" | "ai_pack" | "email_pack";
  currency: string;
  value: number;
  items: AnalyticsItem[];
}

export function rememberPendingAuthMethod(method: AuthSignUpMethod): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(PENDING_AUTH_METHOD_KEY, method);
  } catch {
    // Ignore storage restrictions.
  }
}

export function consumePendingAuthMethod(): AuthSignUpMethod | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(PENDING_AUTH_METHOD_KEY);
    window.sessionStorage.removeItem(PENDING_AUTH_METHOD_KEY);
    if (raw === "email" || raw === "google" || raw === "github" || raw === "apple") {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function rememberPendingCheckout(descriptor: PendingCheckoutDescriptor): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(descriptor));
  } catch {
    // Ignore storage restrictions.
  }
}

export function consumePendingCheckout(
  kind: PendingCheckoutDescriptor["kind"]
): PendingCheckoutDescriptor | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PendingCheckoutDescriptor>;
    if (
      parsed.kind !== kind ||
      typeof parsed.currency !== "string" ||
      typeof parsed.value !== "number" ||
      !Array.isArray(parsed.items)
    ) {
      return null;
    }
    window.sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    return {
      kind: parsed.kind,
      currency: parsed.currency,
      value: parsed.value,
      items: parsed.items,
    };
  } catch {
    return null;
  }
}
