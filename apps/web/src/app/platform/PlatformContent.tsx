"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import {
  EmptyState,
  PageHeader,
  SkeletonRows,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { usePlatformAdminAccess } from "@/components/hooks/usePlatformAdminAccessConvex";
import { AlertsTab, AuditLogTab, SignupsTab, WorkspacesTab } from "./PlatformLists";
import { WorkspaceDetail } from "./WorkspaceDetail";

const TABS = [
  { id: "workspaces", label: "Workspaces" },
  { id: "alerts", label: "Alerts" },
  { id: "signups", label: "Sign-ups" },
  { id: "audit", label: "Audit log" },
] as const;

type PlatformTab = (typeof TABS)[number]["id"];

function isPlatformTab(value: string | null): value is PlatformTab {
  return TABS.some((tab) => tab.id === value);
}

/**
 * Kirako platform admin area (#416). The page only renders for a platform admin; the data
 * itself is refused on the server to anyone else, whatever this page shows.
 */
export function PlatformContent(): React.JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isPlatformAdmin = usePlatformAdminAccess();
  const requested = searchParams.get("tab");
  const tab: PlatformTab = isPlatformTab(requested) ? requested : "workspaces";
  const workspaceId = searchParams.get("workspace") as Id<"workspaces"> | null;

  if (isPlatformAdmin === undefined) {
    return <SkeletonRows rows={6} />;
  }
  if (!isPlatformAdmin) {
    return (
      <EmptyState
        data-testid="platform-denied"
        title="Page not available"
        description="This page does not exist or you do not have access to it."
      />
    );
  }

  const header = (
    <PageHeader
      ambient
      icon={<ShieldCheck />}
      eyebrow="KIRAKO · PLATFORM"
      title="Platform"
      description="Every workspace of answel: billing, usage and abuse. Metadata only, never conversation content. Each action is logged."
      tabs={
        workspaceId ? undefined : (
          <TabsList variant="underline" className="overflow-x-auto">
            {TABS.map((item) => (
              <TabsTrigger key={item.id} value={item.id}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        )
      }
    />
  );

  if (workspaceId) {
    return (
      <div className="space-y-6">
        {header}
        <WorkspaceDetail workspaceId={workspaceId} />
      </div>
    );
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => router.replace(`/platform?tab=${value}`, { scroll: false })}
      className="min-h-0 space-y-6"
    >
      {header}
      <TabsContent value="workspaces">
        <WorkspacesTab />
      </TabsContent>
      <TabsContent value="alerts">
        <AlertsTab />
      </TabsContent>
      <TabsContent value="signups">
        <SignupsTab />
      </TabsContent>
      <TabsContent value="audit">
        <AuditLogTab />
      </TabsContent>
    </Tabs>
  );
}
