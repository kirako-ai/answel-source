import {
  resolveWidgetLanguage,
  type PublicMessengerSettings,
  type WidgetLanguage,
} from "@answel/types";

/** Device languages, most preferred first: the mobile stand-in for the browser list (#22). */
export function readDeviceLanguages(): string[] {
  const nav = globalThis.navigator;
  if (nav && Array.isArray(nav.languages) && nav.languages.length > 0) {
    return [...nav.languages];
  }
  if (nav?.language) return [nav.language];
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return locale ? [locale] : [];
  } catch {
    return [];
  }
}

/**
 * Language of the ticket texts the SDK words itself, same rule as the widget (#22):
 * the first device language the workspace enabled, then the workspace default, then English.
 */
export function ticketLanguageFromSettings(
  settings: Pick<PublicMessengerSettings, "supportedLanguages" | "defaultLanguage">,
  deviceLanguages: readonly string[]
): WidgetLanguage {
  return resolveWidgetLanguage({
    browserLanguages: deviceLanguages,
    supportedLanguages: settings.supportedLanguages,
    defaultLanguage: settings.defaultLanguage,
  });
}
