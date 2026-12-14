"use client";

import { Badge, cn } from "@answel/ui";
import type { InboxAssigneeView } from "./inboxRenderTypes";

export type InboxView = InboxAssigneeView | "tickets" | "mentions";

export const INBOX_VIEWS: Array<{ value: InboxView; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
  { value: "tickets", label: "Tickets" },
  { value: "mentions", label: "Mentions" },
];

export function parseInboxView(value: string | null | undefined): InboxView {
  return INBOX_VIEWS.some((view) => view.value === value) ? (value as InboxView) : "all";
}

export function toAssigneeView(view: InboxView): InboxAssigneeView {
  return view === "mine" || view === "unassigned" ? view : "all";
}

export interface InboxStatusCounts {
  open: number;
  snoozed: number;
  unread: number;
}

interface InboxViewTabsProps {
  view: InboxView;
  onViewChange: (view: InboxView) => void;
  /** Live summary of the loaded conversations, shown on the right of the strip. */
  counts?: InboxStatusCounts;
}

/** Top strip of the unified inbox: conversation views plus Tickets and Mentions. */
export function InboxViewTabs({
  view,
  onViewChange,
  counts,
}: InboxViewTabsProps): React.JSX.Element {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 bg-surface/40 px-4 py-2.5"
      data-testid="inbox-view-strip"
    >
      <div
        className="flex flex-wrap items-center gap-1 rounded-full border border-border/70 bg-canvas/60 p-0.5"
        role="tablist"
        aria-label="Inbox views"
        data-testid="inbox-view-tabs"
      >
        {INBOX_VIEWS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={view === item.value}
            onClick={() => onViewChange(item.value)}
            data-testid={`inbox-view-${item.value}`}
            className={cn(
              "rounded-full border px-3 py-1 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors",
              view === item.value
                ? "border-border-strong/70 bg-surface-2 text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {counts ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="inbox-status-summary">
          <Badge variant="status" dotColor="open" data-testid="inbox-count-open">
            {counts.open} open
          </Badge>
          <Badge variant="status" dotColor="snoozed" data-testid="inbox-count-snoozed">
            {counts.snoozed} snoozed
          </Badge>
          <Badge variant="status" dotColor="ai" data-testid="inbox-count-unread">
            {counts.unread} unread
          </Badge>
        </div>
      ) : null}
    </div>
  );
}
