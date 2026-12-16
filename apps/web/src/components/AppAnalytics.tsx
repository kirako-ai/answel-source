"use client";

import { useEffect } from "react";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import { isPathExcluded } from "@answel/web-shared/analytics";
import { useAuthOptional } from "@/contexts/AuthContext";
import {
  APP_ANALYTICS_EXCLUDED_PREFIXES,
  appAnalytics,
  consumePendingAuthMethod,
  isAppAnalyticsEnabled,
} from "@/lib/analytics";
import { AppConsentBanner } from "./ConsentBanner";

// Only users created within this window are treated as fresh sign-ups (prevents firing sign_up
// for returning logins). Client-side deduplication guarantees at most one sign_up per user ID.
const NEW_SIGNUP_WINDOW_MS = 15 * 60 * 1000;

export function AppAnalytics(): React.JSX.Element | null {
  const pathname = usePathname() ?? "/";
  const segment = useSelectedLayoutSegment();
  const auth = useAuthOptional();
  const excluded =
    !isAppAnalyticsEnabled ||
    segment === "hc" ||
    isPathExcluded(pathname, APP_ANALYTICS_EXCLUDED_PREFIXES);

  useEffect(() => {
    if (excluded) {
      return;
    }
    appAnalytics.init({ pathname });
    appAnalytics.trackPageView({ path: pathname });
  }, [excluded, pathname]);

  const userId = auth?.user?._id;
  const userEmail = auth?.user?.email;
  const userCreatedAt = auth?.user?.createdAt;

  useEffect(() => {
    if (excluded || !userId || typeof userCreatedAt !== "number") {
      return;
    }
    const ageMs = Date.now() - userCreatedAt;
    if (ageMs < 0 || ageMs > NEW_SIGNUP_WINDOW_MS) {
      return;
    }
    const method = consumePendingAuthMethod() ?? "email";
    void appAnalytics.trackSignUp({
      method,
      userId,
      email: userEmail,
    });
  }, [excluded, userCreatedAt, userEmail, userId]);

  if (excluded) {
    return null;
  }

  return <AppConsentBanner />;
}
