const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const shortDateWithYear = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const fullDateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" });

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Short timestamp of a conversation row: "Just now", "5m", "2h", "Yesterday", "Dec 12". */
export function formatInboxTimestamp(timestamp: number, now: number): string {
  const elapsed = now - timestamp;
  if (elapsed < MINUTE) {
    return "Just now";
  }
  if (elapsed < HOUR) {
    return `${Math.floor(elapsed / MINUTE)}m`;
  }
  const today = startOfDay(now);
  if (timestamp >= today) {
    return `${Math.floor(elapsed / HOUR)}h`;
  }
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (timestamp >= yesterday.getTime()) {
    return "Yesterday";
  }
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return (sameYear ? shortDate : shortDateWithYear).format(timestamp);
}

/** Full date and time, for the tooltip of a short timestamp. */
export function formatInboxFullTimestamp(timestamp: number): string {
  return fullDateTime.format(timestamp);
}
