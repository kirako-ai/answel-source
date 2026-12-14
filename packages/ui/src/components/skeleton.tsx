import * as React from "react";
import { cn } from "../lib/utils";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Render a row of pulsing list bars inside a card frame. */
  lines?: number;
}

/** Subtle dark/light-aware pulsing placeholder for cards, tables, and lists. */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-md bg-surface-2/90 motion-reduce:animate-none",
        className
      )}
      {...props}
    />
  );
}

/** Ready-made Terminal 2.0 card skeleton with stacked lines. */
export function SkeletonCard({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn("terminal-card space-y-3 rounded-2xl p-5", className)}
    >
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-7 w-32" />
      {Array.from({ length: Math.max(0, lines - 2) }).map((_, index) => (
        <Skeleton
          key={index}
          className={cn("h-3", index % 2 === 0 ? "w-full" : "w-3/4")}
        />
      ))}
    </div>
  );
}

/** Ready-made Terminal 2.0 table/list skeleton. */
export function SkeletonRows({
  rows = 5,
  className,
}: {
  rows?: number;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn("terminal-card divide-y divide-border overflow-hidden rounded-2xl", className)}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-5 py-3.5">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn("h-3.5", index % 2 === 0 ? "w-44" : "w-56")} />
            <Skeleton className={cn("h-2.5", index % 3 === 0 ? "w-64" : "w-48")} />
          </div>
          <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}
