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
import { useAiReportConvex } from "../hooks/useReportsConvex";
import {
  downloadCsv,
  formatDuration,
  periodRange,
  type ReportGranularity,
  type ReportPeriod,
} from "../reportFormat";
import { TerminalAreaChart } from "../TerminalCharts";
import {
  ExportCsvButton,
  GranularitySelect,
  ReportPageHeader,
  WorkspaceRequired,
} from "../reportChrome";
import { computeTrendDelta } from "./OverviewPanel";

export function AiPanel({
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
  const { aiMetrics, comparison, knowledgeGaps } = useAiReportConvex(
    activeWorkspace?._id,
    range.startDate,
    range.endDate,
    granularity
  );

  const exportCsv = () => {
    if (!aiMetrics) return;
    downloadCsv(
      `ai-agent-report-${period}.csv`,
      ["Period", "AI Replies", "Human Handoffs", "Resolution Rate", "Satisfaction Rate"],
      aiMetrics.trendByPeriod.map((item) => {
        const replies = item.aiReplies ?? Math.round(item.totalResponses * item.resolutionRate);
        const handoffs = item.handedOff ?? Math.max(0, item.totalResponses - replies);
        return [
          item.period,
          replies,
          handoffs,
          `${(item.resolutionRate * 100).toFixed(1)}%`,
          `${(item.satisfactionRate * 100).toFixed(1)}%`,
        ];
      })
    );
  };

  if (!activeWorkspace) return <WorkspaceRequired />;

  const trend = (aiMetrics?.trendByPeriod ?? []).map((item) => ({
    label: item.period,
    value: item.resolutionRate * 100,
  }));
  const resolutionDelta = computeTrendDelta(trend.map((point) => point.value));
  const isLoading =
    aiMetrics === undefined || comparison === undefined || knowledgeGaps === undefined;

  const toolbar =
    variant === "page" && onPeriodChange ? (
      <ReportPageHeader
        title="AI Agent"
        description="AI performance, resolution rates, and knowledge gaps"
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
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
        <SkeletonCard lines={5} />
        <SkeletonRows rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <MetricCard
          label="AI Replies"
          value={aiMetrics?.aiReplies ?? aiMetrics?.resolvedByAI ?? 0}
          hint="Answered by AI · counted in quota"
          glowTone="ai"
        />
        <MetricCard
          label="Human Handoffs"
          value={aiMetrics?.handedOff ?? 0}
          hint="Escalated to team · not in quota"
          glowTone="amber"
        />
        <MetricCard
          label="Resolution Rate"
          value={aiMetrics ? `${(aiMetrics.resolutionRate * 100).toFixed(1)}%` : "-"}
          delta={resolutionDelta}
          deltaLabel={resolutionDelta === undefined ? undefined : "vs earlier"}
          hint={`Of ${aiMetrics?.totalAttempts ?? aiMetrics?.totalResponses ?? 0} AI interactions`}
          sparklineData={trend.length > 1 ? trend : undefined}
          sparklineTone="accent"
          glowTone="ai"
        />
        <MetricCard
          label="Avg Response Time"
          value={
            aiMetrics && (aiMetrics.aiReplies ?? aiMetrics.resolvedByAI) > 0
              ? formatDuration(aiMetrics.avgResponseTimeMs)
              : "-"
          }
          hint="AI reply generation time"
          glowTone="amber"
        />
        <MetricCard
          label="Satisfaction Rate"
          value={aiMetrics ? `${(aiMetrics.satisfactionRate * 100).toFixed(1)}%` : "-"}
          hint="Marked as helpful"
          glowTone="open"
        />
      </div>

      {comparison ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>AI agent</CardTitle>
              <CardDescription>Conversations answered by the agent</CardDescription>
            </CardHeader>
            <dl className="space-y-3 px-6 pb-6 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Conversations</dt>
                <dd className="font-mono tabular-nums">{comparison.ai.conversationCount}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Avg response time</dt>
                <dd className="font-mono tabular-nums">
                  {(comparison.ai.respondedConversationCount ?? comparison.ai.conversationCount) > 0
                    ? formatDuration(comparison.ai.avgResponseTimeMs)
                    : "-"}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Avg CSAT</dt>
                <dd className="font-mono tabular-nums">
                  {comparison.ai.csatResponseCount > 0
                    ? `${comparison.ai.avgCsatRating.toFixed(1)}/5`
                    : "-"}
                </dd>
              </div>
            </dl>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Human agents</CardTitle>
              <CardDescription>Conversations handled by the team</CardDescription>
            </CardHeader>
            <dl className="space-y-3 px-6 pb-6 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Conversations</dt>
                <dd className="font-mono tabular-nums">{comparison.human.conversationCount}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Avg response time</dt>
                <dd className="font-mono tabular-nums">
                  {(comparison.human.respondedConversationCount ??
                    (comparison.human.avgResponseTimeMs > 0 ? 1 : 0)) > 0
                    ? formatDuration(comparison.human.avgResponseTimeMs)
                    : "-"}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Avg CSAT</dt>
                <dd className="font-mono tabular-nums">
                  {comparison.human.csatResponseCount > 0
                    ? `${comparison.human.avgCsatRating.toFixed(1)}/5`
                    : "-"}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Resolution trend</CardTitle>
          <CardDescription>AI resolution rate over time</CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          {trend.length > 0 ? (
            <TerminalAreaChart
              points={trend}
              ariaLabel="AI resolution rate over time"
              tone="accent"
              valueFormatter={(value) => `${Math.round(value)}%`}
            />
          ) : (
            <EmptyState
              title="No AI data available for the selected period"
              description="Resolution shows up after the agent replies."
            />
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Usage</CardTitle>
            <CardDescription>AI resource consumption</CardDescription>
          </CardHeader>
          <dl className="space-y-3 px-6 pb-6 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Total tokens used</dt>
              <dd className="font-mono tabular-nums">
                {(aiMetrics?.totalTokensUsed ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Avg confidence</dt>
              <dd className="font-mono tabular-nums">
                {aiMetrics ? `${((aiMetrics.avgConfidence ?? 0) * 100).toFixed(0)}%` : "-"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Handoff rate</dt>
              <dd className="font-mono tabular-nums">
                {aiMetrics ? `${(aiMetrics.handoffRate * 100).toFixed(1)}%` : "-"}
              </dd>
            </div>
          </dl>
        </Card>

        <DataTableShell
          toolbar={<span className="label-mono text-muted-foreground">Knowledge gaps</span>}
          footer={
            <span className="font-mono tabular-nums">{knowledgeGaps?.length ?? 0} questions</span>
          }
        >
          {knowledgeGaps && knowledgeGaps.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Question</th>
                  <th className="text-right">Count</th>
                  <th className="text-right">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {knowledgeGaps.map((gap, index) => (
                  <tr key={`${gap.query}-${index}`} className="terminal-card-interactive">
                    <td className="max-w-xs truncate">{gap.query}</td>
                    <td className="text-right font-mono tabular-nums">{gap.count}</td>
                    <td className="text-right font-mono tabular-nums">
                      {(gap.confidence * 100).toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              No knowledge gaps identified
            </p>
          )}
        </DataTableShell>
      </div>
    </div>
  );
}
