import { DEFAULT_WIDGET_LANGUAGE, toWidgetLanguage, type WidgetLanguage } from "./widgetLanguage";

/**
 * Shared translated label for help center articles without a collection (#446).
 * Used across admin, widget, and public help center so every surface uses the same term.
 */
export const UNCATEGORIZED_COLLECTION_LABELS: Record<WidgetLanguage, string> = {
  en: "Uncategorized",
  fr: "Sans catégorie",
  es: "Sin categoría",
  de: "Ohne Kategorie",
};

export function getUncategorizedCollectionLabel(language?: string | null): string {
  return UNCATEGORIZED_COLLECTION_LABELS[toWidgetLanguage(language) ?? DEFAULT_WIDGET_LANGUAGE];
}
