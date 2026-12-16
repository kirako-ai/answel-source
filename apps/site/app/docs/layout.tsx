import type { ReactNode } from "react";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";
import { DocsSearch } from "@/components/docs-search";
import { SupportWidget } from "@/components/site/support-widget";
// Fumadocs styles load with the docs only, not on the answel.com pages.
import "./docs.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsSearch>
      <DocsLayout tree={source.getPageTree()} {...baseOptions()}>
        {children}
      </DocsLayout>
      <SupportWidget />
    </DocsSearch>
  );
}
