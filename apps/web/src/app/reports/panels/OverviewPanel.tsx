"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Bot, BookOpen, MessageSquare, Star, Users } from "lucide-react";
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  MetricCard,
  SkeletonCard,
} from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useConversationsReportConvex, useReportsPageConvex } from "../hooks/useReportsConvex";
import { formatDuration, periodRange, type ReportPeriod } from "../reportFormat";
import { TerminalAreaChart } from "../TerminalCharts";
import { WorkspaceRequired } from "../reportChrome";

const LINKS = [
  {
    href: "/reports/conversations",
    title: "Conversations",
    description: "Volume, response times, and resolution metrics",
    icon: MessageSquare,
  },
  {
    href: "/reports/team",
    title: "Team",
    description: "Agent workload and performance metrics",
    icon: Users,
  },
  {
    href: "/reports/csat",
    title: "CSAT",
    description: "Customer satisfaction scores and trends",
    icon: Star,
    testId: "reports-csat-link-card",
  },
  {
    href: "/reports/ai",
    title: "AI",
    description: "AI performance and knowledge gaps",
    icon: Bot,
  },
  {
    href: "/reports/help-center",
    title: "Help Center",
    description: "Article views, helpful votes and failed searches",
    icon: BookOpen,
    testId: "reports-help-center-link-card",
  },
] as const;

/**
 * Percent change from the first half of a series to the second.
 * Undefined when there are fewer than four points or the first half averages to zero.
 */
export function computeTrendDelta(values: number[]): number | undefined {
  if (values.length < 4) return undefined;
  const midpoint = Math.floor(values.length / 2);
  const average = (slice: number[]) => slice.reduce((sum, value) => sum + value, 0) / slice.length;
  const first = average(values.slice(0, midpoint));
  const second = average(values.slice(midpoint));
  if (first === 0) return undefined;
  return ((second - first) / first) * 100;
}

function trendLabel(delta: number | undefined): string | undefined {
  return delta === undefined ? undefined : "vs earlier";
}

function MetricSkeletonGrid({ count }: { count: number }): React.JSX.Element {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}

export function OverviewPanel({ period }: { period: ReportPeriod }) {
  const { activeWorkspace } = useAuth();
  const range = useMemo(() => periodRange(period), [period]);
  const { aiMetrics, csatMetrics, summary } = useReportsPageConvex(
    activeWorkspace?._id,
    range.startDate,
    range.endDate
  );
  const { conversationMetrics } = useConversationsReportConvex(
    activeWorkspace?._id,
    range.startDate,
    range.endDate,
    "day"
  );

  if (!activeWorkspace) return <WorkspaceRequired />;

  const volume = (conversationMetrics?.volumeByPeriod ?? []).map((item) => ({
    label: item.period,
    value: item.count,
  }));
  const csatTrend = (csatMetrics?.trendByPeriod ?? []).map((item) => ({
    label: item.period,
    value: item.averageRating,
  }));
  const volumeDelta = computeTrendDelta(volume.map((point) => point.value));
  const csatDelta = computeTrendDelta(csatTrend.map((point) => point.value));
  const isLoading =
    summary === undefined ||
    csatMetrics === undefined ||
    aiMetrics === undefined ||
    conversationMetrics === undefined;

  return (
    <div className="space-y-6">
      {isLoading ? (
        <>
          <MetricSkeletonGrid count={4} />
          <SkeletonCard lines={6} />
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <SkeletonCard key={index} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Total Conversations"
              value={summary?.totalConversations ?? 0}
              delta={volumeDelta}
              deltaLabel={trendLabel(volumeDelta)}
              hint={`${summary?.openConversations ?? 0} open, ${summary?.closedConversations ?? 0} closed`}
              sparklineData={volume.length > 1 ? volume : undefined}
              glowTone="open"
              icon={<MessageSquare />}
            />
            <MetricCard
              label="Avg Response Time"
              value={summary ? formatDuration(summary.avgResponseTimeMs) : "-"}
              hint="Time to first response"
              glowTone="amber"
            />
            <MetricCard
              label="Avg Resolution Time"
              value={summary ? formatDuration(summary.avgResolutionTimeMs) : "-"}
              hint="Time to close"
              glowTone="amber"
            />
            <MetricCard
              label="CSAT Score"
              value={csatMetrics ? `${csatMetrics.averageRating.toFixed(1)}/5` : "-"}
              delta={csatDelta}
              deltaLabel={trendLabel(csatDelta)}
              hint={`${csatMetrics?.totalResponses ?? 0} responses`}
              sparklineData={csatTrend.length > 1 ? csatTrend : undefined}
              sparklineTone="accent"
              glowTone="ai"
              icon={<Star />}
              data-testid="reports-csat-score-card"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Conversation volume</CardTitle>
              <CardDescription>New conversations over the selected period</CardDescription>
            </CardHeader>
            <div className="px-6 pb-6">
              {volume.length > 0 ? (
                <TerminalAreaChart points={volume} ariaLabel="Conversation volume" tone="accent" />
              ) : (
                <EmptyState
                  title="No conversations in this period"
                  description="Volume appears here once visitors start new conversations."
                />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-4 w-4" />
                  AI resolution
                </CardTitle>
                <CardDescription>Automated support for the selected period</CardDescription>
              </div>
              <Badge variant="ai">
                {aiMetrics
                  ? `${(aiMetrics.resolutionRate * 100).toFixed(1)}% resolved`
                  : "No AI replies"}
              </Badge>
            </CardHeader>
            <div className="grid gap-4 px-6 pb-6 sm:grid-cols-3">
              <MetricCard
                label="AI replies"
                value={aiMetrics?.aiReplies ?? aiMetrics?.resolvedByAI ?? 0}
                hint="Counted in quota"
                glowTone="ai"
              />
              <MetricCard
                label="Human handoffs"
                value={aiMetrics?.handedOff ?? 0}
                hint={
                  aiMetrics
                    ? `${(aiMetrics.handoffRate * 100).toFixed(1)}% handoff rate`
                    : undefined
                }
                glowTone="amber"
              />
              <MetricCard
                label="Satisfaction"
                value={aiMetrics ? `${(aiMetrics.satisfactionRate * 100).toFixed(1)}%` : "-"}
                sparklineTone="accent"
                glowTone="open"
                sparklineData={
                  aiMetrics && aiMetrics.trendByPeriod.length > 1
                    ? aiMetrics.trendByPeriod.map((item) => ({
                        label: item.period,
                        value: item.satisfactionRate * 100,
                      }))
                    : undefined
                }
              />
            </div>
          </Card>
        </>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {LINKS.map((link) => {
          const Icon = link.icon;
          return (
            <Link key={link.href} href={link.href}>
              <Card
                className="terminal-card-interactive h-full"
                data-testid={"testId" in link ? link.testId : undefined}
              >
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    {link.title}
                  </CardTitle>
                  <CardDescription>{link.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
