export type ReportPeriod = "7d" | "30d" | "90d";
export type ReportGranularity = "day" | "week" | "month";

export const REPORT_PERIODS: Array<{
  value: ReportPeriod;
  label: string;
  accessibleName: string;
}> = [
  { value: "7d", label: "7d", accessibleName: "7 Days" },
  { value: "30d", label: "30d", accessibleName: "30 Days" },
  { value: "90d", label: "90d", accessibleName: "90 Days" },
];

export function periodRange(period: ReportPeriod, now = Date.now()) {
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  return {
    startDate: now - days * 24 * 60 * 60 * 1000,
    endDate: now,
    days,
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3600000) return `${Math.round(ms / 60000)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const csv = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function toSparkline(points: Array<{ label: string; value: number }>) {
  return points.map((point) => ({ label: point.label, value: point.value }));
}
