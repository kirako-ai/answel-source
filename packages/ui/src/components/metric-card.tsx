"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { cn } from "../lib/utils";

export interface MetricSparklinePoint {
  label: string;
  value: number;
}

export type MetricGlowTone = "ai" | "open" | "amber" | "neutral";

export interface MetricCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** Mono label above the value ("CONVERSATIONS"). */
  label: React.ReactNode;
  value: React.ReactNode;
  /** Change versus the previous period, in percent (12.5 means +12.5%). */
  delta?: number;
  /** Set when a lower value is better (response time): a drop then reads as positive. */
  invertDelta?: boolean;
  /** Text after the delta ("vs last week"). */
  deltaLabel?: React.ReactNode;
  /** Small text under the value. */
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  sparklineData?: MetricSparklinePoint[];
  /** `accent` draws the sparkline in cyan, for the one metric that matters on the screen. */
  sparklineTone?: "neutral" | "accent";
  /** Small text under the label ("Last 7 days"). */
  subtitle?: React.ReactNode;
  /** Footer strip, left side (a delta sentence, a link). */
  footerLeft?: React.ReactNode;
  /** Footer strip, right side (secondary stats). */
  footerRight?: React.ReactNode;
  /** Color of the chart and its glow. Defaults to `ai` for `sparklineTone="accent"`, else `neutral`. */
  glowTone?: MetricGlowTone;
  /** Height of the chart in pixels. Defaults to 64. */
  chartHeight?: number;
}

const TONE_VAR: Record<MetricGlowTone, string> = {
  ai: "var(--status-ai)",
  open: "var(--status-open)",
  amber: "var(--status-snoozed)",
  neutral: "var(--muted-foreground)",
};

/**
 * True once mounted in a browser that can measure the chart. Recharts sizes itself with
 * ResizeObserver, which SSR and jsdom lack: the chart is then left out instead of crashing.
 */
function useCanRenderChart(): boolean {
  const [canRender, setCanRender] = React.useState(false);
  React.useEffect(() => {
    setCanRender(typeof window !== "undefined" && typeof window.ResizeObserver !== "undefined");
  }, []);
  return canRender;
}

/**
 * KPI tile: label, large value, delta pill, and an optional glowing area chart over a dot grid
 * (adapted from 21st.dev Progress Metric Card).
 */
