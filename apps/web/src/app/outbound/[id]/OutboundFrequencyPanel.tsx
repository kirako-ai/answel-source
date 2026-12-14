"use client";

import type { MessageFrequency } from "@answel/types";

interface OutboundFrequencyPanelProps {
  value: MessageFrequency;
  onChange: (value: MessageFrequency) => void;
}

export function OutboundFrequencyPanel({ value, onChange }: OutboundFrequencyPanelProps) {
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-6">
      <h2 className="mb-4 text-lg font-medium text-foreground">Frequency</h2>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as MessageFrequency)}
        className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <option value="once">Once per user</option>
        <option value="once_per_session">Once per session</option>
        <option value="always">Every time conditions are met</option>
      </select>
    </div>
  );
}
