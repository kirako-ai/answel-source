"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type IntegrationSignalsRecord = {
  integrations: Array<{ isActiveNow: boolean }>;
} | null;

type SidebarConversationRecord = Array<{
  _id: string;
  unreadByAgent?: number;
}>;

type SidebarAISettingsRecord = { enabled?: boolean } | null;

// Subset of AIUsage (packages/convex/convex/billing/aiUsage.ts) the sidebar reads.
type SidebarAIUsageRecord = {
  responses: number;
  included: number;
  available: number | null;
  quotaReached: boolean;
} | null;

type SidebarCredentialRecord = {
  revokedAt: number | null;
};

// null when the member lacks settings.integrations (apiKeys:list). Grants always return a list.
type SidebarApiKeyRecord = SidebarCredentialRecord[] | null;
type SidebarConnectedAppRecord = SidebarCredentialRecord[];

const INTEGRATION_SIGNALS_QUERY_REF = webQueryRef<WorkspaceArgs, IntegrationSignalsRecord>(
  "workspaces:getHostedOnboardingIntegrationSignals"
);
const SIDEBAR_CONVERSATIONS_QUERY_REF = webQueryRef<WorkspaceArgs, SidebarConversationRecord>(
  "conversations:list"
);
const AI_SETTINGS_QUERY_REF = webQueryRef<WorkspaceArgs, SidebarAISettingsRecord>(
  "aiAgent:getSettings"
);
const AI_USAGE_QUERY_REF = webQueryRef<WorkspaceArgs, SidebarAIUsageRecord>("aiUsage:getUsage");
const CONNECTED_APPS_QUERY_REF = webQueryRef<WorkspaceArgs, SidebarConnectedAppRecord>(
  "oauth:listGrants"
);
const API_KEYS_QUERY_REF = webQueryRef<WorkspaceArgs, SidebarApiKeyRecord>("apiKeys:list");
const MY_PERMISSIONS_QUERY_REF = webQueryRef<WorkspaceArgs, string[] | null>(
  "workspaceMembers:getMyPermissions"
);

export function useAppSidebarConvex(
  workspaceId?: Id<"workspaces"> | null,
  isAdmin = false
) {
  const workspaceArgs = workspaceId ? { workspaceId } : "skip";
  // Setup card, inbox unread and connection counts are admin reads. Skipping them for other
  // members avoids permission errors and hides workspace setup from agents and viewers (#379).
  const adminArgs = workspaceId && isAdmin ? { workspaceId } : "skip";
  return {
    integrationSignals: useWebQuery(INTEGRATION_SIGNALS_QUERY_REF, adminArgs),
    sidebarConversations: useWebQuery(SIDEBAR_CONVERSATIONS_QUERY_REF, adminArgs),
    aiSettings: useWebQuery(AI_SETTINGS_QUERY_REF, workspaceArgs),
    aiUsage: useWebQuery(AI_USAGE_QUERY_REF, workspaceArgs),
    connectedApps: useWebQuery(CONNECTED_APPS_QUERY_REF, adminArgs),
    apiKeys: useWebQuery(API_KEYS_QUERY_REF, adminArgs),
    myPermissions: useWebQuery(MY_PERMISSIONS_QUERY_REF, adminArgs),
  };
}
