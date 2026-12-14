"use client";

import { useMemo, useState } from "react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTableShell,
  EmptyState,
  MetricCard,
  SkeletonCard,
  SkeletonRows,
} from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useCsatReportConvex } from "../hooks/useReportsConvex";
import {
  downloadCsv,
  periodRange,
  type ReportGranularity,
  type ReportPeriod,
} from "../reportFormat";
import { TerminalAreaChart, TerminalBarList } from "../TerminalCharts";
import {
  ExportCsvButton,
  GranularitySelect,
  ReportPageHeader,
  WorkspaceRequired,
} from "../reportChrome";
import { computeTrendDelta } from "./OverviewPanel";

const RATING_LABELS: Record<number, string> = {
  1: "Very dissatisfied",
  2: "Dissatisfied",
  3: "Neutral",
  4: "Satisfied",
  5: "Very satisfied",
};

export function CsatPanel({
  period,
  onPeriodChange,
  variant = "embedded",
}: {
  period: ReportPeriod;
  onPeriodChange?: (period: ReportPeriod) => void;
  variant?: "embedded" | "page";
}) {
  const { activeWorkspace } = useAuth();
  const [granularity, setGranularity] = useState<ReportGranularity>("day");
  const range = useMemo(() => periodRange(period), [period]);
  const { csatByAgent, csatMetrics } = useCsatReportConvex(
    activeWorkspace?._id,
    range.startDate,
    range.endDate,
    granularity
  );

  const exportCsv = () => {
    if (!csatMetrics) return;
    downloadCsv(
      `csat-report-${period}.csv`,
      ["Period", "Average Rating", "Responses"],
      csatMetrics.trendByPeriod.map((item) => [
        item.period,
        item.averageRating.toFixed(2),
        item.count,
      ])
    );
  };

  if (!activeWorkspace) return <WorkspaceRequired />;

  const trend = csatMetrics?.trendByPeriod ?? [];
  const ratingDelta = computeTrendDelta(trend.map((item) => item.averageRating));
  const total = csatMetrics?.totalResponses ?? 0;
  const detractors = csatMetrics
    ? (csatMetrics.ratingDistribution[1] ?? 0) + (csatMetrics.ratingDistribution[2] ?? 0)
    : 0;
  const trendPoints = trend.map((item) => ({
    label: item.period,
    value: Number(item.averageRating.toFixed(2)),
  }));
  const ratingItems =
    csatMetrics && total > 0
      ? [5, 4, 3, 2, 1].map((rating) => {
          const count = csatMetrics.ratingDistribution[rating] ?? 0;
          return {
            key: String(rating),
            label: (
              <span>
                <span className="font-mono tabular-nums">{rating}</span>{" "}
                <span className="text-muted-foreground">{RATING_LABELS[rating]}</span>
              </span>
            ),
            value: count,
            display: `${count} (${((count / total) * 100).toFixed(0)}%)`,
            tone:
              rating >= 4
                ? ("positive" as const)
                : rating === 3
                  ? ("neutral" as const)
                  : ("negative" as const),
          };
        })
      : [];

  const isLoading = csatMetrics === undefined || csatByAgent === undefined;
  const toolbar =
    variant === "page" && onPeriodChange ? (
      <ReportPageHeader
        title="CSAT"
        description="Customer satisfaction scores and response distribution"
        testId="csat-report-heading"
        period={period}
        onPeriodChange={onPeriodChange}
        actions={
          <>
            <GranularitySelect value={granularity} onValueChange={setGranularity} />
            <ExportCsvButton onClick={exportCsv} />
          </>
        }
      />
    ) : (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <GranularitySelect value={granularity} onValueChange={setGranularity} />
        <ExportCsvButton onClick={exportCsv} />
      </div>
    );

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {toolbar}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
        </div>
        <SkeletonRows rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          data-testid="csat-report-average-card"
          label="Average CSAT"
          value={
            <span data-testid="csat-report-average-value">
              {csatMetrics ? `${csatMetrics.averageRating.toFixed(1)}/5` : "-"}
            </span>
          }
          delta={ratingDelta}
          deltaLabel={ratingDelta === undefined ? undefined : "vs earlier"}
          sparklineData={trendPoints.length > 1 ? trendPoints : undefined}
          sparklineTone="accent"
          glowTone="ai"
        />
        <MetricCard
          data-testid="csat-report-total-card"
          label="Total Responses"
          value={<span data-testid="csat-report-total-value">{total}</span>}
          hint="Survey responses collected"
          glowTone="open"
        />
        <MetricCard
          label="Satisfaction Rate"
          value={csatMetrics ? `${(csatMetrics.satisfactionRate * 100).toFixed(0)}%` : "-"}
          hint="Rated 4 or 5"
          glowTone="open"
        />
        <MetricCard label="Detractors" value={detractors} hint="Rated 1 or 2" glowTone="amber" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Rating distribution</CardTitle>
            <CardDescription>CSAT responses by rating</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6">
            {ratingItems.length > 0 ? (
              <TerminalBarList ariaLabel="CSAT rating distribution" items={ratingItems} />
            ) : (
              <EmptyState
                title="No CSAT data available for the selected period"
                description="Ratings appear here once customers respond to CSAT surveys."
              />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>CSAT trend</CardTitle>
            <CardDescription>Average rating over time</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6">
            {trendPoints.length > 0 ? (
              <TerminalAreaChart
                points={trendPoints}
                ariaLabel="CSAT trend"
                tone="accent"
                valueFormatter={(value) => `${value.toFixed(1)}/5`}
              />
            ) : (
              <EmptyState
                title="No trend data available"
                description="Try expanding the date range."
              />
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>CSAT by agent</CardTitle>
          <CardDescription>Customer satisfaction per teammate</CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          {csatByAgent && csatByAgent.length > 0 ? (
            <DataTableShell>
              <table>
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th className="text-right">Average rating</th>
                    <th className="text-right">Responses</th>
                  </tr>
                </thead>
                <tbody>
                  {csatByAgent.map((agent) => (
                    <tr key={agent.agentId} className="terminal-card-interactive">
                      <td>{agent.agentName}</td>
                      <td className="text-right font-mono tabular-nums">
                        {agent.averageRating.toFixed(1)}/5
                      </td>
                      <td className="text-right font-mono tabular-nums text-muted-foreground">
                        {agent.totalResponses}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          ) : (
            <EmptyState
              title="No agent CSAT data available"
              description="Ratings linked to resolved conversations will show per teammate."
            />
          )}
        </div>
      </Card>
    </div>
  );
}
