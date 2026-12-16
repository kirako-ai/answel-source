import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AUTH_REQUEST_TIMEOUT_MS } from "@/lib/authUi";
import { clearPendingSignupProfile, readPendingSignupProfile } from "@/lib/pendingSignupProfile";

const {
  useAuthOptionalMock,
  useBackendMock,
  routerPushMock,
  sendOTPCodeMock,
  loginWithOTPMock,
  completeSignupProfileMock,
  applyPendingSignupProfileMock,
  signInWithProviderMock,
  useWebQueryMock,
} = vi.hoisted(() => ({
  useAuthOptionalMock: vi.fn(),
  useBackendMock: vi.fn(),
  routerPushMock: vi.fn(),
  sendOTPCodeMock: vi.fn(),
  loginWithOTPMock: vi.fn(),
  completeSignupProfileMock: vi.fn(),
  applyPendingSignupProfileMock: vi.fn(),
  signInWithProviderMock: vi.fn(),
  useWebQueryMock: vi.fn(),
}));

vi.mock("@/lib/convex/hooks", () => ({
  webQueryRef: (name: string) => name,
  useWebQuery: (ref: string, args: unknown) => useWebQueryMock(ref, args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
  }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => useAuthOptionalMock(),
}));

vi.mock("@/contexts/BackendContext", () => ({
  useBackend: () => useBackendMock(),
}));

