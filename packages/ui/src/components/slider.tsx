"use client";

import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "../lib/utils";

export interface SliderProps extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
  /**
   * Accessible name of each thumb. A string names a single thumb; an array names the thumbs of
   * a range in order.
   */
  thumbLabel?: string | string[];
}

/** Range input: dark track, luminous accent fill and a ringed thumb. */
const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  ({ className, thumbLabel, ...props }, ref) => {
    const values = props.value ?? props.defaultValue ?? [props.min ?? 0];
    return (
      <SliderPrimitive.Root
        ref={ref}
        className={cn(
          "relative flex w-full touch-none select-none items-center py-1.5 data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
          className
        )}
        {...props}
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow rounded-full bg-surface-2 shadow-[inset_0_0_0_1px_rgb(var(--border))]">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary shadow-[var(--glow-range)]" />
        </SliderPrimitive.Track>
        {values.map((_, index) => (
          <SliderPrimitive.Thumb
            key={index}
            aria-label={Array.isArray(thumbLabel) ? thumbLabel[index] : thumbLabel}
            className={cn(
              "block h-4 w-4 cursor-grab rounded-full border-2 border-primary bg-background shadow-[var(--glow-primary-sm)]",
              "transition-[transform,box-shadow] duration-150 ease-out hover:scale-110 active:scale-95 active:cursor-grabbing",
              "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30",
              "motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
            )}
          />
        ))}
      </SliderPrimitive.Root>
    );
  }
);
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
