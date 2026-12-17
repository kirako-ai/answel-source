import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@answel/ui/globals.css";
import { Toaster } from "@answel/ui";
import { ConvexClientProvider } from "@/components/convex-provider";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { getRequestDocumentLanguage } from "@/lib/helpCenter/htmlLanguage";
import { buildConsentBootstrapScript } from "@answel/web-shared/analytics";
import {
  APP_ANALYTICS_EXCLUDED_HOSTS,
  APP_ANALYTICS_EXCLUDED_PREFIXES,
  isAppAnalyticsEnabled,
} from "@/lib/analytics";

// Geist and Geist Mono (SIL Open Font License). next/font downloads them at build time and
// serves them from the app itself: no request to Google from the browser.
const geistSans = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "answel",
  description: "Customer messaging for developers and solo founders.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const htmlLang = await getRequestDocumentLanguage();
  return (
    // data-theme is set before the first paint by THEME_INIT_SCRIPT (dark unless the user picked
    // light), hence suppressHydrationWarning on this element only.
    <html
      lang={htmlLang}
      data-theme="dark"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {isAppAnalyticsEnabled ? (
          <script
            id="answel-consent-bootstrap"
            dangerouslySetInnerHTML={{
              __html: buildConsentBootstrapScript({
                excludedPathPrefixes: APP_ANALYTICS_EXCLUDED_PREFIXES,
                excludedHosts: APP_ANALYTICS_EXCLUDED_HOSTS,
              }),
            }}
          />
        ) : null}
      </head>
      <body>
        <ConvexClientProvider>{children}</ConvexClientProvider>
        <Toaster />
      </body>
    </html>
  );
}