const MetricCard = React.forwardRef<HTMLDivElement, MetricCardProps>(
  (
    {
      label,
      value,
      delta,
      invertDelta = false,
      deltaLabel,
      hint,
      icon,
      sparklineData,
      sparklineTone = "neutral",
      subtitle,
      footerLeft,
      footerRight,
      glowTone,
      chartHeight = 64,
      className,
      style,
      ...props
    },
    ref
  ) => {
    const gradientId = `metric-${React.useId().replace(/:/g, "")}`;
    const canRenderChart = useCanRenderChart();
    const reduceMotion = useReducedMotion();
    const tone: MetricGlowTone = glowTone ?? (sparklineTone === "accent" ? "ai" : "neutral");
    const color = "rgb(var(--metric-color))";
    const positive = delta === undefined ? undefined : invertDelta ? delta <= 0 : delta >= 0;
    const hasChart = Boolean(sparklineData && sparklineData.length > 1);
    const lastIndex = (sparklineData?.length ?? 0) - 1;

    return (
      <div
        ref={ref}
        className={cn(
          "terminal-card relative flex flex-col overflow-hidden rounded-2xl border border-border",
          className
        )}
        style={{ ["--metric-color" as string]: TONE_VAR[tone], ...style }}
        {...props}
      >
        <div className="relative isolate flex flex-1 flex-col gap-4 p-5">
          {/* Ambient tint in the top right corner, in the chart color. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 -z-10 h-48 w-48 rounded-full"
            style={{
              background:
                "radial-gradient(closest-side, rgb(var(--metric-color) / calc(var(--glow-chart) * 0.12)), transparent)",
            }}
          />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <span className="label-mono block text-muted-foreground">{label}</span>
              {subtitle ? <p className="text-xs text-muted-foreground/80">{subtitle}</p> : null}
            </div>
            {icon ? (
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)] [&_svg]:h-4 [&_svg]:w-4"
              >
                {icon}
              </span>
            ) : null}
          </div>

          <div className="min-w-0">
            <div className="text-[30px] font-medium leading-none tracking-[-0.035em] tabular-nums text-foreground">
              {value}
            </div>
            {delta !== undefined || deltaLabel || hint ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {delta !== undefined ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px font-mono text-[11px] tabular-nums",
                      positive
                        ? "border-status-open/30 bg-status-open/[0.08] text-status-open shadow-[var(--glow-open)]"
                        : "border-status-error/30 bg-status-error/[0.08] text-status-error shadow-[var(--glow-error)]"
                    )}
                  >
                    {delta >= 0 ? (
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                    )}
                    {`${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%`}
                  </span>
                ) : null}
                {deltaLabel ? <span>{deltaLabel}</span> : null}
                {hint ? <span>{hint}</span> : null}
              </div>
            ) : null}
          </div>

          {hasChart ? (
            <div
              aria-hidden="true"
              className="pointer-events-none relative -mx-5 -mb-5 mt-auto overflow-hidden pt-2"
              style={{ height: Math.min(chartHeight, 56) + 8 }}
            >
              <div className="terminal-dot-grid absolute inset-0 [-webkit-mask-image:linear-gradient(to_bottom,transparent,black_45%)] [mask-image:linear-gradient(to_bottom,transparent,black_45%)]" />
              {canRenderChart ? (
                <motion.div
                  className="relative h-full w-full"
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={sparklineData}
                      margin={{ top: 6, right: 12, bottom: 2, left: 4 }}
                    >
                      <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={color} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="value"
                        stroke="none"
                        fill={`url(#${gradientId})`}
                        isAnimationActive={false}
                        dot={false}
                        activeDot={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="value"
                        className="metric-glow-line"
                        stroke={color}
                        strokeWidth={1.75}
                        fill="none"
                        isAnimationActive={false}
                        activeDot={false}
                        dot={(dotProps: { cx?: number; cy?: number; index?: number }) =>
                          dotProps.index === lastIndex &&
                          dotProps.cx !== undefined &&
                          dotProps.cy !== undefined ? (
                            <circle
                              key="last"
                              cx={dotProps.cx}
                              cy={dotProps.cy}
                              r={2.75}
                              fill={color}
                              stroke="rgb(var(--card))"
                              strokeWidth={1.5}
                            />
                          ) : (
                            <g key={`dot-${dotProps.index ?? 0}`} />
                          )
                        }
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </motion.div>
              ) : null}
            </div>
          ) : null}
        </div>

        {footerLeft || footerRight ? (
          <div className="relative flex items-center justify-between gap-3 border-t border-border/70 bg-card/60 px-5 py-2.5 text-xs text-muted-foreground">
            <div className="min-w-0 truncate">{footerLeft}</div>
            {footerRight ? <div className="shrink-0">{footerRight}</div> : null}
          </div>
        ) : null}
      </div>
    );
  }
);
MetricCard.displayName = "MetricCard";

export interface PeriodOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
}

export interface PeriodSegmentedControlProps<T extends string = string> {
  options: PeriodOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Accessible name of the group ("Period"). */
  ariaLabel?: string;
  className?: string;
}

/** Pill segmented control for picking a period ("24H", "7D", "30D"). */
function PeriodSegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  ariaLabel = "Period",
  className,
}: PeriodSegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5",
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "label-mono h-7 rounded-full px-3 transition-colors",
              active
                ? "bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)] ring-1 ring-border-strong"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export { MetricCard, PeriodSegmentedControl };
