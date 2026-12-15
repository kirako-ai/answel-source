"use client";

import { useState } from "react";
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@answel/ui";
import { Clock } from "lucide-react";

export interface SnoozeOption {
  id: "hour" | "later-today" | "tomorrow" | "next-monday";
  label: string;
  at: Date;
}

function atHour(base: Date, hour: number, addDays = 0): Date {
  const date = new Date(base);
  date.setDate(date.getDate() + addDays);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** The four snooze targets, relative to `now`. "Later today" is dropped once its time has passed. */
export function getSnoozeOptions(now: Date): SnoozeOption[] {
  const options: SnoozeOption[] = [
    { id: "hour", label: "In 1 hour", at: new Date(now.getTime() + 60 * 60 * 1000) },
  ];
  const laterToday = atHour(now, now.getHours() >= 18 ? 20 : 18);
  if (laterToday.getTime() > now.getTime()) {
    options.push({ id: "later-today", label: "Later today", at: laterToday });
  }
  options.push({ id: "tomorrow", label: "Tomorrow morning", at: atHour(now, 9, 1) });
  // Sunday is 0: the next Monday is always 1 to 7 days away
  const daysToMonday = (8 - now.getDay()) % 7 || 7;
  options.push({ id: "next-monday", label: "Next Monday", at: atHour(now, 9, daysToMonday) });
  return options;
}

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayTimeFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const dayMonthFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function formatSnoozeHint(at: Date, now: Date): string {
  const sameDay = at.toDateString() === now.toDateString();
  return (sameDay ? timeFormat : dayTimeFormat).format(at).replace(",", "");
}

/**
 * When a snoozed conversation reopens, for the toast and the "Reopens" badge:
 * "18:00" today, "Tomorrow 09:00", then "Mon 09:00" within a week, "21 Dec 09:00" beyond.
 */
export function formatSnoozeUntil(at: Date, now: Date): string {
  const time = timeFormat.format(at);
  if (at.toDateString() === now.toDateString()) return time;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (at.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  if (at.getTime() - now.getTime() < 6 * 24 * 60 * 60 * 1000) {
    return dayTimeFormat.format(at).replace(",", "");
  }
  return `${dayMonthFormat.format(at)} ${time}`;
}

interface InboxSnoozeMenuProps {
  isSnoozed: boolean;
  isUpdating?: boolean;
  /** `label` is the human wake-up time, e.g. "Tomorrow 09:00" */
  onSnooze: (until: number, label: string) => void;
  onUnsnooze: () => void;
  /** Icon-only trigger for a narrow header; the label stays for screen readers. */
  iconOnly?: boolean;
}

export function InboxSnoozeMenu({
  isSnoozed,
  isUpdating = false,
  onSnooze,
  onUnsnooze,
  iconOnly = false,
}: InboxSnoozeMenuProps): React.JSX.Element {
  // Targets are computed when the menu opens, so the hints are never stale
  const [now, setNow] = useState(() => new Date());

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) {
          setNow(new Date());
        }
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("h-8 shrink-0 whitespace-nowrap rounded-full", iconOnly && "w-8 px-0")}
          disabled={isUpdating}
          data-testid="inbox-snooze-trigger"
          title="Snooze conversation"
          aria-label="Snooze conversation"
        >
          <Clock className={cn("h-4 w-4", !iconOnly && "mr-1")} />
          <span className={iconOnly ? "sr-only" : undefined}>
            {isSnoozed ? "Snoozed" : "Snooze"}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[220px]">
        {getSnoozeOptions(now).map((option) => (
          <DropdownMenuItem
            key={option.id}
            onSelect={() => onSnooze(option.at.getTime(), formatSnoozeUntil(option.at, new Date()))}
            data-testid={`inbox-snooze-${option.id}`}
          >
            <span className="flex-1">{option.label}</span>
            <span className="ml-4 font-mono text-[11px] text-muted-foreground">
              {formatSnoozeHint(option.at, now)}
            </span>
          </DropdownMenuItem>
        ))}
        {isSnoozed ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onUnsnooze} data-testid="inbox-unsnooze">
              Unsnooze and reopen
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
