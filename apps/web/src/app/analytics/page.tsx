"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Download } from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@answel/ui";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { AiPanel } from "../reports/panels/AiPanel";
import { ConversationsPanel } from "../reports/panels/ConversationsPanel";
import { CsatPanel } from "../reports/panels/CsatPanel";
import { HelpCenterPanel } from "../reports/panels/HelpCenterPanel";
import { OverviewPanel } from "../reports/panels/OverviewPanel";
import { TeamPanel } from "../reports/panels/TeamPanel";
import { useConversationsReportConvex, useReportsPageConvex } from "../reports/hooks/useReportsConvex";
import { ReportPeriodControl } from "../reports/reportChrome";
import { downloadCsv, formatDuration, periodRange, type ReportPeriod } from "../reports/reportFormat";

const TABS = ["overview", "conversations", "ai", "csat", "help-center", "team"] as const;
type AnalyticsTab = (typeof TABS)[number];

function parseTab(value: string | null): AnalyticsTab {
  return TABS.find((tab) => tab === value) ?? "overview";
}

function parsePeriod(value: string | null): ReportPeriod {
  if (value === "7d" || value === "30d" || value === "90d") return value;
  return "30d";
}

function formatRangeLabel(startDate: number, endDate: number): string {
  const format = new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${format.format(startDate)} – ${format.format(endDate)}`;
}

function formatLocalDate(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function percentLabel(rate: number | undefined): string {
  return rate === undefined ? "-" : `${(rate * 100).toFixed(1)}%`;
}

type AnalyticsSnapshot = {
  period: ReportPeriod;
  startDate: number;
  endDate: number;
  conversations: number | null;
  avgFirstResponse: string;
  aiResponses: number | null;
  aiResolutionRate: string;
  aiHandoffRate: string;
  csat: string;
  dailyVolume: Array<{ period: string; count: number }>;
};

function buildMarkdown(snapshot: AnalyticsSnapshot): string {
  return [
    `# Analytics · ${snapshot.period}`,
    "",
    formatRangeLabel(snapshot.startDate, snapshot.endDate),
    "",
    `- **Conversations:** ${snapshot.conversations ?? "-"}`,
    `- **Avg first response:** ${snapshot.avgFirstResponse}`,
    `- **AI responses:** ${snapshot.aiResponses ?? "-"}`,
    `- **AI resolution rate:** ${snapshot.aiResolutionRate}`,
    `- **AI handoff rate:** ${snapshot.aiHandoffRate}`,
    `- **CSAT:** ${snapshot.csat}`,
  ].join("\n");
}

function AnalyticsWorkspace(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const period = parsePeriod(searchParams.get("period"));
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
  const exportLoading =
    !activeWorkspace ||
    summary === undefined ||
    csatMetrics === undefined ||
    aiMetrics === undefined ||
    conversationMetrics === undefined;

  const replaceQuery = (params: URLSearchParams) => {
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    replaceQuery(params);
  };

  const setPeriod = (next: ReportPeriod) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("period", next);
    replaceQuery(params);
  };

  const snapshot = (): AnalyticsSnapshot => ({
    period,
    startDate: range.startDate,
    endDate: range.endDate,
    conversations: summary?.totalConversations ?? null,
    avgFirstResponse: summary ? formatDuration(summary.avgResponseTimeMs) : "-",
    aiResponses: aiMetrics?.totalResponses ?? null,
    aiResolutionRate: percentLabel(aiMetrics?.resolutionRate),
    aiHandoffRate: percentLabel(aiMetrics?.handoffRate),
    csat: csatMetrics ? `${csatMetrics.averageRating.toFixed(1)}/5` : "-",
    dailyVolume: conversationMetrics?.volumeByPeriod ?? [],
  });

  const copyMarkdown = () => {
    if (exportLoading) return;
    void navigator.clipboard.writeText(buildMarkdown(snapshot())).then(() => {
      toast.success("Analytics summary copied");
    });
  };

  const downloadAnalyticsCsv = () => {
    if (exportLoading) return;
    const current = snapshot();
    downloadCsv(
      `answel-analytics-${period}.csv`,
      ["Section", "Label", "Value"],
      [
        ["summary", "Period", current.period],
        ["summary", "Start", formatLocalDate(current.startDate)],
        ["summary", "End", formatLocalDate(current.endDate)],
        ["summary", "Conversations", current.conversations ?? ""],
        ["summary", "Avg first response", current.avgFirstResponse],
        ["summary", "AI responses", current.aiResponses ?? ""],
        ["summary", "AI resolution rate", current.aiResolutionRate],
        ["summary", "AI handoff rate", current.aiHandoffRate],
        ["summary", "CSAT", current.csat],
        ...current.dailyVolume.map((item) => ["daily", item.period, item.count]),
      ]
    );
    toast.success("CSV downloaded");
  };

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageHeader
        ambient
        icon={<BarChart3 />}
        eyebrow="ANALYTICS"
        title="Analytics"
        description="Volume, response time, satisfaction, and AI resolution."
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exportLoading}
                  aria-label="Export analytics"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem disabled={exportLoading} onSelect={copyMarkdown}>
                  Copy Markdown summary
                </DropdownMenuItem>
                <DropdownMenuItem disabled={exportLoading} onSelect={downloadAnalyticsCsv}>
                  Download CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ReportPeriodControl value={period} onValueChange={setPeriod} />
          </>
        }
        tabs={
          <TabsList variant="underline" className="overflow-x-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="conversations">Conversations</TabsTrigger>
            <TabsTrigger value="ai">AI</TabsTrigger>
            <TabsTrigger value="csat">CSAT</TabsTrigger>
            <TabsTrigger value="help-center">Help Center</TabsTrigger>
            <TabsTrigger value="team">Team</TabsTrigger>
          </TabsList>
        }
      />
      <TabsContent value="overview">
        <OverviewPanel period={period} />
      </TabsContent>
      <TabsContent value="conversations">
        <ConversationsPanel period={period} />
      </TabsContent>
      <TabsContent value="ai">
        <AiPanel period={period} />
      </TabsContent>
      <TabsContent value="csat">
        <CsatPanel period={period} />
      </TabsContent>
      <TabsContent value="help-center">
        <HelpCenterPanel period={period} />
      </TabsContent>
      <TabsContent value="team">
        <TeamPanel period={period} />
      </TabsContent>
    </Tabs>
  );
}

export default function AnalyticsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto" data-testid="analytics-responsive-shell">
        <AnalyticsWorkspace />
      </AppPageShell>
    </AppLayout>
  );
}
