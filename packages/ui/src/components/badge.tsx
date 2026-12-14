import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow]",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-foreground text-background shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]",
        secondary:
          "border-border/60 bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]",
        outline: "border-border-strong text-foreground",
        // Colored variants: translucent fill, tinted 1px border and a soft halo in dark.
        ai: "border-status-ai/35 bg-status-ai/[0.08] text-status-ai shadow-[var(--glow-ai)]",
        open: "border-status-open/35 bg-status-open/[0.08] text-status-open shadow-[var(--glow-open)]",
        snoozed:
          "border-status-snoozed/35 bg-status-snoozed/[0.08] text-status-snoozed shadow-[var(--glow-snoozed)]",
        destructive:
          "border-status-error/35 bg-status-error/[0.08] text-status-error shadow-[var(--glow-error)]",
        // docs/design.md: status badges in Geist Mono capitals, preceded by a colored dot.
        status:
          "label-mono border-border bg-surface/60 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export type BadgeDotColor = "open" | "snoozed" | "error" | "ai" | "neutral";

// Colored dots glow softly in dark (globals.css); the neutral one stays flat.
const DOT_CLASSES: Record<BadgeDotColor, string> = {
  open: "glow-dot-open",
  snoozed: "glow-dot-snoozed",
  error: "glow-dot-error",
  ai: "glow-dot-ai",
  neutral: "h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/70",
};

/** Class names of the status dot of a color, for dots outside a badge. */
function statusDotClassName(color: BadgeDotColor): string {
  return DOT_CLASSES[color];
}

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  /** Colored dot before the label. Shown by default with the `status` variant. */
  dotColor?: BadgeDotColor;
}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, dotColor, children, ...props }, ref) => {
    const dot = dotColor ?? (variant === "status" ? "neutral" : undefined);
    return (
      <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props}>
        {dot ? (
          <span aria-hidden="true" className={DOT_CLASSES[dot]} />
        ) : null}
        {children}
      </span>
    );
  }
);
Badge.displayName = "Badge";

export { Badge, badgeVariants, statusDotClassName };
