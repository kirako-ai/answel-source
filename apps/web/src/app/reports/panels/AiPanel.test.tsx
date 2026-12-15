import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { reportState } = vi.hoisted(() => ({
  reportState: {
    aiMetrics: null as Record<string, unknown> | null,
    comparison: null as Record<string, unknown> | null,
    knowledgeGaps: [] as Array<{ query: string; count: number; confidence: number }>,
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1", name: "Acme" } }),
}));

vi.mock("../hooks/useReportsConvex", () => ({
  useAiReportConvex: () => ({
    aiMetrics: reportState.aiMetrics,
    comparison: reportState.comparison,
    knowledgeGaps: reportState.knowledgeGaps,
  }),
}));

vi.mock("../TerminalCharts", () => ({
  TerminalAreaChart: () => <div data-testid="terminal-chart" />,
}));

import { AiPanel } from "./AiPanel";

describe("AiPanel (#400)", () => {
  beforeEach(() => {
    reportState.aiMetrics = {
      totalResponses: 9,
      aiReplies: 2,
      totalAttempts: 9,
      resolvedByAI: 2,
      handedOff: 7,
      resolutionRate: 2 / 9,
      handoffRate: 7 / 9,
      avgResponseTimeMs: 1_500,
      avgConfidence: 0.85,
      satisfactionRate: 1,
      totalTokensUsed: 1200,
      trendByPeriod: [
        {
          period: "2026-12-15",
          totalResponses: 9,
          aiReplies: 2,
          handedOff: 7,
          resolutionRate: 2 / 9,
          satisfactionRate: 1,
        },
      ],
    };
    reportState.comparison = {
      ai: {
        conversationCount: 2,
        respondedConversationCount: 2,
        avgResponseTimeMs: 1_500,
        csatResponseCount: 1,
        avgCsatRating: 5,
      },
      human: {
        conversationCount: 2,
        respondedConversationCount: 2,
        avgResponseTimeMs: 45_000,
        csatResponseCount: 0,
        avgCsatRating: 0,
      },
    };
    reportState.knowledgeGaps = [
      { query: "comment exporter mes factures en csv ?", count: 1, confidence: 0.3 },
    ];
  });

  it("displays real AI replies and human handoffs separately and shows real human response time", () => {
    render(<AiPanel period="7d" />);

    expect(screen.getByText("AI Replies")).toBeTruthy();
    expect(screen.getByText("Answered by AI · counted in quota")).toBeTruthy();
    expect(screen.getByText("Human Handoffs")).toBeTruthy();
    expect(screen.getByText("Escalated to team · not in quota")).toBeTruthy();
    expect(screen.queryByText("Total AI Responses")).toBeNull();

    // Real human first-response time (45s), not 0ms
    expect(screen.getByText("45s")).toBeTruthy();
    expect(screen.queryByText("0ms")).toBeNull();
  });

  it("shows a dash instead of 0ms when no human replies have been recorded yet", () => {
    reportState.comparison = {
      ai: {
        conversationCount: 1,
        respondedConversationCount: 1,
        avgResponseTimeMs: 1_200,
        csatResponseCount: 0,
        avgCsatRating: 0,
      },
      human: {
        conversationCount: 1,
        respondedConversationCount: 0,
        avgResponseTimeMs: 0,
        csatResponseCount: 0,
        avgCsatRating: 0,
      },
    };

    render(<AiPanel period="7d" />);

    expect(screen.queryByText("0ms")).toBeNull();
  });
});
