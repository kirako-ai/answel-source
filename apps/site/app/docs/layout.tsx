import type { ReactNode } from "react";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";
import { DocsSearch } from "@/components/docs-search";
import { SupportWidget } from "@/components/site/support-widget";
import { CookieSettingsButton } from "@/components/site/consent-banner";
// Fumadocs styles load with the docs only, not on the answel.com pages.
import "./docs.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsSearch>
      <DocsLayout
        tree={source.getPageTree()}
        {...baseOptions()}
        sidebar={{
          footer: (
            <CookieSettingsButton className="site-link inline-flex min-h-7 cursor-pointer items-center text-left text-xs" />
          ),
        }}
      >
        {children}
      </DocsLayout>
      <SupportWidget />
    </DocsSearch>
  );
}
