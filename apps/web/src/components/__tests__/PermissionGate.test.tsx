import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const permissionsRef: { current: string[] | null | undefined } = { current: undefined };
const mounted = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1", name: "Acme", role: "agent" } }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../hooks/usePermissionsConvex", () => ({
  useMyPermissionsConvex: () => permissionsRef.current,
}));

import { PermissionGate } from "../PermissionGate";

function Content() {
  mounted();
  return <p>page content</p>;
}

function renderGate() {
  return render(
    <PermissionGate permission="settings.workspace" feature="surveys">
      <Content />
    </PermissionGate>
  );
}

describe("PermissionGate", () => {
  beforeEach(() => {
    mounted.mockClear();
    permissionsRef.current = undefined;
  });

  it("waits for the permissions without mounting the page", () => {
    renderGate();
    expect(screen.getByTestId("access-loading")).toBeTruthy();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("shows an access-denied message to an agent, without mounting the page", () => {
    permissionsRef.current = ["conversations.read", "conversations.reply", "snippets.manage"];
    renderGate();
    expect(screen.getByTestId("access-denied").textContent).toContain("surveys");
    expect(screen.queryByText("page content")).toBeNull();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("denies a non-member", () => {
    permissionsRef.current = null;
    renderGate();
    expect(screen.getByTestId("access-denied")).toBeTruthy();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("renders the page for a member who has the permission", () => {
    permissionsRef.current = ["settings.workspace"];
    renderGate();
    expect(screen.getByText("page content")).toBeTruthy();
    expect(screen.queryByTestId("access-denied")).toBeNull();
  });
});
