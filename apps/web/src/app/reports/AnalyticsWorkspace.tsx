"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@answel/ui";
import { ReportPeriodControl } from "./reportChrome";
import type { ReportPeriod } from "./reportFormat";
import { AiPanel } from "./panels/AiPanel";
import { ConversationsPanel } from "./panels/ConversationsPanel";
import { CsatPanel } from "./panels/CsatPanel";
import { HelpCenterPanel } from "./panels/HelpCenterPanel";
import { OverviewPanel } from "./panels/OverviewPanel";
import { TeamPanel } from "./panels/TeamPanel";

const TABS = ["overview", "conversations", "ai", "csat", "help-center", "team"] as const;
type AnalyticsTab = (typeof TABS)[number];

function parseTab(value: string | null): AnalyticsTab {
  return TABS.find((tab) => tab === value) ?? "overview";
}

function parsePeriod(value: string | null): ReportPeriod {
  if (value === "7d" || value === "30d" || value === "90d") return value;
  return "30d";
}

export function AnalyticsWorkspace({ headingAlias }: { headingAlias?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const period = parsePeriod(searchParams.get("period"));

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

  const title = useMemo(
    () => (
      <>
        {headingAlias ? <span className="sr-only">{headingAlias}</span> : null}
        Analytics
      </>
    ),
    [headingAlias]
  );

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageHeader
        ambient
        icon={<BarChart3 />}
        eyebrow="ANALYTICS"
        title={title}
        description="Volume, response time, satisfaction, and AI resolution."
        actions={<ReportPeriodControl value={period} onValueChange={setPeriod} />}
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
