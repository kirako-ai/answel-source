import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@answel/ui";

/**
 * Native `<select>` styled like the kit's `SelectTrigger`. Kept native where the browser picker
 * is enough (and where tests drive it with change events).
 */
export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }
>(({ className, wrapperClassName, children, ...props }, ref) => (
  <div className={cn("relative", wrapperClassName)}>
    <select
      ref={ref}
      className={cn(
        "h-9 w-full cursor-pointer appearance-none rounded-lg border border-border-strong/80 bg-surface-2/60 pl-3 pr-9 text-sm text-foreground",
        "shadow-[inset_0_1px_0_var(--card-highlight)] transition-[border-color,box-shadow] duration-150",
        "hover:border-border-strong focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      aria-hidden="true"
      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
    />
  </div>
));
NativeSelect.displayName = "NativeSelect";
