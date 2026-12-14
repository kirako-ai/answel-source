import * as React from "react";
import { cn } from "../lib/utils";
import { Snippet } from "./snippet";

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** Icon element, usually a lucide icon. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  /** Optional copyable command shown under the description ("npm i @answel/sdk"). */
  snippet?: string | string[];
  /** Main action, usually a `Button`. */
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
}

/** Centered empty state with a faint cyan glow, for lists and pages without data yet. */
const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  ({ icon, title, description, snippet, action, secondaryAction, className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "terminal-glow flex flex-col items-center justify-center rounded-2xl border border-dashed border-border px-6 py-14 text-center",
        className
      )}
      {...props}
    >
      {icon ? (
        <div className="terminal-card mb-5 flex h-12 w-12 items-center justify-center rounded-xl text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-medium tracking-[-0.01em] text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>
      {snippet ? <Snippet text={snippet} className="mt-5 w-full max-w-md text-left" /> : null}
      {action || secondaryAction ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  )
);
EmptyState.displayName = "EmptyState";

export { EmptyState };
