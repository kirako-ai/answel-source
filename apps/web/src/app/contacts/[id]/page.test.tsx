import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { VISITOR_ONLINE_THRESHOLD_MS } from "@answel/types";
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

type OkVisitor = Extract<VisitorDirectoryDetailResult, { status: "ok" }>["visitor"];

function makeDetail(
  emailSuppression: ContactEmailSuppression | null,
  visitorOverrides: Partial<OkVisitor> = {}
): VisitorDirectoryDetailResult {
  return {
    status: "ok",
    visitor: {
      _id: "visitor_1" as Id<"visitors">,
      name: "Alice Martin",
      email: "alice@example.com",
      sessionId: "session_1",
      isOnline: false,
      lastActiveAt: Date.UTC(2026, 11, 16, 10, 0),
      ...visitorOverrides,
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

describe("VisitorDetailPage location and presence", () => {
  beforeEach(() => {
    detailState.detail = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides the location row when no location data is known", () => {
    detailState.detail = makeDetail(null, { location: {} });

    render(<VisitorDetailPage />);

    expect(screen.queryByTestId("visitor-context-location")).not.toBeInTheDocument();
    expect(screen.getByTestId("visitor-context-panel")).not.toHaveTextContent(/Location/i);
  });

  it("shows only the known location parts without Unknown placeholders", () => {
    detailState.detail = makeDetail(null, {
      location: { city: "Paris", region: "   ", country: "France" },
    });

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-context-location")).toHaveTextContent("Paris, France");
  });

  it("marks a visitor offline when lastSeenAt is older than the presence threshold even if server isOnline is stale", () => {
    vi.useFakeTimers();
    const now = Date.UTC(2026, 11, 16, 15, 0);
    vi.setSystemTime(now);

    detailState.detail = makeDetail(null, {
      isOnline: true,
      lastSeenAt: now - VISITOR_ONLINE_THRESHOLD_MS - 1_000,
      lastActiveAt: now - VISITOR_ONLINE_THRESHOLD_MS - 1_000,
    });

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-detail-presence")).toHaveTextContent("Offline");
  });

  it("marks a visitor online only while lastSeenAt is within the presence threshold and flips offline once it expires", () => {
    vi.useFakeTimers();
    const now = Date.UTC(2026, 11, 16, 15, 0);
    vi.setSystemTime(now);

    detailState.detail = makeDetail(null, {
      isOnline: true,
      lastSeenAt: now - 30_000,
      lastActiveAt: now - 30_000,
    });

    render(<VisitorDetailPage />);
    expect(screen.getByTestId("visitor-detail-presence")).toHaveTextContent("Online");

    act(() => {
      vi.advanceTimersByTime(VISITOR_ONLINE_THRESHOLD_MS);
    });

    expect(screen.getByTestId("visitor-detail-presence")).toHaveTextContent("Offline");
  });

  it("marks a visitor without lastSeenAt offline even when created recently", () => {
    vi.useFakeTimers();
    const now = Date.UTC(2026, 11, 16, 15, 0);
    vi.setSystemTime(now);

    detailState.detail = makeDetail(null, {
      isOnline: true,
      lastSeenAt: undefined,
      lastActiveAt: now - 10_000,
    });

    render(<VisitorDetailPage />);

    expect(screen.getByTestId("visitor-detail-presence")).toHaveTextContent("Offline");
  });
});
