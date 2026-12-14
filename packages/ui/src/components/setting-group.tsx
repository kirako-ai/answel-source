import * as React from "react";
import { cn } from "../lib/utils";

export interface SettingGroupProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Icon shown in a small well left of the title. */
  icon?: React.ReactNode;
  /** Badge next to the title ("Beta", "Pro"). */
  badge?: React.ReactNode;
  /** Control at the right of the header (a button, a master switch). */
  headerAction?: React.ReactNode;
  /** Heading level of the title. Defaults to 2. */
  headingLevel?: 2 | 3;
}

/** Titled settings card. Put `SettingRow`s inside: they are separated by hairlines. */
const SettingGroup = React.forwardRef<HTMLElement, SettingGroupProps>(
  (
    {
      title,
      description,
      icon,
      badge,
      headerAction,
      headingLevel = 2,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const titleId = React.useId();
    const Heading = headingLevel === 3 ? "h3" : "h2";
    const hasHeader = Boolean(title || description || icon || headerAction);
    return (
      <section
        ref={ref}
        aria-labelledby={title ? titleId : undefined}
        className={cn("terminal-card overflow-hidden rounded-2xl", className)}
        {...props}
      >
        {hasHeader ? (
          <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex min-w-0 items-start gap-3">
              {icon ? (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)] [&_svg]:h-4 [&_svg]:w-4"
                >
                  {icon}
                </span>
              ) : null}
              <div className="min-w-0 space-y-1">
                {title || badge ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {title ? (
                      <Heading
                        id={titleId}
                        className="text-[15px] font-medium leading-6 tracking-[-0.01em] text-foreground"
                      >
                        {title}
                      </Heading>
                    ) : null}
                    {badge}
                  </div>
                ) : null}
                {description ? (
                  <p className="max-w-prose text-[13px] leading-5 text-muted-foreground">
                    {description}
                  </p>
                ) : null}
              </div>
            </div>
            {headerAction ? (
              <div className="flex shrink-0 items-center gap-2">{headerAction}</div>
            ) : null}
          </header>
        ) : null}
        <div className="divide-y divide-border">{children}</div>
      </section>
    );
  }
);
SettingGroup.displayName = "SettingGroup";

export interface SettingRowProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  label: React.ReactNode;
  description?: React.ReactNode;
  /**
   * Id of the control the label names. The description then gets the id `${htmlFor}-description`,
   * to pass to the control's `aria-describedby`.
   */
  htmlFor?: string;
  badge?: React.ReactNode;
}

/** One setting: label and description on the left, the control on the right. */
const SettingRow = React.forwardRef<HTMLDivElement, SettingRowProps>(
  ({ label, description, htmlFor, badge, className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-foreground/[0.02] sm:flex-row sm:items-center sm:justify-between sm:gap-8",
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
              {label}
            </label>
          ) : (
            <span className="text-sm font-medium text-foreground">{label}</span>
          )}
          {badge}
        </div>
        {description ? (
          <p
            id={htmlFor ? `${htmlFor}-description` : undefined}
            className="max-w-prose text-[13px] leading-5 text-muted-foreground"
          >
            {description}
          </p>
        ) : null}
      </div>
      {children ? (
        <div className="flex shrink-0 items-center gap-2 sm:justify-end">{children}</div>
      ) : null}
    </div>
  )
);
SettingRow.displayName = "SettingRow";

export { SettingGroup, SettingRow };
