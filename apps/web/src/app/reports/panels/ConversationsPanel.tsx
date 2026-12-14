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
import { useConversationsReportConvex } from "../hooks/useReportsConvex";
import {
  downloadCsv,
  formatDuration,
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

export function ConversationsPanel({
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
  const { conversationMetrics, resolutionTimeMetrics, responseTimeMetrics } =
    useConversationsReportConvex(activeWorkspace?._id, range.startDate, range.endDate, granularity);

  const exportCsv = () => {
    if (!conversationMetrics) return;
    downloadCsv(
      `conversations-report-${period}.csv`,
      ["Period", "Conversations"],
      conversationMetrics.volumeByPeriod.map((item) => [item.period, item.count])
    );
  };

  if (!activeWorkspace) return <WorkspaceRequired />;

  const volume = (conversationMetrics?.volumeByPeriod ?? []).map((item) => ({
    label: item.period,
    value: item.count,
  }));
  const volumeDelta = computeTrendDelta(volume.map((point) => point.value));
  const isLoading =
    conversationMetrics === undefined ||
    responseTimeMetrics === undefined ||
    resolutionTimeMetrics === undefined;
  const statusItems = [
    {
      key: "open",
      label: "Open",
      value: conversationMetrics?.byStatus.open ?? 0,
      tone: "positive" as const,
    },
    {
      key: "closed",
      label: "Closed",
      value: conversationMetrics?.byStatus.closed ?? 0,
      tone: "neutral" as const,
    },
    {
      key: "snoozed",
      label: "Snoozed",
      value: conversationMetrics?.byStatus.snoozed ?? 0,
      tone: "warning" as const,
    },
  ];
  const channelItems = [
    {
      key: "chat",
      label: "Chat",
      value: conversationMetrics?.byChannel.chat ?? 0,
      tone: "neutral" as const,
    },
    {
      key: "email",
      label: "Email",
      value: conversationMetrics?.byChannel.email ?? 0,
      tone: "accent" as const,
    },
  ];

  const toolbar =
    variant === "page" && onPeriodChange ? (
      <ReportPageHeader
        title="Conversations"
        description="Volume, response times, and resolution metrics"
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
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
        <SkeletonRows rows={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Conversations"
          value={conversationMetrics?.total ?? 0}
          delta={volumeDelta}
          deltaLabel={volumeDelta === undefined ? undefined : "vs earlier"}
          sparklineData={volume.length > 1 ? volume : undefined}
          glowTone="open"
        />
        <MetricCard
          label="Avg Response Time"
          value={responseTimeMetrics ? formatDuration(responseTimeMetrics.averageMs) : "-"}
          hint={`Median ${responseTimeMetrics ? formatDuration(responseTimeMetrics.medianMs) : "-"}`}
          glowTone="amber"
        />
        <MetricCard
          label="Avg Resolution Time"
          value={resolutionTimeMetrics ? formatDuration(resolutionTimeMetrics.averageMs) : "-"}
          hint={`Median ${resolutionTimeMetrics ? formatDuration(resolutionTimeMetrics.medianMs) : "-"}`}
          glowTone="amber"
        />
        <MetricCard
          label="Response Time P95"
          value={responseTimeMetrics ? formatDuration(responseTimeMetrics.p95Ms) : "-"}
          hint={`P90 ${responseTimeMetrics ? formatDuration(responseTimeMetrics.p90Ms) : "-"}`}
          glowTone="ai"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>By status</CardTitle>
            <CardDescription>Conversation status distribution</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6">
            <TerminalBarList
              ariaLabel="Conversations by status"
              items={statusItems.map((item) => ({
                ...item,
                display: String(item.value),
              }))}
            />
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>By channel</CardTitle>
            <CardDescription>Conversation channel distribution</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6">
            <TerminalBarList
              ariaLabel="Conversations by channel"
              items={channelItems.map((item) => ({
                ...item,
                display: String(item.value),
              }))}
            />
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Conversation volume</CardTitle>
          <CardDescription>Number of conversations over time</CardDescription>
        </CardHeader>
        <div className="space-y-4 px-6 pb-6">
          {volume.length > 0 ? (
            <>
              <TerminalAreaChart
                points={volume}
                ariaLabel="Conversation volume over time"
                tone="accent"
              />
              <DataTableShell
                footer={<span className="font-mono tabular-nums">{volume.length} periods</span>}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th className="text-right">Conversations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {volume.map((item) => (
                      <tr key={item.label} className="terminal-card-interactive">
                        <td className="font-mono text-xs">{item.label}</td>
                        <td className="text-right font-mono tabular-nums">{item.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            </>
          ) : (
            <EmptyState
              title="No data available for the selected period"
              description="Try a longer period or a coarser granularity."
            />
          )}
        </div>
      </Card>
    </div>
  );
}
