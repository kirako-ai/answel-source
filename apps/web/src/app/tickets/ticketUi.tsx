"use client";

import { Badge, cn, type BadgeDotColor } from "@answel/ui";

export type TicketStatus = "submitted" | "in_progress" | "waiting_on_customer" | "resolved";
export type TicketPriority = "low" | "normal" | "high" | "urgent";

export const TICKET_STATUS_OPTIONS: Array<{ value: TicketStatus; label: string }> = [
  { value: "submitted", label: "Submitted" },
  { value: "in_progress", label: "In Progress" },
  { value: "waiting_on_customer", label: "Waiting on Customer" },
  { value: "resolved", label: "Resolved" },
];

export const TICKET_PRIORITY_OPTIONS: Array<{ value: TicketPriority; label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

/** Pill order on the tickets toolbar: All, then most urgent first. */
export const TICKET_PRIORITY_FILTERS: Array<{ value: TicketPriority | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "normal", label: "Normal" },
  { value: "low", label: "Low" },
];

/** Kanban columns. Submitted tickets are shown as Open. */
export const TICKET_BOARD_COLUMNS: Array<{
  status: TicketStatus;
  label: string;
  dotClassName: string;
}> = [
  { status: "submitted", label: "Open", dotClassName: "glow-dot-open" },
  { status: "in_progress", label: "In Progress", dotClassName: "glow-dot-ai" },
  { status: "waiting_on_customer", label: "Waiting", dotClassName: "glow-dot-snoozed" },
  {
    status: "resolved",
    label: "Resolved",
    dotClassName: "inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40",
  },
];

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Crisp relative label: Just now, 5m ago, 2h ago, Yesterday, Dec 12. */
export function formatTicketRelativeTime(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp)) {
    return "—";
  }

  const diff = now - timestamp;
  if (diff < MINUTE_MS) {
    return "Just now";
  }
  if (diff < HOUR_MS) {
    return `${Math.floor(diff / MINUTE_MS)}m ago`;
  }
  if (diff < DAY_MS) {
    return `${Math.floor(diff / HOUR_MS)}h ago`;
  }

  const startToday = startOfLocalDay(now);
  const yesterday = new Date(startToday);
  yesterday.setDate(yesterday.getDate() - 1);
  if (timestamp >= yesterday.getTime() && timestamp < startToday) {
    return "Yesterday";
  }

  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(timestamp);
}

/** Full timestamp for the title tooltip on a relative date. */
export function formatTicketAbsoluteTime(timestamp: number): string {
  if (!Number.isFinite(timestamp)) {
    return "";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export function TicketRelativeTime({
  timestamp,
  className,
}: {
  timestamp: number;
  className?: string;
}): React.JSX.Element {
  const absolute = formatTicketAbsoluteTime(timestamp);
  return (
    <time
      dateTime={Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined}
      title={absolute}
      suppressHydrationWarning
      className={cn("font-mono text-xs tabular-nums text-muted-foreground", className)}
    >
      {formatTicketRelativeTime(timestamp)}
    </time>
  );
}

const STATUS_DISPLAY: Record<TicketStatus, { label: string; dot: BadgeDotColor }> = {
  submitted: { label: "Submitted", dot: "open" },
  in_progress: { label: "In Progress", dot: "ai" },
  waiting_on_customer: { label: "Waiting", dot: "snoozed" },
  resolved: { label: "Resolved", dot: "neutral" },
};

const PRIORITY_DOT: Record<TicketPriority, BadgeDotColor> = {
  low: "neutral",
  normal: "neutral",
  high: "snoozed",
  urgent: "error",
};

export function TicketStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}): React.JSX.Element {
  const display = STATUS_DISPLAY[status as TicketStatus] ?? {
    label: status,
    dot: "neutral" as BadgeDotColor,
  };
  return (
    <Badge variant="status" dotColor={display.dot} className={className}>
      {display.label}
    </Badge>
  );
}

export function TicketPriorityTag({
  priority,
  className,
}: {
  priority: string;
  className?: string;
}): React.JSX.Element {
  return (
    <Badge
      variant={priority === "urgent" ? "destructive" : priority === "high" ? "snoozed" : "status"}
      dotColor={PRIORITY_DOT[priority as TicketPriority] ?? "neutral"}
      className={cn("label-mono", className)}
    >
      {priority}
    </Badge>
  );
}
