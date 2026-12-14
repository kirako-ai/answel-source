import { createContext, useCallback, useContext, type ReactNode } from "react";
import { DEFAULT_WIDGET_LANGUAGE, type WidgetLanguage } from "@answel/types";
import { en, type MessageKey, type Messages } from "./messages/en";
import { fr } from "./messages/fr";
import { es } from "./messages/es";
import { de } from "./messages/de";

export type { MessageKey } from "./messages/en";

const DICTIONARIES: Record<WidgetLanguage, Messages> = { en, fr, es, de };

export type TranslationParams = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: TranslationParams) => string;

/** Returns the text for `key` in `language`, with `{name}` placeholders filled from `params`. */
export function translate(
  language: WidgetLanguage,
  key: MessageKey,
  params?: TranslationParams
): string {
  const template = DICTIONARIES[language]?.[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

/**
 * Picks the plural form of `baseKey` for `count` (`baseKey.one` or `baseKey.other`) with the
 * language's own rules: French counts 0 as singular, English, Spanish and German do not.
 */
export function pluralKey(language: WidgetLanguage, baseKey: string, count: number): MessageKey {
  const rule = new Intl.PluralRules(language).select(count);
  const key = `${baseKey}.${rule === "one" ? "one" : "other"}`;
  return key as MessageKey;
}

export function createTranslator(language: WidgetLanguage): Translate {
  return (key, params) => translate(language, key, params);
}

const WidgetLanguageContext = createContext<WidgetLanguage>(DEFAULT_WIDGET_LANGUAGE);

export function WidgetLanguageProvider({
  language,
  children,
}: {
  language: WidgetLanguage;
  children: ReactNode;
}) {
  return (
    <WidgetLanguageContext.Provider value={language}>{children}</WidgetLanguageContext.Provider>
  );
}

export function useWidgetLanguage(): WidgetLanguage {
  return useContext(WidgetLanguageContext);
}

export function useT(): Translate {
  const language = useWidgetLanguage();
  return useCallback<Translate>((key, params) => translate(language, key, params), [language]);
}

/** The visitor's browser languages, most preferred first. */
export function getBrowserLanguages(): string[] {
  if (typeof navigator === "undefined") return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages];
  }
  return navigator.language ? [navigator.language] : [];
}

/**
 * Locale for dates and times: the visitor's own browser variant of `language` when there is
 * one (en-GB keeps a 24-hour clock), otherwise the language itself.
 */
export function getDateLocale(language: WidgetLanguage): string {
  const match = getBrowserLanguages().find(
    (tag) => tag.toLowerCase().split(/[-_]/)[0] === language
  );
  return match ?? language;
}

/** Translates a count-dependent text: `tn("help.articleCount", 3)` uses `help.articleCount.other`. */
export function useTn(): (baseKey: string, count: number, params?: TranslationParams) => string {
  const language = useWidgetLanguage();
  return useCallback(
    (baseKey: string, count: number, params?: TranslationParams) =>
      translate(language, pluralKey(language, baseKey, count), { count, ...params }),
    [language]
  );
}