vi.mock("@/components/BackendUnavailable", () => ({
  BackendUnavailable: () => <div>Backend Unavailable</div>,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import SignupPage from "./page";

function renderSignupPage(options?: { isAuthenticated?: boolean; userEmail?: string }) {
  useAuthOptionalMock.mockReturnValue({
    isAuthenticated: options?.isAuthenticated ?? false,
    user: options?.userEmail ? { email: options.userEmail } : null,
    sendOTPCode: sendOTPCodeMock,
    loginWithOTP: loginWithOTPMock,
    completeSignupProfile: completeSignupProfileMock,
    applyPendingSignupProfile: applyPendingSignupProfileMock,
    signInWithProvider: signInWithProviderMock,
  });

  useBackendMock.mockReturnValue({
    activeBackend: {
      name: "Test Backend",
    },
  });

  return render(<SignupPage />);
}

function fillDetails(name: string, email: string, workspaceName?: string) {
  fireEvent.change(screen.getByLabelText("Name", { exact: true }), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText("Email", { exact: true }), {
    target: { value: email },
  });
  if (workspaceName) {
    fireEvent.change(screen.getByLabelText("Workspace name (optional)", { exact: true }), {
      target: { value: workspaceName },
    });
  }
}

describe("signup page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/signup");
    useWebQueryMock.mockReturnValue(undefined);
    sendOTPCodeMock.mockResolvedValue(undefined);
    loginWithOTPMock.mockResolvedValue(undefined);
    completeSignupProfileMock.mockResolvedValue(undefined);
    // As AuthContext does: saves the details kept for this account, if any
    applyPendingSignupProfileMock.mockImplementation(async (sessionEmail: string) => {
      const profile = readPendingSignupProfile(sessionEmail);
      if (profile) {
        await completeSignupProfileMock(profile.name, profile.workspaceName);
        clearPendingSignupProfile();
      }
    });
    signInWithProviderMock.mockResolvedValue(undefined);
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("offers the e-mail code and three providers, and no password", () => {
    renderSignupPage();

    expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with github/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with apple/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send verification code/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/password/i)).not.toBeInTheDocument();
  });

  it("shows Terms of Service and Privacy Policy links opening in a new tab on signup and code verification", async () => {
    renderSignupPage();

    const assertLegalLinks = () => {
      const termsLink = screen.getByRole("link", { name: "Terms of Service" });
      expect(termsLink).toHaveAttribute("href", "https://answel.com/terms");
      expect(termsLink).toHaveAttribute("target", "_blank");
      expect(termsLink).toHaveAttribute("rel", "noopener noreferrer");

      const privacyLink = screen.getByRole("link", { name: "Privacy Policy" });
      expect(privacyLink).toHaveAttribute("href", "https://answel.com/privacy");
      expect(privacyLink).toHaveAttribute("target", "_blank");
      expect(privacyLink).toHaveAttribute("rel", "noopener noreferrer");
    };

    assertLegalLinks();

    fillDetails("OTP User", "otp-user@example.com");
    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^verify & create account$/i })
      ).toBeInTheDocument();
    });

    assertLegalLinks();
  });

  it.each([
    ["google", /continue with google/i],
    ["github", /continue with github/i],
    ["apple", /continue with apple/i],
  ])("signs up directly with %s, without the e-mail form", async (provider, label) => {
    renderSignupPage();

    fireEvent.click(screen.getByRole("button", { name: label }));

    await waitFor(() => {
      expect(signInWithProviderMock).toHaveBeenCalledWith(provider);
    });
    expect(signInWithProviderMock).toHaveBeenCalledTimes(1);
    expect(sendOTPCodeMock).not.toHaveBeenCalled();
    expect(completeSignupProfileMock).not.toHaveBeenCalled();
  });

  it("shows an error and re-enables the buttons when OAuth sign-up fails", async () => {
    signInWithProviderMock.mockRejectedValue(new Error("Provider not configured"));
    renderSignupPage();

    fireEvent.click(screen.getByRole("button", { name: /continue with github/i }));

    await waitFor(() => {
      expect(screen.getByText(/we couldn't start sign-in with this provider/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /continue with github/i })).toBeEnabled();
  });

  it("prevents repeated code requests while in-flight", async () => {
    let resolveSend: (() => void) | undefined;
    sendOTPCodeMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSend = resolve;
        })
    );

    renderSignupPage();
    fillDetails("Auth User", "new-user@example.com", "Acme Workspace");

    const submitButton = screen.getByRole("button", { name: /^send verification code$/i });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton);

    expect(sendOTPCodeMock).toHaveBeenCalledTimes(1);
    expect(submitButton).toBeDisabled();

    resolveSend?.();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^verify & create account$/i })
      ).toBeInTheDocument();
    });
  });

  it("clears code request loading state on timeout and allows retry", async () => {
    vi.useFakeTimers();
    sendOTPCodeMock.mockImplementation(() => new Promise<void>(() => {}));

    renderSignupPage();
    fillDetails("Auth User", "new-user@example.com");

    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));
    expect(screen.getByRole("button", { name: /sending/i })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS + 10);
    });
    vi.useRealTimers();

    await waitFor(() => {
      expect(
        screen.getByText(/sending your verification code timed out\. please try again\./i)
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: /^send verification code$/i })).toBeEnabled();
  });

  it("supports email-code signup and persists profile details after verification", async () => {
    const view = renderSignupPage();
    fillDetails("OTP User", "otp-user@example.com", "OTP Workspace");

    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));

    await waitFor(() => {
      expect(sendOTPCodeMock).toHaveBeenCalledWith("otp-user@example.com");
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^verify & create account$/i })
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("000000"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^verify & create account$/i }));

    await waitFor(() => {
      expect(loginWithOTPMock).toHaveBeenCalledWith("otp-user@example.com", "123456");
    });
    // The profile waits for the session to be active on the server.
    expect(completeSignupProfileMock).not.toHaveBeenCalled();

    useAuthOptionalMock.mockReturnValue({
      ...useAuthOptionalMock.mock.results.at(-1)?.value,
      isAuthenticated: true,
      user: { email: "otp-user@example.com" },
    });
    view.rerender(<SignupPage />);

    await waitFor(() => {
      expect(completeSignupProfileMock).toHaveBeenCalledWith("OTP User", "OTP Workspace");
      expect(routerPushMock).toHaveBeenCalledWith("/");
    });
  });

  it("does not save the profile on another account already signed in on the browser", async () => {
    const view = renderSignupPage({ isAuthenticated: true, userEmail: "previous@example.com" });
    fillDetails("New User", "New-User@example.com", "New Workspace");

    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^verify & create account$/i })
      ).toBeInTheDocument();
    });
    fireEvent.change(screen.getByPlaceholderText("000000"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^verify & create account$/i }));

    await waitFor(() => {
      expect(loginWithOTPMock).toHaveBeenCalledWith("New-User@example.com", "123456");
    });
    // The previous account is still the session the server sees.
    view.rerender(<SignupPage />);
    expect(completeSignupProfileMock).not.toHaveBeenCalled();

    useAuthOptionalMock.mockReturnValue({
      ...useAuthOptionalMock.mock.results.at(-1)?.value,
      user: { email: "new-user@example.com" },
    });
    view.rerender(<SignupPage />);

    await waitFor(() => {
      expect(completeSignupProfileMock).toHaveBeenCalledWith("New User", "New Workspace");
    });
  });

  it("keeps the details in the browser until they are saved, should the page be reloaded", async () => {
    renderSignupPage();
    fillDetails("Kept User", "Kept-User@example.com", "Kept Workspace");

    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));
    fireEvent.change(await screen.findByPlaceholderText("000000"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^verify & create account$/i }));

    await waitFor(() => {
      expect(loginWithOTPMock).toHaveBeenCalledWith("Kept-User@example.com", "123456");
    });
    expect(readPendingSignupProfile("kept-user@example.com")).toEqual({
      email: "kept-user@example.com",
      name: "Kept User",
      workspaceName: "Kept Workspace",
    });
    expect(readPendingSignupProfile("someone-else@example.com")).toBeNull();
  });

  it("loads the app in full when the new session does not show up on the page (#64)", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    const view = renderSignupPage({ isAuthenticated: true, userEmail: "previous@example.com" });
    fillDetails("Late User", "late-user@example.com", "Late Workspace");

    fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));
    fireEvent.change(await screen.findByPlaceholderText("000000"), {
      target: { value: "123456" },
    });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /^verify & create account$/i }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(loginWithOTPMock).toHaveBeenCalledWith("late-user@example.com", "123456");
    view.rerender(<SignupPage />);
    expect(assign).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS + 10);
    });

    expect(assign).toHaveBeenCalledWith("/");
    expect(completeSignupProfileMock).not.toHaveBeenCalled();
    // The next page saves them once the new account is signed in (AuthContext)
    expect(readPendingSignupProfile("late-user@example.com")).not.toBeNull();
  });

  describe("from an invitation (#380)", () => {
    const token = "a".repeat(43);

    async function verifyCode(view: ReturnType<typeof renderSignupPage>, email: string) {
      fireEvent.click(screen.getByRole("button", { name: /^send verification code$/i }));
      await waitFor(() => {
        expect(sendOTPCodeMock).toHaveBeenCalledWith(email);
      });
      fireEvent.change(await screen.findByPlaceholderText("000000"), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^verify & create account$/i }));
      await waitFor(() => {
        expect(loginWithOTPMock).toHaveBeenCalledWith(email, "123456");
      });
      useAuthOptionalMock.mockReturnValue({
        ...useAuthOptionalMock.mock.results.at(-1)?.value,
        isAuthenticated: true,
        user: { email },
      });
      view.rerender(<SignupPage />);
    }

    it("names the inviting workspace, binds the address and asks no workspace name", async () => {
      window.history.replaceState(null, "", `/signup?invitation=${token}&next=%2Finvite%2Faccept`);
      useWebQueryMock.mockImplementation((ref: string, args: unknown) =>
        ref === "workspaceMembers:getInvitationPreview" && args !== "skip"
          ? {
              email: "invitee@example.com",
              workspaceName: "Acme Support",
              inviterName: "Grace",
              role: "agent",
            }
          : undefined
      );
      const view = renderSignupPage();

      expect(await screen.findByRole("heading", { name: "Join Acme Support" })).toBeInTheDocument();
      expect(screen.getByText("Grace")).toBeInTheDocument();
      expect(useWebQueryMock).toHaveBeenCalledWith("workspaceMembers:getInvitationPreview", {
        token,
      });
      const emailInput = screen.getByLabelText("Email", { exact: true });
      await waitFor(() => {
        expect(emailInput).toHaveValue("invitee@example.com");
      });
      expect(emailInput).toHaveAttribute("readonly");
      expect(screen.queryByLabelText(/workspace name/i)).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
        "href",
        "/login?next=%2Finvite%2Faccept"
      );

      fireEvent.change(screen.getByLabelText("Name", { exact: true }), {
        target: { value: "Ada" },
      });
      await verifyCode(view, "invitee@example.com");

      await waitFor(() => {
        expect(completeSignupProfileMock).toHaveBeenCalledWith("Ada", "");
        expect(routerPushMock).toHaveBeenCalledWith("/invite/accept");
      });
    });

    it("signs up with a provider from the invitation link", async () => {
      window.history.replaceState(null, "", `/signup?invitation=${token}&next=%2Finvite%2Faccept`);
      renderSignupPage();

      fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

      await waitFor(() => {
        expect(signInWithProviderMock).toHaveBeenCalledWith("google");
      });
    });

    it("prefills an older link's address without revealing any workspace", async () => {
      window.history.replaceState(
        null,
        "",
        "/signup?email=old-link%40example.com&next=%2Finvite%2Faccept"
      );
      renderSignupPage();

      expect(await screen.findByRole("heading", { name: "Join your team" })).toBeInTheDocument();
      expect(screen.getByLabelText("Email", { exact: true })).toHaveValue("old-link@example.com");
      expect(screen.queryByLabelText(/workspace name/i)).not.toBeInTheDocument();
      // Without the link's secret, nothing is looked up
      expect(useWebQueryMock).not.toHaveBeenCalledWith(
        "workspaceMembers:getInvitationPreview",
        expect.objectContaining({ token: expect.any(String) })
      );
    });

    it("says so when the invitation link is no longer valid", async () => {
      window.history.replaceState(null, "", `/signup?invitation=${token}`);
      useWebQueryMock.mockImplementation((_ref: string, args: unknown) =>
        args === "skip" ? undefined : null
      );
      renderSignupPage();

      expect(
        await screen.findByText(/this invitation link is no longer valid/i)
      ).toBeInTheDocument();
    });
  });
});
