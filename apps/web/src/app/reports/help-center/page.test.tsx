import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { useAuthMock, useQueryMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useQueryMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AppPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

import HelpCenterReportPage from "./page";

const article = (title: string, views: number, helpful: number, notHelpful: number) => ({
  articleId: `article-${title}`,
  title,
  views,
  helpful,
  notHelpful,
  helpfulRatio: helpful + notHelpful > 0 ? helpful / (helpful + notHelpful) : null,
});

function statsFor(days: number) {
  if (days === 7) {
    return {
      views: 5,
      helpful: 0,
      notHelpful: 0,
      helpfulRatio: null,
      searches: 0,
      zeroResultSearches: 0,
      topArticles: [],
      lowestRatedArticles: [],
      searchesWithoutResults: [],
      topSearches: [],
      truncated: false,
    };
  }
  return {
    views: 120,
    helpful: 9,
    notHelpful: 3,
    helpfulRatio: 0.75,
    searches: 40,
    zeroResultSearches: 7,
    topArticles: [article("Reset password", 80, 8, 1), article("Billing", 40, 1, 2)],
    lowestRatedArticles: [article("Billing", 40, 1, 2), article("Reset password", 80, 8, 1)],
    searchesWithoutResults: [
      { query: "refund", searches: 6, zeroResultSearches: 5 },
      { query: "sso", searches: 2, zeroResultSearches: 2 },
    ],
    topSearches: [],
    truncated: false,
  };
}

describe("HelpCenterReportPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({ activeWorkspace: { _id: "workspace-1" } });
    useQueryMock.mockImplementation((_ref: unknown, args: unknown) =>
      args === "skip" ? undefined : statsFor((args as { days: number }).days)
    );
  });

  it("shows totals, top and lowest rated articles and searches without results", () => {
    render(<HelpCenterReportPage />);

    expect(useQueryMock).toHaveBeenCalledWith(expect.anything(), {
      workspaceId: "workspace-1",
      days: 30,
    });
    expect(screen.getByTestId("help-center-report-views")).toHaveTextContent("120");
    expect(screen.getByTestId("help-center-report-ratio")).toHaveTextContent("75%");
    expect(screen.getByTestId("help-center-report-zero-results")).toHaveTextContent("7");

    const top = screen.getByTestId("help-center-report-top-articles");
    expect(within(top).getByText("80 views")).toBeInTheDocument();
    expect(within(top).getByRole("link", { name: "Reset password" })).toHaveAttribute(
      "href",
      "/articles/article-Reset password"
    );
    const lowest = screen.getByTestId("help-center-report-lowest-rated");
    expect(within(lowest).getByText("33% (1/3)")).toBeInTheDocument();

    const table = screen.getByTestId("help-center-report-zero-result-table");
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("refund");
    expect(rows[1]).toHaveTextContent("5");
    expect(rows[2]).toHaveTextContent("sso");
  });

  it("switches to 7 days and shows empty states", async () => {
    render(<HelpCenterReportPage />);
    fireEvent.click(screen.getByRole("radio", { name: "7 Days" }));

    await waitFor(() => {
      expect(screen.getByTestId("help-center-report-views")).toHaveTextContent("5");
    });
    expect(screen.getByTestId("help-center-report-ratio")).toHaveTextContent("-");
    expect(screen.getByText("No article views in this period")).toBeInTheDocument();
    expect(screen.getByText("No searches without results in this period")).toBeInTheDocument();
  });

  it("asks for a workspace when none is selected", () => {
    useAuthMock.mockReturnValue({ activeWorkspace: null });
    render(<HelpCenterReportPage />);
    expect(screen.getByText("Select a workspace to view reports")).toBeInTheDocument();
    expect(useQueryMock).toHaveBeenCalledWith(expect.anything(), "skip");
  });
});
