import type { ComponentPropsWithRef } from "react";
import { classNames } from "./classNames";

/** ai: the client's accent, AA on the widget surfaces; ok, warn, danger: statuses. */
export type BadgeVariant = "neutral" | "ai" | "ok" | "warn" | "danger";

export interface BadgeProps extends ComponentPropsWithRef<"span"> {
  variant?: BadgeVariant;
  /** Small dot before the text (statuses). */
  dot?: boolean;
}

/** Mono caps badge, radius 6. Classes: answel-badge, answel-badge-{variant}, answel-badge-dot. */
export function Badge({
  variant = "neutral",
  dot = false,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={classNames(
        "answel-badge",
        variant !== "neutral" && `answel-badge-${variant}`,
        className
      )}
      {...rest}
    >
      {dot && <span className="answel-badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
