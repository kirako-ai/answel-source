export function resolveHumanAgentName(
  senderName: string | undefined,
  fallbackName: string
): string {
  const normalized = senderName?.trim();
  return normalized && normalized.length > 0 ? normalized : fallbackName;
}

/** The "Talk to a person" button: while the AI agent is on, until the conversation is handed off (#304). */
export function canTalkToHuman(
  aiEnabled: boolean | undefined,
  aiWorkflowState: string | null | undefined
): boolean {
  return Boolean(aiEnabled) && aiWorkflowState !== "handoff";
}

const GROUP_GAP_MS = 5 * 60 * 1000;

function dayStart(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function isSameDay(a: number, b: number): boolean {
  return dayStart(a) === dayStart(b);
}

/** Day separator of the thread: "Today", "Yesterday", then the date. */
export function formatDayLabel(
  timestamp: number,
  locale: string,
  labels: { today: string; yesterday: string },
  now: number = Date.now()
): string {
  const days = Math.round((dayStart(now) - dayStart(timestamp)) / (24 * 60 * 60 * 1000));
  if (days === 0) return labels.today;
  if (days === 1) return labels.yesterday;
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return new Date(timestamp).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Clock time of a message ("14:02"). */
export function formatClockTime(timestamp: number, locale: string): string {
  return new Date(timestamp).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/**
 * Consecutive messages of one sender, less than five minutes apart and on the same day, form a
 * group: the name and time show once per group.
 */
export function startsMessageGroup(
  messages: ReadonlyArray<{ senderType: string; senderId: string; _creationTime: number }>,
  index: number
): boolean {
  if (index === 0) return true;
  const previous = messages[index - 1];
  const current = messages[index];
  return (
    previous.senderType !== current.senderType ||
    previous.senderId !== current.senderId ||
    current._creationTime - previous._creationTime > GROUP_GAP_MS ||
    !isSameDay(previous._creationTime, current._creationTime)
  );
}

/** In the composer, Enter sends and Shift+Enter adds a line; not while an input method composes. */
export function isComposerSendKey(event: {
  key: string;
  shiftKey: boolean;
  isComposing?: boolean;
}): boolean {
  return event.key === "Enter" && !event.shiftKey && !event.isComposing;
}
