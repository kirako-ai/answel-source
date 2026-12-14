"use client";

import { Suspense, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Bot, FlaskConical } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  buttonVariants,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { AIAgentSection } from "@/app/settings/AIAgentSection";
import { VisitorAgentSection } from "@/app/settings/VisitorAgentSection";
import { AutomationSettingsSection } from "@/app/settings/AutomationSettingsSection";
import { AiAgentOverviewTab } from "./AiAgentOverviewTab";
import { AiAgentPlaygroundTab } from "./AiAgentPlaygroundTab";
import { AiAgentLogsTab } from "./AiAgentLogsTab";
import { AiLogsBoundary } from "./AiLogsBoundary";
import { formatQuota } from "./format";
import { useAiAgentHubConvex, type PlaygroundMode } from "./hooks/useAiAgentHubConvex";

const TABS = ["overview", "playground", "logs", "support", "visitor", "rules"] as const;
type HubTab = (typeof TABS)[number];

const TAB_LABELS: Record<HubTab, string> = {
  overview: "Overview",
  playground: "Playground",
  logs: "Logs",
  support: "Support",
  visitor: "Visitor",
  rules: "Rules",
};

function isHubTab(value: string | null): value is HubTab {
  return value !== null && (TABS as readonly string[]).includes(value);
}

function AdminOnlyNotice({ what }: { what: string }): React.JSX.Element {
  return (
    <Alert>
      <AlertDescription>
        Only workspace admins can change the {what}. Ask an admin of this workspace for access.
      </AlertDescription>
    </Alert>
  );
}

function AiAgentHubContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const workspaceId = activeWorkspace?._id;
  const isAdmin = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";
  const { settings, usage, analytics, visitorSettings } = useAiAgentHubConvex(workspaceId, isAdmin);

  const tabParam = searchParams.get("tab");
  const activeTab: HubTab = isHubTab(tabParam) ? tabParam : "overview";
  const modeParam = searchParams.get("mode");
  const playgroundMode: PlaygroundMode = modeParam === "visitor" ? "visitor" : "support";

  const promptParam = searchParams.get("q");
  const initialPrompt = promptParam && promptParam.trim() ? promptParam : null;

  const navigate = useCallback(
    (tab: HubTab, mode?: PlaygroundMode, prompt?: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", tab);
      if (tab === "playground" && mode) {
        params.set("mode", mode);
      } else if (tab !== "playground") {
        params.delete("mode");
      }
      if (tab === "playground" && prompt) {
        params.set("q", prompt);
      } else if (tab !== "playground" || prompt === undefined) {
        params.delete("q");
      }
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  if (!user || !workspaceId) {
    return null;
  }

  const enabled = settings?.enabled ?? false;

  return (
    <AppPageShell className="h-full overflow-y-auto" data-testid="ai-agent-hub">
      <PageHeader
        ambient
        icon={<Bot />}
        eyebrow="AI AGENT"
        title="AI Agent"
        description="Autonomous support and visitor agents grounded in your knowledge base."
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="status" dotColor={enabled ? "ai" : "neutral"}>
              {enabled ? "ACTIVE" : "PAUSED"}
            </Badge>
            {usage && (
              <span
                className="rounded-sm border border-border bg-surface/60 px-2 py-0.5 font-mono text-xs tabular-nums text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]"
                data-testid="ai-agent-quota-chip"
              >
                {formatQuota(usage)}
              </span>
            )}
          </div>
        }
        actions={
          <>
            <Link href="/knowledge" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <BookOpen className="h-4 w-4" />
              Manage Knowledge
            </Link>
            <Button size="sm" onClick={() => navigate("playground")}>
              <FlaskConical className="h-4 w-4" />
              Open Playground
            </Button>
          </>
        }
      />

      <Tabs value={activeTab} onValueChange={(value) => isHubTab(value) && navigate(value)}>
        <TabsList variant="underline" className="overflow-x-auto">
          {TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab} data-testid={`ai-agent-tab-${tab}`}>
              {TAB_LABELS[tab]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="pt-6">
          <AiAgentOverviewTab
            workspaceId={workspaceId}
            isAdmin={isAdmin}
            settings={settings}
            usage={usage}
            analytics={analytics}
            visitorSettings={visitorSettings}
            onNavigate={navigate}
          />
        </TabsContent>

        <TabsContent value="playground" className="pt-6">
          <AiAgentPlaygroundTab
            workspaceId={workspaceId}
            settings={settings}
            initialMode={playgroundMode}
            initialPrompt={initialPrompt}
          />
        </TabsContent>

        <TabsContent value="logs" className="pt-6">
          <AiLogsBoundary>
            <AiAgentLogsTab
              workspaceId={workspaceId}
              onOpenPlayground={() => navigate("playground")}
              onReplayInPlayground={(query) => navigate("playground", "support", query)}
            />
          </AiLogsBoundary>
        </TabsContent>

        <TabsContent value="support" className="pt-6">
          <AIAgentSection workspaceId={workspaceId} />
        </TabsContent>

        <TabsContent value="visitor" className="pt-6">
          {isAdmin ? (
            <VisitorAgentSection workspaceId={workspaceId} />
          ) : (
            <AdminOnlyNotice what="visitor agent settings" />
          )}
        </TabsContent>

        <TabsContent value="rules" className="pt-6">
          {isAdmin ? (
            <AutomationSettingsSection workspaceId={workspaceId} />
          ) : (
            <AdminOnlyNotice what="automation rules" />
          )}
        </TabsContent>
      </Tabs>
    </AppPageShell>
  );
}

export default function AiAgentPage(): React.JSX.Element {
  return (
    <AppLayout>
      <Suspense fallback={null}>
        <AiAgentHubContent />
      </Suspense>
    </AppLayout>
  );
}
