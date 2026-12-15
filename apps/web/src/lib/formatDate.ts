/**
 * User-facing date formatters pinned to English ("en-US") so dates match the English app UI
 * regardless of the browser's locale (#379).
 */

export const UI_LOCALE = "en-US";

/** Long English date, e.g. "December 28, 2026". */
export function formatLongDate(timestamp: number, options?: { timeZone?: string }): string {
  return new Date(timestamp).toLocaleDateString(UI_LOCALE, {
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
  });
}

/** Medium English date, e.g. "Dec 28, 2026". */
export function formatMediumDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(UI_LOCALE, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** Short English month and day, e.g. "Dec 28". */
export function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(UI_LOCALE, {
    month: "short",
    day: "numeric",
  });
}

/** Medium English date and short time, e.g. "Dec 28, 2026, 2:30 PM". */
export function formatMediumDateTime(value: number | string): string {
  return new Intl.DateTimeFormat(UI_LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(typeof value === "number" ? value : new Date(value));
}
