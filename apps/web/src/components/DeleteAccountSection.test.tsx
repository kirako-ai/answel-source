import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWebMutation, useWebQuery } from "@/lib/convex/hooks";
import { appConfirm } from "@/lib/appConfirm";
import { DeleteAccountSection } from "./DeleteAccountSection";
import type { DeletionPlan } from "./hooks/useAccountDeletionConvex";

const replace = vi.fn();
const logout = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => ({ logout }),
}));

vi.mock("@/lib/appConfirm", () => ({ appConfirm: vi.fn() }));

vi.mock("@/lib/convex/hooks", () => ({
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webMutationRef: (functionName: string) => functionName,
  webQueryRef: (functionName: string) => functionName,
}));

const soloWorkspaceId = "ws_solo";

const plan: DeletionPlan = {
  email: "jane@example.com",
  canDelete: true,
  workspaces: [
    {
      workspaceId: soloWorkspaceId as DeletionPlan["workspaces"][number]["workspaceId"],
      name: "Solo",
      role: "owner",
      outcome: "delete_workspace",
      otherMemberCount: 0,
      candidates: [],
    },
    {
      workspaceId: "ws_team" as DeletionPlan["workspaces"][number]["workspaceId"],
      name: "Team",
      role: "agent",
      outcome: "leave",
      otherMemberCount: 2,
      candidates: [],
    },
  ],
};

describe("DeleteAccountSection (#468)", () => {
  const deleteMyAccount = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    deleteMyAccount.mockResolvedValue({ deletedWorkspaceCount: 1 });
    logout.mockResolvedValue(undefined);
    vi.mocked(useWebMutation).mockReturnValue(deleteMyAccount as never);
    vi.mocked(useWebQuery).mockImplementation(((_ref: unknown, args: unknown) =>
      args === "skip" ? undefined : plan) as never);
    vi.mocked(appConfirm).mockResolvedValue(true);
  });

  function openSection() {
    render(<DeleteAccountSection />);
    fireEvent.click(screen.getByTestId("delete-account-start"));
  }

  it("does not read the deletion plan until asked", () => {
    render(<DeleteAccountSection />);
    expect(vi.mocked(useWebQuery).mock.calls.every(([, args]) => args === "skip")).toBe(true);
  });

  it("shows what happens to each workspace", () => {
    openSection();
    expect(screen.getByText(/You are its only member/)).toBeTruthy();
    expect(
      screen.getByText(
        "You leave this workspace. Its 2 other members keep it, with the messages you wrote."
      )
    ).toBeTruthy();
  });

  it("uses singular grammar when leaving a workspace with one other member", () => {
    vi.mocked(useWebQuery).mockImplementation(((_ref: unknown, args: unknown) =>
      args === "skip"
        ? undefined
        : {
            ...plan,
            workspaces: [{ ...plan.workspaces[1], otherMemberCount: 1 }],
          }) as never);
    openSection();
    expect(
      screen.getByText(
        "You leave this workspace. Its other member keeps it, with the messages you wrote."
      )
    ).toBeTruthy();
  });

  it("keeps the button disabled until the account's email is typed", () => {
    openSection();
    const submit = screen.getByTestId("delete-account-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "someone@example.com" },
    });
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "  Jane@Example.com " },
    });
    expect(submit.disabled).toBe(false);
  });

  it("deletes the account, signs out and goes to the login page", async () => {
    openSection();
    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "jane@example.com" },
    });
    fireEvent.click(screen.getByTestId("delete-account-submit"));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ destructive: true, confirmText: "Delete account" })
    );
    expect(deleteMyAccount).toHaveBeenCalledWith({
      confirmEmail: "jane@example.com",
      deleteWorkspaceIds: [soloWorkspaceId],
    });
    expect(logout).toHaveBeenCalled();
  });

  it("does nothing when the confirmation dialog is canceled", async () => {
    vi.mocked(appConfirm).mockResolvedValue(false);
    openSection();
    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "jane@example.com" },
    });
    fireEvent.click(screen.getByTestId("delete-account-submit"));

    await waitFor(() => expect(appConfirm).toHaveBeenCalled());
    expect(deleteMyAccount).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it("shows the server's refusal and stays signed in", async () => {
    deleteMyAccount.mockRejectedValue(
      new Error("Your workspaces changed since you opened this screen")
    );
    openSection();
    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "jane@example.com" },
    });
    fireEvent.click(screen.getByTestId("delete-account-submit"));

    await waitFor(() => expect(screen.getByText(/Your workspaces changed/)).toBeTruthy());
    expect(logout).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  // #486: an invited account before it accepts, or whose invitation was revoked
  it("deletes an account that belongs to no workspace", async () => {
    vi.mocked(useWebQuery).mockImplementation(((_ref: unknown, args: unknown) =>
      args === "skip" ? undefined : { ...plan, workspaces: [] }) as never);
    openSection();
    expect(screen.queryByTestId("delete-account-workspaces")).toBeNull();
    fireEvent.change(screen.getByTestId("delete-account-confirm-email"), {
      target: { value: "jane@example.com" },
    });
    fireEvent.click(screen.getByTestId("delete-account-submit"));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Your account will be deleted. This cannot be undone." })
    );
    expect(deleteMyAccount).toHaveBeenCalledWith({
      confirmEmail: "jane@example.com",
      deleteWorkspaceIds: [],
    });
  });

  it("asks to hand over a shared workspace first", () => {
    vi.mocked(useWebQuery).mockImplementation(((_ref: unknown, args: unknown) =>
      args === "skip"
        ? undefined
        : {
            ...plan,
            canDelete: false,
            workspaces: [
              { ...plan.workspaces[0], outcome: "transfer_ownership", otherMemberCount: 1 },
            ],
          }) as never);
    openSection();
    expect(screen.getByText(/Make one of them the owner first/)).toBeTruthy();
    expect(screen.getByTestId("delete-account-blocked")).toBeTruthy();
    expect(screen.queryByTestId("delete-account-submit")).toBeNull();
  });
});
