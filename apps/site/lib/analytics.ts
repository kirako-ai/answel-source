import {
  AnalyticsController,
  isAnalyticsConfigured,
  readPublicAnalyticsConfig,
} from "@answel/web-shared/analytics";

// Explicit static process.env reads so Next.js inlines NEXT_PUBLIC_* at build time.
export const siteAnalyticsConfig = readPublicAnalyticsConfig({
  NEXT_PUBLIC_GTM_ID: process.env.NEXT_PUBLIC_GTM_ID,
  NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  NEXT_PUBLIC_X_PIXEL_ID: process.env.NEXT_PUBLIC_X_PIXEL_ID,
  NEXT_PUBLIC_X_SIGNUP_EVENT_ID: process.env.NEXT_PUBLIC_X_SIGNUP_EVENT_ID,
  NEXT_PUBLIC_X_PURCHASE_EVENT_ID: process.env.NEXT_PUBLIC_X_PURCHASE_EVENT_ID,
});

export const isSiteAnalyticsEnabled = isAnalyticsConfigured(siteAnalyticsConfig);

export const siteAnalytics = new AnalyticsController(siteAnalyticsConfig);
