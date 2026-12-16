import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Provider } from "@/components/provider";
import { SiteAnalytics } from "@/components/site/site-analytics";
import { buildConsentBootstrapScript } from "@answel/web-shared/analytics";
import { isSiteAnalyticsEnabled } from "@/lib/analytics";
import { siteUrl } from "@/lib/shared";
import "./global.css";

const description =
  "Chat, shared inbox, help center, product tours, surveys and an AI agent in one product, for one price. Install it with one script tag, drive it from your code or your agents.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { template: "%s | answel", default: "answel: customer messaging for developers" },
  description,
  applicationName: "answel",
  icons: { icon: "/favicon.svg", apple: "/apple-touch-icon.png" },
  openGraph: {
    type: "website",
    siteName: "answel",
    locale: "en_US",
    url: "/",
    title: "answel: customer messaging for developers",
    description,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "answel" }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      {isSiteAnalyticsEnabled ? (
        <head>
          <script
            id="answel-consent-bootstrap"
            dangerouslySetInnerHTML={{ __html: buildConsentBootstrapScript() }}
          />
        </head>
      ) : null}
      <body className="flex min-h-screen flex-col">
        <Provider>
          {children}
          <SiteAnalytics />
        </Provider>
      </body>
    </html>
  );
}
