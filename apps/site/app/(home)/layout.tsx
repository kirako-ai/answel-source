import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { SupportWidget } from "@/components/site/support-widget";
import { FounderStrip } from "@/components/site/founder/founder-strip";

// answel.com pages (#52). The docs, under /docs, keep the Fumadocs layout.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-a-bg text-a-text">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-a-text focus:px-4 focus:py-2 focus:text-a-bg"
      >
        Skip to content
      </a>
      <FounderStrip />
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <SupportWidget />
    </div>
  );
}
