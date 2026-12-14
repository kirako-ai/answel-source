"use client";

import { useMemo } from "react";
import type { Id } from "@answel/convex/dataModel";
import { useWebAction, useWebQuery, webActionRef, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };

export type AiAgentSettingsSummary = {
  enabled: boolean;
  knowledgeSources: string[];
  confidenceThreshold: number;
  model: string;
  lastConfigError?: unknown;
};

export type AiAgentAnalytics = {
  totalResponses: number;
  resolvedByAI: number;
  handedOff: number;
  handoffRate: number;
  resolutionRate: number;
  helpfulFeedback: number;
  notHelpfulFeedback: number;
  satisfactionRate: number;
  avgResponseTimeMs: number;
  avgConfidence: number;
};

export type AiUsageSummary = {
  responses: number;
  included: number;
  overage: number;
  packCredits: number;
  packCreditsExpireAt: number | null;
  available: number | null;
  quotaReached: boolean;
};

export type VisitorAgentSummary = {
  enabled: boolean;
  leadCaptureEnabled: boolean;
  bookingUrl: string | null;
};

export type AiResponseLogFilter = "all" | "answered" | "handoff" | "negative";

export type AiResponseLogItem = {
  _id: Id<"aiResponses">;
  conversationId: Id<"conversations">;
  messageId: Id<"messages"> | null;
  createdAt: number;
  query: string;
  response: string;
  confidence: number;
  handoffTriggered: boolean;
  handoffReason: string | null;
  feedback: "helpful" | "not_helpful" | null;
  model: string;
  sources: Array<{
    id: string;
    type: string;
    title: string;
    relevanceScore: number | null;
    url?: string;
  }>;
  latencyMs: number | null;
};

export type PlaygroundMode = "support" | "visitor";

export type PlaygroundToolCall = {
  name: string;
  status: "complete" | "error";
  durationMs: number;
  input: Record<string, unknown>;
  result: unknown;
};

export type PlaygroundSource = {
  id: string;
  type: string;
  title: string;
  relevanceScore: number;
  url?: string;
};

export type PlaygroundTestResult = {
  answer: string;
  sources: PlaygroundSource[];
  confidence: number;
  wouldHandoff: boolean;
  handoffReason: string | null;
  latencyMs: number;
  model: string;
  mode: PlaygroundMode;
  toolCalls: PlaygroundToolCall[];
  diagnostic: { code: string; message: string } | null;
};

type PlaygroundArgs = WorkspaceArgs & {
  message: string;
  mode?: PlaygroundMode;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
};

const AI_SETTINGS_QUERY_REF = webQueryRef<WorkspaceArgs, AiAgentSettingsSummary>(
  "aiAgent:getSettings"
);
const AI_ANALYTICS_QUERY_REF = webQueryRef<WorkspaceArgs, AiAgentAnalytics>("aiAgent:getAnalytics");
const AI_USAGE_QUERY_REF = webQueryRef<WorkspaceArgs, AiUsageSummary>("aiUsage:getUsage");
const VISITOR_AGENT_SETTINGS_QUERY_REF = webQueryRef<WorkspaceArgs, VisitorAgentSummary>(
  "visitorAgent:getSettings"
);
const RECENT_RESPONSES_QUERY_REF = webQueryRef<
  WorkspaceArgs & { limit?: number; filter?: AiResponseLogFilter },
  AiResponseLogItem[]
>("aiAgent:listRecentResponses");
export type AiKnowledgeGap = {
  query: string;
  count: number;
  confidence: number;
};

const KNOWLEDGE_GAPS_QUERY_REF = webQueryRef<
  WorkspaceArgs & { startDate: number; endDate: number; limit: number },
  AiKnowledgeGap[]
>("reporting:getKnowledgeGaps");
const RUN_PLAYGROUND_TEST_ACTION_REF =webActionRef<PlaygroundArgs, PlaygroundTestResult>(
  "aiAgentActions:runPlaygroundTest"
);

/**
 * Data of the AI agent hub. Analytics and visitor settings need the `settings.workspace`
 * permission, so they are skipped for members who are not admins.
 */
export function useAiAgentHubConvex(workspaceId: Id<"workspaces"> | undefined, isAdmin: boolean) {
  const workspaceArgs = workspaceId ? { workspaceId } : "skip";
  const adminArgs = workspaceId && isAdmin ? { workspaceId } : "skip";
  return {
    settings: useWebQuery(AI_SETTINGS_QUERY_REF, workspaceArgs),
    usage: useWebQuery(AI_USAGE_QUERY_REF, workspaceArgs),
    analytics: useWebQuery(AI_ANALYTICS_QUERY_REF, adminArgs),
    visitorSettings: useWebQuery(VISITOR_AGENT_SETTINGS_QUERY_REF, adminArgs),
  };
}

export function useRecentAiResponses(
  workspaceId: Id<"workspaces"> | undefined,
  filter: AiResponseLogFilter,
  limit: number
): AiResponseLogItem[] | undefined {
  return useWebQuery(
    RECENT_RESPONSES_QUERY_REF,
    workspaceId ? { workspaceId, filter, limit } : "skip"
  );
}

const HOUR_MS = 60 * 60 * 1000;
const KNOWLEDGE_GAPS_WINDOW_MS = 30 * 24 * HOUR_MS;

/** Questions the AI could not answer well over the last 30 days. */
export function useAiKnowledgeGaps(
  workspaceId: Id<"workspaces"> | undefined
): AiKnowledgeGap[] | undefined {
  // Rounded to the hour so the subscription args stay stable between renders.
  const endDate = useMemo(() => Math.ceil(Date.now() / HOUR_MS) * HOUR_MS, []);
  const startDate = endDate - KNOWLEDGE_GAPS_WINDOW_MS;
  return useWebQuery(
    KNOWLEDGE_GAPS_QUERY_REF,
    workspaceId ? { workspaceId, startDate, endDate, limit: 6 } : "skip"
  );
}

export function useRunPlaygroundTest(): (args: PlaygroundArgs) => Promise<PlaygroundTestResult> {
  return useWebAction(RUN_PLAYGROUND_TEST_ACTION_REF);
}
