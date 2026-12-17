import { headers } from "next/headers";
import {
  decodeRouteParam,
  fetchHelpCenter,
  parseLanguageSegment,
  type PublicHelpCenter,
} from "./data";
import type { HelpCenterLanguage } from "./messages";
import { HELP_CENTER_IDENTIFIER_HEADER, HELP_CENTER_LANGUAGE_HEADER } from "./routing";

const DEFAULT_HTML_LANGUAGE: HelpCenterLanguage = "en";

/**
 * Resolves the `<html lang>` attribute for the current request (#483).
 *
 * Non-help-center requests return `"en"` without calling Convex. Public help center pages return
 * the language actually served: the URL language segment when published for this help center, or
 * the help center's default language otherwise.
 */
export async function resolveDocumentLanguage(
  requestHeaders: Headers,
  loadHelpCenter: (slug: string) => Promise<PublicHelpCenter | null> = fetchHelpCenter
): Promise<HelpCenterLanguage> {
  const identifier = requestHeaders.get(HELP_CENTER_IDENTIFIER_HEADER)?.trim();
  if (!identifier) {
    return DEFAULT_HTML_LANGUAGE;
  }

  const requestedSegment = requestHeaders.get(HELP_CENTER_LANGUAGE_HEADER);
  const requestedLang = requestedSegment ? parseLanguageSegment(requestedSegment) : null;

  try {
    const helpCenter = await loadHelpCenter(decodeRouteParam(identifier));
    if (!helpCenter || helpCenter.accessPolicy !== "public") {
      return DEFAULT_HTML_LANGUAGE;
    }
    if (requestedLang) {
      return helpCenter.languages.includes(requestedLang)
        ? requestedLang
        : helpCenter.defaultLanguage;
    }
    return helpCenter.defaultLanguage;
  } catch {
    return requestedLang ?? DEFAULT_HTML_LANGUAGE;
  }
}

export async function getRequestDocumentLanguage(): Promise<HelpCenterLanguage> {
  try {
    const requestHeaders = await headers();
    return await resolveDocumentLanguage(requestHeaders);
  } catch {
    return DEFAULT_HTML_LANGUAGE;
  }
}
