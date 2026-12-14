import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseLanguageSegment, type PublicHelpCenter } from "@/lib/helpCenter/data";
import type { HelpCenterLanguage } from "@/lib/helpCenter/messages";

/**
 * Shared logic of the help center pages, served at two addresses (#189): without a language
 * segment for the default language (`/acme/articles/x`), with one for the others
 * (`/acme/fr/articles/x`). The route files under `[lang]` and above it both render these pages.
 */

export type HelpCenterRouteParams = { helpCenter: string; lang?: string };

export const NOT_FOUND_METADATA: Metadata = {
  title: "Help Center not found",
  robots: { index: false, follow: false },
};

/**
 * Language asked by the URL: undefined without a language segment, null when the segment is
 * not a language (the page does not exist).
 */
export function requestedLanguage(lang: string | undefined): HelpCenterLanguage | undefined | null {
  return lang === undefined ? undefined : parseLanguageSegment(lang);
}

/** The default language has no prefix: its prefixed address is not a page of its own. */
export function isDefaultLanguagePrefix(
  lang: string | undefined,
  helpCenter: PublicHelpCenter
): boolean {
  return lang !== undefined && parseLanguageSegment(lang) === helpCenter.defaultLanguage;
}

export function requireLanguage(
  language: HelpCenterLanguage | null | undefined
): HelpCenterLanguage {
  if (!language) {
    notFound();
  }
  return language;
}
