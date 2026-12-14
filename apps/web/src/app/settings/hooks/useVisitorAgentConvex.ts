"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

// Agent for visitors who are not customers yet (#18)

export type VisitorQuickActionKind = "message" | "contact" | "booking";

export type VisitorQuickAction = {
  id: string;
  label: string;
  action: VisitorQuickActionKind;
  message?: string;
};

export type VisitorAgentSettings = {
  enabled: boolean;
  instructions: string;
  quickActions: VisitorQuickAction[];
  leadCaptureEnabled: boolean;
  bookingUrl: string | null;
  privacyPolicyUrl: string | null;
};

export type WebsiteSource = {
  _id: Id<"websiteSources">;
  url: string;
  status: "pending" | "crawling" | "ready" | "error";
  pageCount: number;
  lastCrawledAt: number | null;
  lastError: string | null;
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };
type SourceArgs = WorkspaceArgs & { sourceId: Id<"websiteSources"> };

const VISITOR_AGENT_SETTINGS_QUERY_REF = webQueryRef<WorkspaceArgs, VisitorAgentSettings>(
  "visitorAgent:getSettings"
);
const UPDATE_VISITOR_AGENT_SETTINGS_REF = webMutationRef<
  WorkspaceArgs & VisitorAgentSettings,
  null
>("visitorAgent:updateSettings");
const WEBSITE_SOURCES_QUERY_REF = webQueryRef<WorkspaceArgs, WebsiteSource[]>(
  "websiteSources:list"
);
const ADD_WEBSITE_SOURCE_REF = webMutationRef<
  WorkspaceArgs & { url: string },
  Id<"websiteSources">
>("websiteSources:add");
const RECRAWL_WEBSITE_SOURCE_REF = webMutationRef<SourceArgs, null>("websiteSources:recrawl");
const REMOVE_WEBSITE_SOURCE_REF = webMutationRef<SourceArgs, null>("websiteSources:remove");

export function useVisitorAgentConvex(workspaceId?: Id<"workspaces">) {
  const args = workspaceId ? { workspaceId } : "skip";
  return {
    settings: useWebQuery(VISITOR_AGENT_SETTINGS_QUERY_REF, args),
    sources: useWebQuery(WEBSITE_SOURCES_QUERY_REF, args),
    saveSettings: useWebMutation(UPDATE_VISITOR_AGENT_SETTINGS_REF),
    addSource: useWebMutation(ADD_WEBSITE_SOURCE_REF),
    recrawlSource: useWebMutation(RECRAWL_WEBSITE_SOURCE_REF),
    removeSource: useWebMutation(REMOVE_WEBSITE_SOURCE_REF),
  };
}
