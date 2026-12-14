/** Languages the widget's built-in texts are translated into. */
export const WIDGET_LANGUAGES = ["en", "fr", "es", "de"] as const;

export type WidgetLanguage = (typeof WIDGET_LANGUAGES)[number];

export const DEFAULT_WIDGET_LANGUAGE: WidgetLanguage = "en";

/** Reduces a language tag ("fr-CA", "FR", "pt_BR") to a widget language, if it is one. */
export function toWidgetLanguage(tag: string | null | undefined): WidgetLanguage | null {
  if (typeof tag !== "string") return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return (WIDGET_LANGUAGES as readonly string[]).includes(base) ? (base as WidgetLanguage) : null;
}

export interface ResolveWidgetLanguageInput {
  /** Language set by the customer in the install snippet (`language` option). */
  forcedLanguage?: string | null;
  /** The visitor's browser languages, most preferred first (`navigator.languages`). */
  browserLanguages?: readonly string[] | null;
  /** Languages enabled by the customer in the messenger settings. */
  supportedLanguages?: readonly string[] | null;
  /** The customer's default language in the messenger settings. */
  defaultLanguage?: string | null;
}

/**
 * Picks the language of the widget's built-in texts (decision of 2026-12-11, #22):
 * forced language, then the first browser language the customer enabled,
 * then the customer's default language, then English.
 */
export function resolveWidgetLanguage(input: ResolveWidgetLanguageInput): WidgetLanguage {
  const forced = toWidgetLanguage(input.forcedLanguage);
  if (forced) return forced;

  const supported = new Set(
    (input.supportedLanguages ?? [])
      .map((code) => toWidgetLanguage(code))
      .filter((code): code is WidgetLanguage => code !== null)
  );

  for (const tag of input.browserLanguages ?? []) {
    const language = toWidgetLanguage(tag);
    if (language && supported.has(language)) return language;
  }

  return toWidgetLanguage(input.defaultLanguage) ?? DEFAULT_WIDGET_LANGUAGE;
}
