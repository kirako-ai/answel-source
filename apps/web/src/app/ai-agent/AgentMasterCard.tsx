import { Badge, Switch, cn } from "@answel/ui";

interface AgentMasterCardProps {
  icon: React.ReactNode;
  title: string;
  /** Optional badge after the title. */
  badge?: React.ReactNode;
  description: React.ReactNode;
  toggleLabel: string;
  toggleDescription: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  "data-testid"?: string;
}

/**
 * Hero card at the top of an agent's settings: identity, live status and the master switch.
 * The switch sits next to the text block of its label, as the end-to-end tests look for it.
 */
export function AgentMasterCard({
  icon,
  title,
  badge,
  description,
  toggleLabel,
  toggleDescription,
  checked,
  onCheckedChange,
  "data-testid": testId,
}: AgentMasterCardProps): React.JSX.Element {
  return (
    <section
      className="terminal-card relative isolate overflow-hidden rounded-2xl"
      data-testid={testId}
    >
      <div
        aria-hidden="true"
        className="terminal-ambient-beam pointer-events-none absolute inset-x-0 -top-10 -z-10 h-36"
      />
      <div className="flex items-start gap-3.5 px-5 pt-5">
        <span
          aria-hidden="true"
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-surface-2/80 shadow-[inset_0_1px_0_var(--card-highlight)] transition-colors [&_svg]:h-[18px] [&_svg]:w-[18px]",
            checked
              ? "border-status-ai/35 text-status-ai shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]"
              : "border-border text-muted-foreground"
          )}
        >
          {icon}
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[17px] font-medium leading-6 tracking-[-0.015em] text-foreground">
              {title}
            </h2>
            {badge}
            <Badge variant="status" dotColor={checked ? "ai" : "neutral"}>
              {checked ? "ACTIVE" : "PAUSED"}
            </Badge>
          </div>
          <p className="max-w-2xl text-[13px] leading-5 text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="mx-5 mb-5 mt-4 flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-2/40 px-4 py-3 shadow-[inset_0_1px_0_var(--card-highlight)]">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{toggleLabel}</p>
          <p className="text-[13px] leading-5 text-muted-foreground">{toggleDescription}</p>
        </div>
        <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={toggleLabel} />
      </div>
    </section>
  );
}
