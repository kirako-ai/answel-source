import {
  UNCATEGORIZED_COLLECTION_LABELS,
  WIDGET_LANGUAGES,
  toWidgetLanguage,
  type WidgetLanguage,
} from "@answel/types";

/**
 * Fixed texts of the public help center, in the languages of the articles (#189). The articles
 * themselves are written by the workspace; these are the page's own words around them.
 */

export type HelpCenterLanguage = WidgetLanguage;

export const HELP_CENTER_LANGUAGES: readonly HelpCenterLanguage[] = WIDGET_LANGUAGES;

const en = {
  helpCenter: "Help Center",
  helpCenterOf: "{name} Help Center",
  searchLabel: "Search articles",
  searchPlaceholder: "Search for articles...",
  searchButton: "Search",
  noArticlesTitle: "No articles yet",
  noArticlesBody: "Check back soon for helpful articles",
  allArticles: "All Articles",
  uncategorized: UNCATEGORIZED_COLLECTION_LABELS.en,
  backToHelpCenter: "Back to Help Center",
  searchTitle: "Search",
  searchResultsFor: "Search results for “{query}”",
  searchTooShort: "Type at least two characters to search.",
  noResults: "No articles found",
  articleCountOne: "{count} article",
  articleCountOther: "{count} articles",
  homeDescription: "Answers, guides and documentation from {name}.",
  collectionDescription: "{collection}: articles from {name}.",
  searchDescription: "Search the {name} Help Center.",
  feedbackQuestion: "Was this article helpful?",
  feedbackYes: "Yes",
  feedbackNo: "No",
  feedbackThanks: "Thank you for your feedback!",
  language: "Language",
  sourceCode: "Source code",
};

export type HelpCenterMessages = typeof en;

const fr: HelpCenterMessages = {
  helpCenter: "Centre d'aide",
  helpCenterOf: "Centre d'aide {name}",
  searchLabel: "Rechercher dans les articles",
  searchPlaceholder: "Rechercher un article...",
  searchButton: "Rechercher",
  noArticlesTitle: "Aucun article pour l'instant",
  noArticlesBody: "Revenez bientôt pour trouver de l'aide",
  allArticles: "Tous les articles",
  uncategorized: UNCATEGORIZED_COLLECTION_LABELS.fr,
  backToHelpCenter: "Retour au centre d'aide",
  searchTitle: "Recherche",
  searchResultsFor: 'Résultats pour "{query}"',
  searchTooShort: "Tapez au moins deux caractères pour lancer la recherche.",
  noResults: "Aucun article trouvé",
  articleCountOne: "{count} article",
  articleCountOther: "{count} articles",
  homeDescription: "Réponses, guides et documentation de {name}.",
  collectionDescription: "{collection} : les articles de {name}.",
  searchDescription: "Rechercher dans le centre d'aide {name}.",
  feedbackQuestion: "Cet article vous a-t-il aidé ?",
  feedbackYes: "Oui",
  feedbackNo: "Non",
  feedbackThanks: "Merci pour votre retour !",
  language: "Langue",
  sourceCode: "Code source",
};

const es: HelpCenterMessages = {
  helpCenter: "Centro de ayuda",
  helpCenterOf: "Centro de ayuda de {name}",
  searchLabel: "Buscar artículos",
  searchPlaceholder: "Buscar artículos...",
  searchButton: "Buscar",
  noArticlesTitle: "Todavía no hay artículos",
  noArticlesBody: "Vuelve pronto para encontrar ayuda",
  allArticles: "Todos los artículos",
  uncategorized: UNCATEGORIZED_COLLECTION_LABELS.es,
  backToHelpCenter: "Volver al centro de ayuda",
  searchTitle: "Búsqueda",
  searchResultsFor: 'Resultados para "{query}"',
  searchTooShort: "Escribe al menos dos caracteres para buscar.",
  noResults: "No se encontraron artículos",
  articleCountOne: "{count} artículo",
  articleCountOther: "{count} artículos",
  homeDescription: "Respuestas, guías y documentación de {name}.",
  collectionDescription: "{collection}: artículos de {name}.",
  searchDescription: "Buscar en el centro de ayuda de {name}.",
  feedbackQuestion: "¿Te ha resultado útil este artículo?",
  feedbackYes: "Sí",
  feedbackNo: "No",
  feedbackThanks: "¡Gracias por tu opinión!",
  language: "Idioma",
  sourceCode: "Código fuente",
};

const de: HelpCenterMessages = {
  helpCenter: "Hilfe-Center",
  helpCenterOf: "{name} Hilfe-Center",
  searchLabel: "Artikel durchsuchen",
  searchPlaceholder: "Artikel suchen...",
  searchButton: "Suchen",
  noArticlesTitle: "Noch keine Artikel",
  noArticlesBody: "Schauen Sie bald wieder vorbei",
  allArticles: "Alle Artikel",
  uncategorized: UNCATEGORIZED_COLLECTION_LABELS.de,
  backToHelpCenter: "Zurück zum Hilfe-Center",
  searchTitle: "Suche",
  searchResultsFor: 'Suchergebnisse für "{query}"',
  searchTooShort: "Geben Sie mindestens zwei Zeichen ein.",
  noResults: "Keine Artikel gefunden",
  articleCountOne: "{count} Artikel",
  articleCountOther: "{count} Artikel",
  homeDescription: "Antworten, Anleitungen und Dokumentation von {name}.",
  collectionDescription: "{collection}: Artikel von {name}.",
  searchDescription: "Das Hilfe-Center von {name} durchsuchen.",
  feedbackQuestion: "War dieser Artikel hilfreich?",
  feedbackYes: "Ja",
  feedbackNo: "Nein",
  feedbackThanks: "Vielen Dank für Ihr Feedback!",
  language: "Sprache",
  sourceCode: "Quellcode",
};

const MESSAGES: Record<HelpCenterLanguage, HelpCenterMessages> = { en, fr, es, de };

/** Name of each language in that language, for the language switcher. */
export const LANGUAGE_NAMES: Record<HelpCenterLanguage, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
};

export function toHelpCenterLanguage(value: string | null | undefined): HelpCenterLanguage | null {
  return toWidgetLanguage(value);
}

export function getHelpCenterMessages(language: string | null | undefined): HelpCenterMessages {
  return MESSAGES[toHelpCenterLanguage(language) ?? "en"];
}

/** Fills `{name}`-style placeholders. */
export function formatMessage(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match
  );
}

export const HELP_CENTER_MESSAGE_DICTIONARIES = MESSAGES;
