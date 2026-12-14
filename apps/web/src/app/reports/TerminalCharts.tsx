"use client";

import { useId, useState, type ReactNode } from "react";

export interface ChartPoint {
  label: string;
  value: number;
}

type ChartTone = "neutral" | "accent" | "positive" | "warning" | "negative";

const TONE_COLOR: Record<ChartTone, string> = {
  neutral: "rgb(var(--foreground))",
  accent: "rgb(var(--status-ai))",
  positive: "rgb(var(--status-open))",
  warning: "rgb(var(--status-snoozed))",
  negative: "rgb(var(--status-error))",
};

/** Channel values for `.metric-glow-line` (`rgb(var(--metric-color) / …)`). */
const METRIC_CHANNEL: Record<"neutral" | "accent", string> = {
  neutral: "var(--muted-foreground)",
  accent: "var(--status-ai)",
};

const BAR_CLASS: Record<ChartTone, string> = {
  neutral: "bg-foreground/80",
  accent: "bg-status-ai",
  positive: "bg-status-open",
  warning: "bg-status-snoozed",
  negative: "bg-status-error",
};

const BAR_GLOW: Record<ChartTone, string> = {
  neutral: "shadow-[0_0_10px_-2px_rgb(237_237_237/0.28)]",
  accent: "shadow-[0_0_10px_-2px_rgb(92_225_230/0.6)]",
  positive: "shadow-[0_0_10px_-2px_rgb(74_222_128/0.6)]",
  warning: "shadow-[0_0_10px_-2px_rgb(251_191_36/0.6)]",
  negative: "shadow-[0_0_10px_-2px_rgb(248_113_113/0.6)]",
};

const TOOLTIP_CLASS =
  "pointer-events-none absolute z-20 rounded-md border border-border bg-popover/95 px-2.5 py-1.5 font-mono text-[11px] leading-none text-foreground shadow-[inset_0_1px_0_var(--card-highlight),0_10px_28px_-14px_rgb(0_0_0/0.7)] backdrop-blur-md";

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = value / magnitude > 5 ? magnitude * 2 : magnitude;
  return Math.ceil(value / step) * step;
}

