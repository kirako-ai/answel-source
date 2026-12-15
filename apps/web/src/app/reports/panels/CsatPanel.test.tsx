import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { formatMediumDateTime } from "@/lib/formatDate";
import { CsatPanel } from "./CsatPanel";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../hooks/useReportsConvex", () => ({
  useCsatReportConvex: vi.fn(),
}));

import { useAuth } from "@/contexts/AuthContext";
import { useCsatReportConvex } from "../hooks/useReportsConvex";

const workspaceId = "workspace_csat_panel" as Id<"workspaces">;

describe("CsatPanel recent comments (#387)", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      activeWorkspace: { _id: workspaceId, name: "Acme", role: "admin" },
    } as ReturnType<typeof useAuth>);
  });

  it("displays recent comments with rating, comment, agent, English date, and conversation link", () => {
    const createdAt = Date.UTC(2026, 11, 15, 14, 30);
    vi.mocked(useCsatReportConvex).mockReturnValue({
      csatByAgent: [],
      csatMetrics: {
        averageRating: 4.5,
        totalResponses: 2,
        satisfactionRate: 1,
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 },
        trendByPeriod: [{ period: "2026-12-15", averageRating: 4.5, count: 2 }],
        recentComments: [
          {
            _id: "csat_1" as Id<"csatResponses">,
            conversationId: "conv_1" as Id<"conversations">,
            rating: 5,
            comment: "Great support and quick response.",
            agentId: "user_1" as Id<"users">,
            agentName: "Alice Martin",
            createdAt,
          },
          {
            _id: "csat_2" as Id<"csatResponses">,
            conversationId: "conv_2" as Id<"conversations">,
            rating: 4,
            comment: "Clear answer, thank you!",
            agentName: null,
            createdAt: createdAt - 60_000,
          },
        ],
      },
    });

    render(<CsatPanel period="30d" />);

    const card = screen.getByTestId("csat-recent-comments-card");
    expect(card).toHaveTextContent("Recent comments");
    expect(card).toHaveTextContent("Great support and quick response.");
    expect(card).toHaveTextContent("5/5");
    expect(card).toHaveTextContent("Alice Martin");
    expect(card).toHaveTextContent(formatMediumDateTime(createdAt));
    expect(card).toHaveTextContent("Unassigned");

    const link = screen.getByTestId("csat-comment-conversation-link-csat_1");
    expect(link).toHaveAttribute("href", "/inbox?conversationId=conv_1");
  });

  it("shows an empty state when no comments were submitted", () => {
    vi.mocked(useCsatReportConvex).mockReturnValue({
      csatByAgent: [],
      csatMetrics: {
        averageRating: 5,
        totalResponses: 1,
        satisfactionRate: 1,
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
        trendByPeriod: [{ period: "2026-12-15", averageRating: 5, count: 1 }],
        recentComments: [],
      },
    });

    render(<CsatPanel period="30d" />);

    expect(screen.getByTestId("csat-recent-comments-card")).toHaveTextContent(
      "No comments for the selected period"
    );
  });
});
