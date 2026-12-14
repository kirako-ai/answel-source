import * as React from "react";
import { cn } from "../lib/utils";

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Mono capitals above the title ("SETTINGS"). */
  eyebrow?: React.ReactNode;
  /** Buttons aligned to the right of the title. */
  actions?: React.ReactNode;
  /** Tabs rendered under the header, usually a `TabsList`. */
  tabs?: React.ReactNode;
  /** Badge next to the title. */
  badge?: React.ReactNode;
  /** Icon shown in a small well left of the title block. */
  icon?: React.ReactNode;
  /** Faint accent spotlight behind the header, for top-level pages. */
  ambient?: boolean;
}

/** Standard admin page header: 24px title, optional eyebrow, description, actions and tabs. */
const PageHeader = React.forwardRef<HTMLElement, PageHeaderProps>(
  (
    { title, description, eyebrow, actions, tabs, badge, icon, ambient = false, className, ...props },
    ref
  ) => (
    <header
      ref={ref}
      className={cn("flex flex-col gap-4", ambient && "relative isolate", className)}
      {...props}
    >
      {ambient ? (
        <div
          aria-hidden="true"
          className="terminal-ambient-beam pointer-events-none absolute -top-10 left-1/2 -z-10 h-40 w-[min(56rem,100%)] -translate-x-1/2"
        />
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          {icon ? (
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)] [&_svg]:h-[18px] [&_svg]:w-[18px]"
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0 space-y-1.5">
            {eyebrow ? <p className="label-mono text-muted-foreground/80">{eyebrow}</p> : null}
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-medium leading-tight tracking-[-0.025em] text-foreground">
                {title}
              </h1>
              {badge}
            </div>
            {description ? (
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {tabs}
    </header>
  )
);
PageHeader.displayName = "PageHeader";

export { PageHeader };
