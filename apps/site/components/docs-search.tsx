"use client";
import type { ReactNode } from "react";
import { SearchProvider } from "fumadocs-ui/contexts/search";
import SearchDialog from "@/components/search";

// The search dialog only loads with the docs, not on answel.com pages.
export function DocsSearch({ children }: { children: ReactNode }) {
  return <SearchProvider SearchDialog={SearchDialog}>{children}</SearchProvider>;
}
