import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@answel/ui";

const { roleRef, sidebarDataRef } = vi.hoisted(() => ({
  roleRef: { current: "agent" as "owner" | "admin" | "agent" | "viewer" },
  sidebarDataRef: {
    current: {
      integrationSignals: { integrations: [] as Array<{ isActiveNow: boolean }> },
      sidebarConversations: [] as Array<{ _id: string; unreadByAgent?: number }>,
      aiSettings: { enabled: false },
      aiUsage: { responses: 0, included: 500, available: 500, quotaReached: false },
      connectedApps: [] as Array<{ revokedAt: number | null }>,
      apiKeys: [] as Array<{ revokedAt: number | null }>,
      myPermissions: [] as string[] | null,
    },
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/inbox",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    activeWorkspace: { _id: "ws_1", name: "Acme", role: roleRef.current },
    logout: vi.fn(),
    user: { _id: "user_1", email: "member@example.com", name: "Member" },
  }),
}));

vi.mock("@/components/hooks/useAppSidebarConvex", () => ({
  useAppSidebarConvex: () => sidebarDataRef.current,
}));

vi.mock("../WorkspaceSelector", () => ({
  WorkspaceSelector: () => <div data-testid="workspace-selector" />,
}));

import { AppSidebar } from "../AppSidebar";

function renderSidebar() {
  return render(
    <TooltipProvider>
      <AppSidebar />
    </TooltipProvider>
  );
}

describe("AppSidebar Setup card visibility", () => {
  beforeEach(() => {
    localStorage.clear();
    sidebarDataRef.current = {
      integrationSignals: { integrations: [] },
      sidebarConversations: [],
      aiSettings: { enabled: false },
      aiUsage: { responses: 0, included: 500, available: 500, quotaReached: false },
      connectedApps: [],
      apiKeys: [],
      myPermissions: ["settings.workspace"],
    };
  });

  it("hides the Setup card for agents", () => {
    roleRef.current = "agent";
    sidebarDataRef.current.myPermissions = ["conversations.read"];
    renderSidebar();

    expect(screen.queryByTestId("sidebar-setup-card")).not.toBeInTheDocument();
  });

  it("hides the Setup card for viewers", () => {
    roleRef.current = "viewer";
    sidebarDataRef.current.myPermissions = ["conversations.read"];
    renderSidebar();

    expect(screen.queryByTestId("sidebar-setup-card")).not.toBeInTheDocument();
  });

  it("hides the Setup card for admins without settings.workspace permission", () => {
    roleRef.current = "admin";
    sidebarDataRef.current.myPermissions = ["conversations.read"];
    renderSidebar();

    expect(screen.queryByTestId("sidebar-setup-card")).not.toBeInTheDocument();
  });

  it("shows the Setup card for owners with settings.workspace when setup is incomplete", () => {
    roleRef.current = "owner";
    sidebarDataRef.current.myPermissions = ["settings.workspace"];
    renderSidebar();

    expect(screen.getByTestId("sidebar-setup-card")).toBeInTheDocument();
  });
});
