"use client";

import { useMemo } from "react";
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
import { useTeamReportConvex } from "../hooks/useReportsConvex";
import { downloadCsv, formatDuration, periodRange, type ReportPeriod } from "../reportFormat";
import { TerminalBarList } from "../TerminalCharts";
import { ExportCsvButton, ReportPageHeader, WorkspaceRequired } from "../reportChrome";

export function TeamPanel({
  period,
  onPeriodChange,
  variant = "embedded",
}: {
  period: ReportPeriod;
  onPeriodChange?: (period: ReportPeriod) => void;
  variant?: "embedded" | "page";
}) {
  const { activeWorkspace } = useAuth();
  const range = useMemo(() => periodRange(period), [period]);
  const { agentMetrics, csatByAgent, workloadDistribution } = useTeamReportConvex(
    activeWorkspace?._id,
    range.startDate,
    range.endDate
  );

  const exportCsv = () => {
    if (!agentMetrics) return;
    downloadCsv(
      `team-report-${period}.csv`,
      ["Agent", "Conversations", "Resolved", "Avg Response Time", "Avg Resolution Time"],
      agentMetrics.map((agent) => [
        agent.agentName,
        agent.conversationsHandled,
        agent.resolved,
        formatDuration(agent.avgResponseTimeMs),
        formatDuration(agent.avgResolutionTimeMs),
      ])
    );
  };

  if (!activeWorkspace) return <WorkspaceRequired />;

  const agents = agentMetrics ?? [];
  const totalConversations = agents.reduce((sum, agent) => sum + agent.conversationsHandled, 0);
  const totalResolved = agents.reduce((sum, agent) => sum + agent.resolved, 0);

  const workloadItems = [
    ...(workloadDistribution?.distribution ?? []).map((agent) => ({
      key: String(agent.agentId),
      label: agent.agentName,
      value: agent.openConversations,
      display: String(agent.openConversations),
      tone: "accent" as const,
    })),
    ...(workloadDistribution && workloadDistribution.unassigned > 0
      ? [
          {
            key: "unassigned",
            label: <span className="text-muted-foreground">Unassigned</span>,
            value: workloadDistribution.unassigned,
            display: String(workloadDistribution.unassigned),
            tone: "warning" as const,
          },
        ]
      : []),
  ];

  const isLoading =
    agentMetrics === undefined || csatByAgent === undefined || workloadDistribution === undefined;
  const toolbar =
    variant === "page" && onPeriodChange ? (
      <ReportPageHeader
        title="Team"
        description="Teammate workload, response times, and resolution performance"
        period={period}
        onPeriodChange={onPeriodChange}
        actions={<ExportCsvButton onClick={exportCsv} />}
      />
    ) : (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ExportCsvButton onClick={exportCsv} />
      </div>
    );

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {toolbar}
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
        <SkeletonCard lines={5} />
        <SkeletonRows rows={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          label="Active Agents"
          value={agents.length}
          hint="With assigned conversations"
          glowTone="open"
        />
        <MetricCard
          label="Total Handled"
          value={totalConversations}
          hint={`${totalResolved} resolved`}
          glowTone="ai"
        />
        <MetricCard
          label="Current Workload"
          value={workloadDistribution?.total ?? 0}
          hint={`${workloadDistribution?.unassigned ?? 0} unassigned`}
          glowTone="amber"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Current workload</CardTitle>
          <CardDescription>Open conversations per teammate</CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          {workloadItems.length > 0 ? (
            <TerminalBarList ariaLabel="Current team workload" items={workloadItems} />
          ) : (
            <EmptyState
              title="No open conversations"
              description="Open conversations assigned to teammates will appear here."
            />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agent performance</CardTitle>
          <CardDescription>Metrics per teammate for the selected period</CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          {agents.length > 0 ? (
            <DataTableShell>
              <table>
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th className="text-right">Conversations</th>
                    <th className="text-right">Resolved</th>
                    <th className="text-right">Avg response</th>
                    <th className="text-right">Avg resolution</th>
                    <th className="text-right">CSAT</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((agent) => {
                    const agentCsat = csatByAgent?.find((entry) => entry.agentId === agent.agentId);
                    return (
                      <tr key={agent.agentId} className="terminal-card-interactive">
                        <td>{agent.agentName}</td>
                        <td className="text-right font-mono tabular-nums">
                          {agent.conversationsHandled}
                        </td>
                        <td className="text-right font-mono tabular-nums">{agent.resolved}</td>
                        <td className="text-right font-mono tabular-nums text-muted-foreground">
                          {formatDuration(agent.avgResponseTimeMs)}
                        </td>
                        <td className="text-right font-mono tabular-nums text-muted-foreground">
                          {formatDuration(agent.avgResolutionTimeMs)}
                        </td>
                        <td className="text-right font-mono tabular-nums">
                          {agentCsat ? `${agentCsat.averageRating.toFixed(1)}/5` : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataTableShell>
          ) : (
            <EmptyState
              title="No agent data available for the selected period"
              description="Try expanding the date range."
            />
          )}
        </div>
      </Card>
    </div>
  );
}
