import type { Translate } from "../i18n";

// Default offline message the admin fills in (packages/convex/convex/officeHours.ts, `get`).
const DEFAULT_OFFLINE_MESSAGE =
  "We're currently offline. We'll get back to you as soon as possible.";

/** "Typically replies in 2 hours", same rounding as the former server-side text. */
export function formatExpectedReplyTime(
  minutes: number,
  tn: (baseKey: string, count: number) => string
) {
  if (minutes < 60) return tn("replyTime.minutes", minutes);
  if (minutes < 1440) return tn("replyTime.hours", Math.floor(minutes / 60));
  return tn("replyTime.days", Math.floor(minutes / 1440));
}

/** The customer's offline message as written; the untouched default follows the visitor's language. */
export function getDisplayedOfflineMessage(
  offlineMessage: string | null | undefined,
  t: Translate
) {
  const message = offlineMessage?.trim();
  if (!message) return t("officeHours.offline");
  return message === DEFAULT_OFFLINE_MESSAGE
    ? t("officeHours.defaultOfflineMessage")
    : offlineMessage!;
}
