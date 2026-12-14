import { DEFAULT_WIDGET_LANGUAGE, type WidgetLanguage } from "@answel/types";
import { getDateLocale, translate } from "../i18n";

export function formatTime(
  timestamp: number,
  language: WidgetLanguage = DEFAULT_WIDGET_LANGUAGE
): string {
  const date = new Date(timestamp);
  const now = new Date();
  const locale = getDateLocale(language);
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  } else if (diffDays === 1) {
    return translate(language, "time.yesterday");
  } else if (diffDays < 7) {
    return date.toLocaleDateString(locale, { weekday: "short" });
  }
  return date.toLocaleDateString(locale, { month: "short", day: "numeric" });
}
