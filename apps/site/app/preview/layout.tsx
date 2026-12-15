import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { FounderPreviewStrip } from "@/components/site/founder/preview";

// Design previews (#406): same frame as the answel.com pages, with the site-wide strip above
// the header. Never linked, kept out of the sitemap and of search engines.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-a-bg text-a-text">
      <FounderPreviewStrip />
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
