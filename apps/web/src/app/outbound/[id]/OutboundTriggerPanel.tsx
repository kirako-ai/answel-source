"use client";

import { Input } from "@answel/ui";
import type { MessageTrigger } from "@answel/types";
import { OutboundFieldLabel } from "./OutboundFieldLabel";

interface OutboundTriggerPanelProps {
  value: MessageTrigger;
  onChange: (value: MessageTrigger) => void;
}

function parseOptionalInteger(value: string): number | undefined {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function OutboundTriggerPanel({ value, onChange }: OutboundTriggerPanelProps) {
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-6">
      <h2 className="mb-4 text-lg font-medium text-foreground">Trigger</h2>
      <div className="space-y-4">
        <div>
          <OutboundFieldLabel>Show message when</OutboundFieldLabel>
          <select
            value={value.type}
            onChange={(e) => onChange({ ...value, type: e.target.value as MessageTrigger["type"] })}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="immediate">Immediately on page load</option>
            <option value="page_visit">On specific page visit</option>
            <option value="time_on_page">After time on page</option>
            <option value="scroll_depth">After scroll depth</option>
            <option value="event">After event</option>
          </select>
        </div>

        {value.type === "page_visit" && (
          <div className="space-y-2">
            <OutboundFieldLabel>Page URL</OutboundFieldLabel>
            <Input
              value={value.pageUrl || ""}
              onChange={(e) => onChange({ ...value, pageUrl: e.target.value })}
              placeholder="/pricing or https://example.com/pricing"
            />
            <select
              value={value.pageUrlMatch || "contains"}
              onChange={(e) =>
                onChange({
                  ...value,
                  pageUrlMatch: e.target.value as NonNullable<MessageTrigger["pageUrlMatch"]>,
                })
              }
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="exact">Exact match</option>
              <option value="contains">Contains</option>
              <option value="regex">Regex</option>
            </select>
          </div>
        )}

        {value.type === "time_on_page" && (
          <div>
            <OutboundFieldLabel>Delay (seconds)</OutboundFieldLabel>
            <Input
              type="number"
              value={value.delaySeconds ?? 5}
              onChange={(e) =>
                onChange({ ...value, delaySeconds: parseOptionalInteger(e.target.value) })
              }
              min={1}
            />
          </div>
        )}

        {value.type === "scroll_depth" && (
          <div>
            <OutboundFieldLabel>Scroll percentage</OutboundFieldLabel>
            <Input
              type="number"
              value={value.scrollPercent ?? 50}
              onChange={(e) =>
                onChange({ ...value, scrollPercent: parseOptionalInteger(e.target.value) })
              }
              min={1}
              max={100}
            />
          </div>
        )}

        {value.type === "event" && (
          <div>
            <OutboundFieldLabel>Event name</OutboundFieldLabel>
            <Input
              value={value.eventName || ""}
              onChange={(e) => onChange({ ...value, eventName: e.target.value })}
              placeholder="button_clicked"
            />
          </div>
        )}
      </div>
    </div>
  );
}
