"use client";

import type { ReactNode } from "react";
import { Badge, type BadgeDotColor } from "@answel/ui";

type StatusTone = "neutral" | "success" | "warning" | "danger";

interface SettingsSectionContainerProps {
  id: string;
  title: string;
  description: string;
  statusLabel?: string;
  statusTone?: StatusTone;
  children: ReactNode;
}

const STATUS_DOT: Record<StatusTone, BadgeDotColor> = {
  neutral: "neutral",
  success: "open",
  warning: "snoozed",
  danger: "error",
};

export function SettingsSectionContainer({
  id,
  title,
  description,
  statusLabel,
  statusTone = "neutral",
  children,
}: SettingsSectionContainerProps): React.JSX.Element {
  return (
    <section id={id} tabIndex={-1} className="scroll-mt-8">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium tracking-tight text-foreground">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
        {statusLabel ? (
          <Badge variant="status" dotColor={STATUS_DOT[statusTone]} className="shrink-0">
            {statusLabel}
          </Badge>
        ) : null}
      </header>
      <div id={`${id}-content`} className="space-y-4">
        {children}
      </div>
    </section>
  );
}
