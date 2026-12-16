import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import type {
  ContactEmailSuppression,
  VisitorDirectoryDetailResult,
} from "../hooks/useVisitorsConvex";

const { detailState } = vi.hoisted(() => ({
  detailState: {
    detail: undefined as VisitorDirectoryDetailResult | undefined,
  },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "visitor_1" }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AppPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { _id: "user_1" },
    activeWorkspace: { _id: "workspace_1" as Id<"workspaces">, name: "Acme", role: "owner" },
  }),
}));

vi.mock("../hooks/useVisitorsConvex", () => ({
  useVisitorDetailConvex: () => ({ detail: detailState.detail }),
  useVisitorDuplicatesConvex: () => ({ duplicates: [], mergeVisitors: vi.fn() }),
}));

vi.mock("../DuplicateContactsNotice", () => ({
  DuplicateContactsNotice: () => null,
}));

vi.mock("./VisitorDataActions", () => ({
  VisitorDataActions: () => null,
}));

import VisitorDetailPage from "./page";

function makeDetail(emailSuppression: ContactEmailSuppression | null): VisitorDirectoryDetailResult {
  return {
    status: "ok",
    visitor: {
      _id: "visitor_1" as Id<"visitors">,
      name: "Alice Martin",
      email: "alice@example.com",
      sessionId: "session_1",
      isOnline: false,
      lastActiveAt: Date.UTC(2026, 11, 16, 10, 0),
    },
    emailSuppression,
    resourceAccess: { conversations: true, tickets: true },
    linkedConversations: [],
    linkedTickets: [],
  };
}

describe("VisitorDetailPage email suppression status (#451)", () => {
  beforeEach(() => {
    detailState.detail = undefined;
  });

  it("shows bounced status and date on the contact profile while keeping the email value intact", () => {
    detailState.detail = makeDetail({
      reason: "bounced",
      createdAt: Date.UTC(2026, 11, 16, 12, 0),
    });

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-profile-email")).toHaveTextContent("alice@example.com");
    expect(screen.getByTestId("visitor-email-suppression-badge")).toHaveTextContent("Bounced");
    expect(screen.getByTestId("visitor-profile-email-status")).toHaveTextContent(
      /Excluded from campaign and series emails since Dec 16, 2026/
    );
  });

  it.each([
    ["complained", "Complained"],
    ["unsubscribed", "Unsubscribed"],
  ] as const)("shows %s suppression status with date", (reason, expectedLabel) => {
    detailState.detail = makeDetail({
      reason,
      createdAt: Date.UTC(2026, 10, 5, 12, 0),
    });

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-email-suppression-badge")).toHaveTextContent(expectedLabel);
    expect(screen.getByTestId("visitor-profile-email-status")).toHaveTextContent(/Nov 5, 2026/);
  });

  it("omits the email status indicator when the address is not suppressed", () => {
    detailState.detail = makeDetail(null);

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-profile-email")).toHaveTextContent("alice@example.com");
    expect(screen.queryByTestId("visitor-profile-email-status")).not.toBeInTheDocument();
  });
});
