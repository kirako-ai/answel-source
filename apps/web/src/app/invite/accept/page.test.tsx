import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

// #380: the invitation page names the inviting workspace from the link's secret only, and an
// account that belongs to no workspace is never left on a dead end.

const { useAuthOptionalMock, routerPushMock, useWebQueryMock, mutationMocks, searchParamsRef } =
  vi.hoisted(() => ({
    useAuthOptionalMock: vi.fn(),
    routerPushMock: vi.fn(),
    useWebQueryMock: vi.fn(),
    mutationMocks: {
      "workspaceMembers:acceptInvitation": vi.fn(),
      "auth:createFirstWorkspace": vi.fn(),
    } as Record<string, ReturnType<typeof vi.fn>>,
    searchParamsRef: { current: new URLSearchParams() },
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock }),
  useSearchParams: () => searchParamsRef.current,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => useAuthOptionalMock(),
}));

vi.mock("@/lib/convex/hooks", () => ({
  webQueryRef: (name: string) => name,
  webMutationRef: (name: string) => name,
  useWebQuery: (ref: string, args: unknown) => useWebQueryMock(ref, args),
  useWebMutation: (ref: string) => mutationMocks[ref],
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import InviteAcceptPage from "./page";

const TOKEN = "b".repeat(43);

function setQueries(results: { preview?: unknown; pending?: unknown }) {
  useWebQueryMock.mockImplementation((ref: string, args: unknown) => {
    if (args === "skip") {
      return undefined;
    }
    if (ref === "workspaceMembers:getInvitationPreview") {
      return results.preview;
    }
    if (ref === "workspaceMembers:getPendingInvitations") {
      return results.pending;
    }
    return undefined;
  });
}

describe("invitation page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsRef.current = new URLSearchParams();
    mutationMocks["auth:createFirstWorkspace"].mockResolvedValue({ workspaceId: "ws_new" });
  });

  it("names the workspace from the link and keeps its secret for the sign-up", async () => {
    searchParamsRef.current = new URLSearchParams({ invitation: TOKEN });
    useAuthOptionalMock.mockReturnValue({ user: null, isLoading: false, workspaces: [] });
    setQueries({
      preview: {
        email: "invitee@example.com",
        workspaceName: "Acme Support",
        inviterName: "Grace",
        role: "agent",
      },
    });

    render(<InviteAcceptPage />);

    expect(await screen.findByRole("heading", { name: "Join Acme Support" })).toBeInTheDocument();
    expect(screen.getByText("invitee@example.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /create account/i })).toHaveAttribute(
      "href",
      `/signup?invitation=${TOKEN}&next=%2Finvite%2Faccept`
    );
  });

  it("looks nothing up for a link without secret", () => {
    searchParamsRef.current = new URLSearchParams({ email: "someone@example.com" });
    useAuthOptionalMock.mockReturnValue({ user: null, isLoading: false, workspaces: [] });
    setQueries({ preview: { workspaceName: "Should not show" } });

    render(<InviteAcceptPage />);

    expect(screen.getByRole("heading", { name: "You've been invited" })).toBeInTheDocument();
    expect(screen.queryByText(/should not show/i)).not.toBeInTheDocument();
  });

  it("offers an account in no workspace to create its own when no invitation waits", async () => {
    useAuthOptionalMock.mockReturnValue({
      user: { email: "revoked@example.com" },
      isLoading: false,
      workspaces: [],
    });
    setQueries({ pending: [] });

    render(<InviteAcceptPage />);

    expect(screen.queryByRole("link", { name: /go to my workspace/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /create my own workspace/i }));

    await waitFor(() => {
      expect(mutationMocks["auth:createFirstWorkspace"]).toHaveBeenCalledWith({});
      expect(routerPushMock).toHaveBeenCalledWith("/");
    });
  });

  it("sends a member of a workspace back to it when no invitation waits", () => {
    useAuthOptionalMock.mockReturnValue({
      user: { email: "member@example.com" },
      isLoading: false,
      workspaces: [{ _id: "ws_1", name: "Mine", role: "admin" }],
    });
    setQueries({ pending: [] });

    render(<InviteAcceptPage />);

    expect(screen.getByRole("link", { name: /go to my workspace/i })).toHaveAttribute("href", "/");
    expect(
      screen.queryByRole("button", { name: /create my own workspace/i })
    ).not.toBeInTheDocument();
  });
});

// #379: an invited agent lands in the inbox, an invited admin goes through / (onboarding gating).
describe("invitation page post-accept redirect", () => {
  const switchWorkspaceMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsRef.current = new URLSearchParams();
    switchWorkspaceMock.mockResolvedValue(undefined);
    mutationMocks["workspaceMembers:acceptInvitation"].mockResolvedValue({ success: true });
    useAuthOptionalMock.mockReturnValue({
      user: { _id: "user_1", email: "invitee@example.com" },
      isLoading: false,
      workspaces: [],
      switchWorkspace: switchWorkspaceMock,
    });
  });

  it.each([
    ["agent", "/inbox"],
    ["admin", "/"],
  ])("sends an invited %s to %s after accepting", async (role, path) => {
    setQueries({
      pending: [{ _id: "inv_1", workspaceId: "ws_1", role, workspaceName: "Acme", inviterName: "Alice" }],
    });

    render(<InviteAcceptPage />);
    fireEvent.click(screen.getByRole("button", { name: /accept invitation to acme/i }));
    fireEvent.click(await screen.findByRole("button", { name: /open workspace/i }));

    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith(path));
    expect(switchWorkspaceMock).toHaveBeenCalledWith("ws_1");
  });
});