/** Catmull-Rom segment as a cubic, so the stroke and its fill share one smooth curve. */
function smoothLine(coords: Array<{ x: number; y: number }>): string {
  const first = coords[0];
  if (!first) return "";
  if (coords.length === 1) {
    return `M${first.x.toFixed(1)},${first.y.toFixed(1)}`;
  }
  let path = `M${first.x.toFixed(1)},${first.y.toFixed(1)}`;
  for (let index = 0; index < coords.length - 1; index += 1) {
    const p0 = coords[index - 1] ?? coords[index];
    const p1 = coords[index];
    const p2 = coords[index + 1];
    const p3 = coords[index + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return path;
}

export function TerminalAreaChart({
  points,
  ariaLabel,
  tone = "neutral",
  valueFormatter = (value) => String(Math.round(value)),
}: {
  points: ChartPoint[];
  ariaLabel: string;
  tone?: "neutral" | "accent";
  valueFormatter?: (value: number) => string;
}) {
  const gradientId = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return null;

  const width = 640;
  const height = 220;
  const pad = { top: 16, right: 8, bottom: 28, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...points.map((point) => point.value)));
  const x = (index: number) =>
    pad.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => pad.top + innerH - (value / max) * innerH;
  const coords = points.map((point, index) => ({ x: x(index), y: y(point.value) }));
  const line = smoothLine(coords);
  const baseline = pad.top + innerH;
  const last = coords[coords.length - 1];
  const first = coords[0];
  const area =
    last && first
      ? `${line} L${last.x.toFixed(1)},${baseline.toFixed(1)} L${first.x.toFixed(1)},${baseline.toFixed(1)} Z`
      : "";
  const stroke = TONE_COLOR[tone];
  const muted = "rgb(var(--muted-foreground))";
  const ticks = [0, 0.5, 1];
  const labelIndexes = Array.from(
    new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])
  );
  const active = hover === null ? null : points[hover];
  const hoverX = hover === null ? 0 : x(hover);
  const hoverY = hover === null ? 0 : y(points[hover]?.value ?? 0);

  return (
    <div
      className="relative"
      style={{ ["--metric-color" as string]: METRIC_CHANNEL[tone] }}
    >
      <div
        aria-hidden="true"
        className="terminal-dot-grid pointer-events-none absolute inset-0 rounded-xl opacity-80 [mask-image:linear-gradient(to_bottom,transparent,black_16%,black_78%,transparent)]"
      />
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="relative z-10 h-56 w-full"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const xPx = ((event.clientX - rect.left) / rect.width) * width;
          let nearest = 0;
          let best = Number.POSITIVE_INFINITY;
          points.forEach((_, index) => {
            const distance = Math.abs(x(index) - xPx);
            if (distance < best) {
              best = distance;
              nearest = index;
            }
          });
          setHover(nearest);
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.42" />
            <stop offset="42%" stopColor={stroke} stopOpacity="0.16" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const yPos = y(max * tick);
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={yPos}
                y2={yPos}
                stroke={muted}
                strokeOpacity="0.25"
              />
              <text
                x={pad.left - 8}
                y={yPos + 3}
                textAnchor="end"
                fill={muted}
                fontSize="10"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {valueFormatter(max * tick)}
              </text>
            </g>
          );
        })}
        <path d={area} fill={`url(#${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke={stroke}
          strokeWidth="6"
          strokeOpacity="0.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="metric-glow-line"
        />
        <path
          d={line}
          fill="none"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="metric-glow-line"
        />
        {labelIndexes.map((index) => (
          <text
            key={points[index]?.label ?? index}
            x={x(index)}
            y={height - 8}
            textAnchor="middle"
            fill={muted}
            fontSize="10"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {points[index]?.label}
          </text>
        ))}
        {hover !== null && (
          <g>
            <line
              x1={hoverX}
              x2={hoverX}
              y1={pad.top}
              y2={pad.top + innerH}
              stroke={stroke}
              strokeOpacity="0.35"
              strokeDasharray="2 3"
            />
            <circle cx={hoverX} cy={hoverY} r="8" fill={stroke} fillOpacity="0.22" />
            <circle
              cx={hoverX}
              cy={hoverY}
              r="3.25"
              fill={stroke}
              stroke="rgb(var(--card))"
              strokeWidth="1.5"
              className="metric-glow-line"
            />
          </g>
        )}
      </svg>
      {active && hover !== null ? (
        <div
          className={`${TOOLTIP_CLASS} -translate-x-1/2`}
          style={{
            left: `${(hoverX / width) * 100}%`,
            top: `max(8px, calc(${(hoverY / height) * 100}% - 2.25rem))`,
          }}
        >
          <span className="text-muted-foreground">{active.label}</span>
          <span className="ml-2 tabular-nums">{valueFormatter(active.value)}</span>
        </div>
      ) : null}
    </div>
  );
}

export function TerminalBarList({
  items,
  ariaLabel,
}: {
  ariaLabel: string;
  items: Array<{
    key: string;
    label: ReactNode;
    value: number;
    display: string;
    tone?: ChartTone;
  }>;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className="space-y-3" role="img" aria-label={ariaLabel}>
      {items.map((item) => {
        const width = Math.max(item.value > 0 ? 2 : 0, (item.value / max) * 100);
        const tone = item.tone ?? "neutral";
        return (
          <div
            key={item.key}
            className="relative grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3"
            onMouseEnter={() => setHover(item.key)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="truncate text-sm">{item.label}</div>
            <div className="h-2 rounded-full border border-border/50 bg-surface-2/90 shadow-[inset_0_1px_2px_rgb(0_0_0/0.45)]">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${BAR_CLASS[tone]} ${BAR_GLOW[tone]}`}
                style={{ width: `${width}%` }}
              />
            </div>
            <span className="w-28 text-right font-mono text-xs tabular-nums text-muted-foreground">
              {item.display}
            </span>
            {hover === item.key ? (
              <span className={`${TOOLTIP_CLASS} -top-7 right-0`}>
                <span className="tabular-nums">{item.display}</span>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
