"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Code2 } from "lucide-react";
import {
  buttonVariants,
  EmptyState,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
  useCopyToClipboard,
} from "@answel/ui";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useBackend } from "@/contexts/BackendContext";
import { ApiKeysTab } from "./api-keys-tab";
import { InstallTab } from "./install-tab";
import { McpTab } from "./mcp-tab";
import { MobileTab } from "./mobile-tab";
import { WebhooksTab } from "./webhooks-tab";

const TABS = [
  { id: "install", label: "Install & SDKs" },
  { id: "api-keys", label: "API Keys" },
  { id: "webhooks", label: "Webhooks" },
  { id: "mcp", label: "MCP & Apps" },
  { id: "mobile", label: "Mobile Push" },
] as const;

type DeveloperTab = (typeof TABS)[number]["id"];

function isDeveloperTab(value: string | null): value is DeveloperTab {
  return TABS.some((tab) => tab.id === value);
}

function DevelopersContent(): React.JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeWorkspace } = useAuth();
  const { activeBackend } = useBackend();
  const { copied, copy } = useCopyToClipboard();
  const requested = searchParams.get("tab");
  const tab: DeveloperTab = isDeveloperTab(requested) ? requested : "install";
  const isAdmin = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";

  const selectTab = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    router.replace(`/developers?${params.toString()}`, { scroll: false });
  };

  return (
    <Tabs value={tab} onValueChange={selectTab} className="min-h-0">
      <PageHeader
        ambient
        icon={<Code2 />}
        eyebrow="DEVELOPERS"
        title="Developers"
        description="Install the widget and mobile SDKs, manage REST API keys, configure webhooks, and connect AI agents via MCP."
        actions={
          <>
            <Link
              href="https://answel.com/docs"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Docs ↗
            </Link>
            {activeWorkspace ? (
              <button
                type="button"
                onClick={() => {
                  void copy(activeWorkspace._id);
                  toast.success("Workspace ID copied");
                }}
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 font-mono text-xs text-foreground"
                aria-label="Copy workspace ID"
              >
                <span className="text-muted-foreground">Workspace</span>
                <span className="max-w-[220px] truncate">
                  {copied ? "Copied" : activeWorkspace._id}
                </span>
              </button>
            ) : null}
          </>
        }
        tabs={
          <TabsList variant="underline" className="overflow-x-auto">
            {TABS.map((item) => (
              <TabsTrigger key={item.id} value={item.id}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        }
      />

      {!activeWorkspace ? (
        <EmptyState
          className="mt-6"
          title="No workspace selected"
          description="Choose a workspace to install the widget, manage keys, and connect agents."
        />
      ) : (
        <>
          <TabsContent value="install">
            <InstallTab
              workspaceId={activeWorkspace._id}
              convexUrl={activeBackend?.convexUrl ?? null}
            />
          </TabsContent>
          <TabsContent value="api-keys">
            <ApiKeysTab workspaceId={activeWorkspace._id} isAdmin={isAdmin} />
          </TabsContent>
          <TabsContent value="webhooks">
            <WebhooksTab workspaceId={activeWorkspace._id} isAdmin={isAdmin} />
          </TabsContent>
          <TabsContent value="mcp">
            <McpTab workspaceId={activeWorkspace._id} />
          </TabsContent>
          <TabsContent value="mobile">
            <MobileTab workspaceId={activeWorkspace._id} isAdmin={isAdmin} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}

export default function DevelopersPage(): React.JSX.Element {
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto" data-testid="developers-responsive-shell">
        <Suspense fallback={null}>
          <DevelopersContent />
        </Suspense>
      </AppPageShell>
    </AppLayout>
  );
}
