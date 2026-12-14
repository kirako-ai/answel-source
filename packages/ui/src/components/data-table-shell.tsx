"use client";

import * as React from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "../lib/utils";

export interface DataTableShellProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Toolbar above the table (search, filters, actions). */
  toolbar?: React.ReactNode;
  /** Footer under the table (pagination, counts). */
  footer?: React.ReactNode;
}

/**
 * Card container for dense tables (adapted from 21st.dev Leads Data Table). Put a plain
 * `<table>` inside: header cells get `label-mono` capitals on a tinted band, rows get 1px
 * dividers and a hover tint, and rows with `data-state="selected"` get an accent bar on the left.
 */
const DataTableShell = React.forwardRef<HTMLDivElement, DataTableShellProps>(
  ({ toolbar, footer, className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("terminal-card overflow-hidden rounded-2xl border border-border", className)}
      {...props}
    >
      {toolbar ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          {toolbar}
        </div>
      ) : null}
      <div
        className={cn(
          "overflow-x-auto",
          "[&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_table]:text-sm",
          "[&_thead_tr]:bg-surface-2/40",
          "[&_th]:label-mono [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-border [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium [&_th]:text-muted-foreground",
          "[&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle",
          "[&_tbody_tr]:border-b [&_tbody_tr]:border-border/70 [&_tbody_tr:last-child]:border-b-0 [&_tbody_tr]:transition-colors [&_tbody_tr]:duration-150 [&_tbody_tr:hover]:bg-foreground/[0.025]",
          "[&_tbody_tr[data-state=selected]]:bg-primary/[0.06] [&_tbody_tr[data-state=selected]_td:first-child]:shadow-[inset_2px_0_0_rgb(var(--primary))]"
        )}
      >
        {children}
      </div>
      {footer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/40 px-3 py-2.5 text-xs text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </div>
  )
);
DataTableShell.displayName = "DataTableShell";

export interface BulkActionBarProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
> {
  /** Number of selected rows. The bar is hidden when it is 0. */
  selectedCount: number;
  /** Label after the count. Defaults to "selected". */
  selectedLabel?: React.ReactNode;
  /** Action buttons. */
  actions?: React.ReactNode;
  /** Clears the selection; shows a close button when set. */
  onClear?: () => void;
  clearLabel?: string;
}

/**
 * Floating glass bar at the bottom of the viewport while table rows are selected. It springs in
 * when the selection starts and leaves at once when it is cleared.
 */
const BulkActionBar = React.forwardRef<HTMLDivElement, BulkActionBarProps>(
  (
    {
      selectedCount,
      selectedLabel = "selected",
      actions,
      onClear,
      clearLabel = "Clear selection",
      className,
      style,
      ...props
    },
    ref
  ) => {
    const reduceMotion = useReducedMotion();
    if (selectedCount <= 0) return null;
    return (
      <motion.div
        ref={ref}
        role="toolbar"
        aria-label="Bulk actions"
        initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.8 }}
        style={{ x: "-50%", ...style }}
        className={cn(
          "fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100%-2rem)] items-center gap-3 rounded-full border border-border-strong bg-popover/80 py-1.5 pl-4 pr-1.5 text-sm text-foreground backdrop-blur-xl",
          "shadow-[inset_0_1px_0_var(--card-highlight),var(--elevated-shadow)]",
          className
        )}
        {...props}
      >
        <span className="whitespace-nowrap">
          <span className="font-mono tabular-nums">{selectedCount}</span>{" "}
          <span className="text-muted-foreground">{selectedLabel}</span>
        </span>
        {actions ? (
          <>
            <span aria-hidden="true" className="h-5 w-px bg-border-strong/70" />
            <div className="flex items-center gap-1.5 overflow-x-auto">{actions}</div>
          </>
        ) : null}
        {onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{clearLabel}</span>
          </button>
        ) : null}
      </motion.div>
    );
  }
);
BulkActionBar.displayName = "BulkActionBar";

export { DataTableShell, BulkActionBar };
