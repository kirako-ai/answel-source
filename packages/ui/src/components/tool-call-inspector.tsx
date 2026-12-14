"use client";

import * as React from "react";
import { ChevronRight, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { Badge } from "./badge";

export type ToolCallStatus = "running" | "complete" | "error";

export interface ToolCallInspectorProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "title"
> {
  /** Tool or function name ("search_articles"). */
  name: string;
  status: ToolCallStatus;
  /** Arguments passed to the tool, rendered as JSON. */
  input?: unknown;
  /** Value returned by the tool (or the error), rendered as JSON. */
  result?: unknown;
  /** Latency in milliseconds. */
  latencyMs?: number;
  /** Optional one-line summary shown next to the signature. */
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const STATUS_META: Record<
  ToolCallStatus,
  { label: string; dot: "ai" | "open" | "error"; icon: React.ReactNode }
> = {
  running: {
    label: "Running",
    dot: "ai",
    icon: <LoaderCircle className="h-4 w-4 animate-spin text-status-ai" aria-hidden="true" />,
  },
  complete: {
    label: "Complete",
    dot: "open",
    icon: <CircleCheck className="h-4 w-4 text-status-open" aria-hidden="true" />,
  },
  error: {
    label: "Error",
    dot: "error",
    icon: <CircleAlert className="h-4 w-4 text-status-error" aria-hidden="true" />,
  },
};

export function formatJson(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export function formatLatency(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function signature(name: string, input: unknown): string {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return `${name}(${Object.keys(input).join(", ")})`;
  }
  return `${name}()`;
}

function JsonPanel({ label, value, tone }: { label: string; value: unknown; tone?: "error" }) {
  const text = formatJson(value);
  return (
    <div className="min-w-0 rounded-lg border border-border bg-background">
      <div className="border-b border-border px-3 py-2">
        <span className="label-mono text-muted-foreground">{label}</span>
      </div>
      <pre
        className={cn(
          "max-h-72 overflow-auto p-3 font-mono text-xs leading-5",
          tone === "error" ? "text-status-error" : "text-foreground"
        )}
      >
        {text || <span className="text-muted-foreground">—</span>}
      </pre>
    </div>
  );
}

/** Collapsible trace card for one AI tool or retrieval call. */
const ToolCallInspector = React.forwardRef<HTMLDivElement, ToolCallInspectorProps>(
  (
    {
      name,
      status,
      input,
      result,
      latencyMs,
      summary,
      defaultOpen = false,
      open: openProp,
      onOpenChange,
      className,
      ...props
    },
    ref
  ) => {
    const [openState, setOpenState] = React.useState(defaultOpen);
    const open = openProp ?? openState;
    const contentId = React.useId();
    const meta = STATUS_META[status];

    const toggle = () => {
      const next = !open;
      if (openProp === undefined) setOpenState(next);
      onOpenChange?.(next);
    };

    return (
      <div
        ref={ref}
        className={cn("terminal-card overflow-hidden rounded-xl border border-border", className)}
        {...props}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={toggle}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/60"
        >
          <ChevronRight
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
              open && "rotate-90"
            )}
            aria-hidden="true"
          />
          {meta.icon}
          <code className="min-w-0 truncate font-mono text-[13px] text-foreground">
            {signature(name, input)}
          </code>
          {summary ? (
            <span className="hidden min-w-0 truncate text-sm text-muted-foreground sm:inline">
              {summary}
            </span>
          ) : null}
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {latencyMs !== undefined ? (
              <span className="kbd-chip tabular-nums">{formatLatency(latencyMs)}</span>
            ) : null}
            <Badge variant="status" dotColor={meta.dot}>
              {meta.label}
            </Badge>
          </span>
        </button>
        {open ? (
          <div id={contentId} className="grid gap-3 border-t border-border p-4 md:grid-cols-2">
            <JsonPanel label="Input" value={input} />
            <JsonPanel
              label={status === "error" ? "Error" : "Result"}
              value={status === "running" && result === undefined ? "Waiting for result…" : result}
              tone={status === "error" ? "error" : undefined}
            />
          </div>
        ) : null}
      </div>
    );
  }
);
ToolCallInspector.displayName = "ToolCallInspector";

export { ToolCallInspector };
