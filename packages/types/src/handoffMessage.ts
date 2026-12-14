import type { WidgetLanguage } from "./widgetLanguage";

// Default message shown to the visitor when the AI agent hands the conversation to a human
// (#303), in the four widget languages. The client can replace it with their own words: only
// the default is worded here.

export const DEFAULT_HANDOFF_MESSAGE: Record<WidgetLanguage, string> = {
  en: "Let me connect you with a human agent who can help you better.",
  fr: "Je vous mets en relation avec une personne de l'équipe qui pourra mieux vous aider.",
  es: "Voy a ponerte en contacto con una persona del equipo que podrá ayudarte mejor.",
  de: "Ich verbinde Sie mit einer Person aus dem Team, die Ihnen besser helfen kann.",
};

/** The default handoff message in the visitor's language. */
export function defaultHandoffMessage(language: WidgetLanguage): string {
  return DEFAULT_HANDOFF_MESSAGE[language];
}

/**
 * Whether a stored handoff message is the default, so the visitor reads it in their language.
 * Empty counts, and so does the English default: it is what the settings screen shows and
 * saves when the client does not change it.
 */
export function isDefaultHandoffMessage(message: string | null | undefined): boolean {
  const text = message?.trim() ?? "";
  return text === "" || text === DEFAULT_HANDOFF_MESSAGE.en;
}
