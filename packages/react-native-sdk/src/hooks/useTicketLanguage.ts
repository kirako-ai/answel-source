import { type WidgetLanguage } from "@answel/types";
import { readDeviceLanguages, ticketLanguageFromSettings } from "../i18n/ticketLanguage";
import { useMessengerSettings } from "./useMessengerSettings";

/** Language for the ticket title and the resolution comment, as the widget would pick it. */
export function useTicketLanguage(): WidgetLanguage {
  const { settings } = useMessengerSettings();
  return ticketLanguageFromSettings(settings, readDeviceLanguages());
}
