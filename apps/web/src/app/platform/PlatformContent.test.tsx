import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { accessRef, searchRef, workspacesSpy } = vi.hoisted(() => ({
  accessRef: { current: undefined as boolean | undefined },
  searchRef: { current: "" },
  workspacesSpy: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchRef.current),
}));

vi.mock("@/components/hooks/usePlatformAdminAccessConvex", () => ({
  usePlatformAdminAccess: () => accessRef.current,
}));

vi.mock("./hooks/usePlatformAdminConvex", () => ({
  usePlatformWorkspaces: (enabled: boolean) => {
    workspacesSpy(enabled);
    return {
      results: [
        {
          _id: "ws_1",
          name: "Acme",
          createdAt: Date.UTC(2026, 11, 1),
          ownerEmail: "owner@acme.test",
          status: "trialing",
          trialEndsAt: Date.UTC(2026, 11, 20),
          readOnly: false,
          suspended: false,
          founder: true,
          members: 2,
          ai: { responses: 12, included: 500, packCredits: 0, quotaReached: false },
          email: { used: 0, included: 500, remaining: 500 },
          lastActivityAt: null,
        },
      ],
      status: "Exhausted",
      isLoading: false,
      loadMore: vi.fn(),
    };
  },
  usePlatformWorkspace: () => undefined,
  usePlatformSignups: () => [],
  usePlatformAlerts: () => ({ quota: [], failedPayments: [], deliverability: [] }),
  usePlatformAuditLog: () => [],
  usePlatformActions: () => ({}),
}));

import { PlatformContent } from "./PlatformContent";

describe("platform admin page gating (#416)", () => {
  beforeEach(() => {
    workspacesSpy.mockClear();
    searchRef.current = "";
  });

  it("shows nothing and loads no data for a non-admin", () => {
    accessRef.current = false;
    render(<PlatformContent />);
    expect(screen.getByTestId("platform-denied")).toBeInTheDocument();
    expect(screen.queryByText("Acme")).not.toBeInTheDocument();
    expect(workspacesSpy).not.toHaveBeenCalled();
  });

  it("loads no data while access is unknown", () => {
    accessRef.current = undefined;
    render(<PlatformContent />);
    expect(screen.queryByTestId("platform-denied")).not.toBeInTheDocument();
    expect(workspacesSpy).not.toHaveBeenCalled();
  });

  it("lists workspaces for a platform admin", () => {
    accessRef.current = true;
    render(<PlatformContent />);
    expect(screen.getByTestId("platform-workspaces-table")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme" })).toHaveAttribute(
      "href",
      "/platform?workspace=ws_1"
    );
    expect(screen.getByText("owner@acme.test")).toBeInTheDocument();
    expect(screen.getByText("FOUNDER")).toBeInTheDocument();
  });
});
