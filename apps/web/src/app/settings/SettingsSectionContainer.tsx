"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

type StatusTone = "neutral" | "success" | "warning" | "danger";

interface SettingsSectionContainerProps {
  id: string;
  title: string;
  description: string;
  statusLabel?: string;
  statusTone?: StatusTone;
  isExpanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}

const STATUS_TONE_CLASSNAMES: Record<StatusTone, string> = {
  neutral: "text-muted-foreground",
  success: "border-status-open/40 text-status-open",
  warning: "border-status-snoozed/40 text-status-snoozed",
  danger: "border-status-error/40 text-status-error",
};

export function SettingsSectionContainer({
  id,
  title,
  description,
  statusLabel,
  statusTone = "neutral",
  isExpanded,
  onToggle,
  children,
}: SettingsSectionContainerProps): React.JSX.Element {
  return (
    <section id={id} tabIndex={-1} className="scroll-mt-8 space-y-3">
      <div className="rounded-2xl border p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-medium">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {statusLabel && (
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.04em] ${STATUS_TONE_CLASSNAMES[statusTone]}`}
              >
                {statusLabel}
              </span>
            )}
            <button
              type="button"
              onClick={onToggle}
              data-testid={`settings-section-toggle-${id}`}
              className="inline-flex items-center gap-1 rounded-full border border-border-strong px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
              aria-expanded={isExpanded}
              aria-controls={`${id}-content`}
            >
              {isExpanded ? (
                <>
                  Hide <ChevronUp className="h-3 w-3" />
                </>
              ) : (
                <>
                  Show <ChevronDown className="h-3 w-3" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div id={`${id}-content`} className="space-y-4">
          {children}
        </div>
      )}
    </section>
  );
}
