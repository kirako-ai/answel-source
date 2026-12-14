"use client";

import * as React from "react";
import { ChevronRight, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "../lib/utils";
import { Badge, statusDotClassName, type BadgeDotColor, type BadgeProps } from "./badge";
import { formatJson, formatLatency } from "./tool-call-inspector";

export type LogLevel = "info" | "success" | "warning" | "error" | "ai" | "debug";

export interface LogEntry {
  id: string;
  /** ISO date string, Date or epoch milliseconds. */
  timestamp: string | number | Date;
  level: LogLevel;
  /** Service, channel or source ("widget", "email", "agent"). */
  source?: string;
  /** One-line summary of the event. */
  message: string;
  /** HTTP status code or another short code. */
  statusCode?: number | string;
  /** Confidence between 0 and 1 (AI answers). */
  confidence?: number;
  latencyMs?: number;
  /** Detail shown when the row is expanded, rendered as JSON. */
  details?: unknown;
}

export interface InteractiveLogsTableProps extends React.HTMLAttributes<HTMLDivElement> {
  logs: LogEntry[];
  /** Levels offered as filter pills. Defaults to the levels present in `logs`. */
  levels?: LogLevel[];
  searchPlaceholder?: string;
  emptyMessage?: React.ReactNode;
  /** Custom timestamp formatting. Defaults to the local time with seconds. */
  formatTimestamp?: (timestamp: LogEntry["timestamp"]) => string;
  /** Extra controls at the right of the toolbar (export, refresh...). */
  toolbar?: React.ReactNode;
  /** Actions rendered in a bar inside the expanded detail of a row (replay, open, create...). */
  renderDetailsActions?: (entry: LogEntry) => React.ReactNode;
}

const LEVEL_DOT: Record<LogLevel, BadgeDotColor> = {
  info: "neutral",
  debug: "neutral",
  success: "open",
  warning: "snoozed",
  error: "error",
  ai: "ai",
};

// Luminous level badges: colored levels use the tinted badge variants, neutral ones stay mono.
const LEVEL_BADGE: Record<LogLevel, NonNullable<BadgeProps["variant"]>> = {
  info: "status",
  debug: "status",
  success: "open",
  warning: "snoozed",
  error: "destructive",
  ai: "ai",
};

/** Semantic color of the status column: HTTP class, or confidence band for AI answers. */
function statusTone(log: LogEntry): string {
  if (log.statusCode !== undefined) {
    const code = Number(log.statusCode);
    if (!Number.isFinite(code)) return "text-muted-foreground";
    if (code >= 500) return "text-status-error";
    if (code >= 400) return "text-status-snoozed";
    if (code >= 200 && code < 300) return "text-status-open";
    return "text-muted-foreground";
  }
  if (log.confidence !== undefined) {
    if (log.confidence >= 0.8) return "text-status-open";
    if (log.confidence >= 0.5) return "text-status-snoozed";
    return "text-status-error";
  }
  return "text-muted-foreground";
}

const EXPAND_VARIANTS = {
  open: { height: "auto", opacity: 1 },
  collapsed: { height: 0, opacity: 0 },
};

function defaultFormatTimestamp(timestamp: LogEntry["timestamp"]): string {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return String(timestamp);
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/**
 * Dense observability table with search, level filters and rows that expand to their JSON
 * detail (adapted from 21st.dev Interactive Logs Table).
 */
const InteractiveLogsTable = React.forwardRef<HTMLDivElement, InteractiveLogsTableProps>(
  (
    {
      logs,
      levels,
      searchPlaceholder = "Search logs",
      emptyMessage = "No matching events.",
      formatTimestamp = defaultFormatTimestamp,
      toolbar,
      renderDetailsActions,
      className,
      ...props
    },
    ref
  ) => {
    const [query, setQuery] = React.useState("");
    const [activeLevels, setActiveLevels] = React.useState<Set<LogLevel>>(() => new Set());
    const [expanded, setExpanded] = React.useState<string | null>(null);
    const reduceMotion = useReducedMotion();
    const expandTransition = reduceMotion
      ? { duration: 0 }
      : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

    const levelOptions = React.useMemo(
      () => levels ?? Array.from(new Set(logs.map((log) => log.level))),
      [levels, logs]
    );

    const filtered = React.useMemo(() => {
      const needle = query.trim().toLowerCase();
      return logs.filter((log) => {
        if (activeLevels.size > 0 && !activeLevels.has(log.level)) return false;
        if (!needle) return true;
        return [log.message, log.source, log.statusCode, log.id]
          .filter((part) => part !== undefined)
          .some((part) => String(part).toLowerCase().includes(needle));
      });
    }, [logs, query, activeLevels]);

    const toggleLevel = (level: LogLevel) => {
      setActiveLevels((current) => {
        const next = new Set(current);
        if (next.has(level)) next.delete(level);
        else next.add(level);
        return next;
      });
    };

    return (
      <div
        ref={ref}
        className={cn("terminal-card overflow-hidden rounded-2xl border border-border", className)}
        {...props}
      >
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">{searchPlaceholder}</span>
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-full border border-border bg-surface-2/50 pl-9 pr-3 font-mono text-[13px] text-foreground shadow-[inset_0_1px_2px_rgb(0_0_0/0.2)] transition-colors placeholder:text-muted-foreground hover:border-border-strong focus-visible:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </label>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter by level"
          >
            {levelOptions.map((level) => {
              const active = activeLevels.has(level);
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleLevel(level)}
                  className={cn(
                    "label-mono inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 transition-[color,background-color,border-color,box-shadow] duration-150",
                    active
                      ? "border-border-strong bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]"
                      : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground"
                  )}
                >
                  <span aria-hidden="true" className={statusDotClassName(LEVEL_DOT[level])} />
                  {level}
                </button>
              );
            })}
            <span className="label-mono hidden px-1 tabular-nums text-muted-foreground/70 sm:inline">
              {filtered.length}/{logs.length}
            </span>
            {toolbar}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-2/40">
                <th scope="col" className="w-8 px-3 py-2">
                  <span className="sr-only">Expand</span>
                </th>
                {["Time", "Level", "Source", "Message", "Status", "Latency"].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className={cn(
                      "label-mono whitespace-nowrap px-3 py-2 font-medium text-muted-foreground",
                      label === "Latency" && "text-right"
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-10 text-center font-sans text-sm text-muted-foreground"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const isOpen = expanded === log.id;
                  const hasDetails = log.details !== undefined;
                  const detailsActions =
                    isOpen && hasDetails ? renderDetailsActions?.(log) : null;
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={hasDetails ? () => setExpanded(isOpen ? null : log.id) : undefined}
                        className={cn(
                          "border-b border-border/70 transition-colors duration-150 last:border-b-0 hover:bg-foreground/[0.025]",
                          hasDetails && "cursor-pointer",
                          isOpen && "border-b-0 bg-surface-2/50 hover:bg-surface-2/50"
                        )}
                      >
                        <td
                          className={cn(
                            "px-3 py-2 align-middle",
                            isOpen && "shadow-[inset_2px_0_0_rgb(var(--primary))]"
                          )}
                        >
                          {hasDetails ? (
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              aria-label={isOpen ? "Hide details" : "Show details"}
                              onClick={(event) => {
                                event.stopPropagation();
                                setExpanded(isOpen ? null : log.id);
                              }}
                              className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
                            >
                              <ChevronRight
                                className={cn(
                                  "h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none",
                                  isOpen && "rotate-90 text-foreground"
                                )}
                                aria-hidden="true"
                              />
                            </button>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {formatTimestamp(log.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <Badge
                            variant={LEVEL_BADGE[log.level]}
                            dotColor={LEVEL_DOT[log.level]}
                            className="label-mono py-px"
                          >
                            {log.level}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                          {log.source ?? "—"}
                        </td>
                        <td className="max-w-[28rem] truncate px-3 py-2 font-sans text-[13px] text-foreground">
                          {log.message}
                        </td>
                        <td
                          className={cn(
                            "whitespace-nowrap px-3 py-2 font-medium tabular-nums",
                            statusTone(log)
                          )}
                        >
                          {log.statusCode ??
                            (log.confidence !== undefined
                              ? `${Math.round(log.confidence * 100)}%`
                              : "—")}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">
                          {log.latencyMs !== undefined ? formatLatency(log.latencyMs) : "—"}
                        </td>
                      </tr>
                      <AnimatePresence initial={false}>
                        {isOpen && hasDetails ? (
                          <motion.tr
                            key={`${log.id}-details`}
                            initial="collapsed"
                            animate="open"
                            exit="collapsed"
                            className="border-b border-border/70 bg-surface-2/50 last:border-b-0"
                          >
                            <td
                              colSpan={7}
                              className="p-0 shadow-[inset_2px_0_0_rgb(var(--primary))]"
                            >
                              <motion.div
                                variants={EXPAND_VARIANTS}
                                transition={expandTransition}
                                className="overflow-hidden"
                              >
                                <div className="space-y-2 px-3 pb-3">
                                  {detailsActions ? (
                                    <div
                                      className="flex flex-wrap items-center gap-2 pt-0.5"
                                      data-testid="log-details-actions"
                                    >
                                      {detailsActions}
                                    </div>
                                  ) : null}
                                  <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-background/80 p-3 text-xs leading-5 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
                                    {formatJson(log.details)}
                                  </pre>
                                </div>
                              </motion.div>
                            </td>
                          </motion.tr>
                        ) : null}
                      </AnimatePresence>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
);
InteractiveLogsTable.displayName = "InteractiveLogsTable";

export { InteractiveLogsTable };
