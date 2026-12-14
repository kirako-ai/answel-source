import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AUTH_REQUEST_TIMEOUT_MS } from "@/lib/authUi";

const {
  useAuthOptionalMock,
  useBackendMock,
  routerPushMock,
  routerReplaceMock,
  loginWithOtpMock,
  sendOtpCodeMock,
  signInWithProviderMock,
} = vi.hoisted(() => ({
  useAuthOptionalMock: vi.fn(),
  useBackendMock: vi.fn(),
  routerPushMock: vi.fn(),
  routerReplaceMock: vi.fn(),
  loginWithOtpMock: vi.fn(),
  sendOtpCodeMock: vi.fn(),
  signInWithProviderMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
    replace: routerReplaceMock,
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

import LoginPage from "./page";

function buildAuthState(overrides: Record<string, unknown> = {}) {
  return {
    loginWithOTP: loginWithOtpMock,
    sendOTPCode: sendOtpCodeMock,
    signInWithProvider: signInWithProviderMock,
    isAuthenticated: false,
    isLoading: false,
    defaultHomePath: "/inbox",
    isHomeRouteLoading: false,
    ...overrides,
  };
}

function renderLoginPage() {
  useAuthOptionalMock.mockReturnValue(buildAuthState());
  useBackendMock.mockReturnValue({
    activeBackend: {
      name: "Test Backend",
    },
  });

  return render(<LoginPage />);
}

describe("login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loginWithOtpMock.mockResolvedValue(undefined);
    sendOtpCodeMock.mockResolvedValue(undefined);
    signInWithProviderMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("offers the e-mail code and three providers, and no password", () => {
    renderLoginPage();

    expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with github/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with apple/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send verification code/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/password/i)).not.toBeInTheDocument();
  });

  it.each([
    ["google", /continue with google/i],
    ["github", /continue with github/i],
    ["apple", /continue with apple/i],
  ])("starts OAuth sign-in with %s", async (provider, label) => {
    renderLoginPage();

    fireEvent.click(screen.getByRole("button", { name: label }));

    await waitFor(() => {
      expect(signInWithProviderMock).toHaveBeenCalledWith(provider);
    });
    expect(signInWithProviderMock).toHaveBeenCalledTimes(1);
    expect(sendOtpCodeMock).not.toHaveBeenCalled();
  });

  it("disables the form while the browser leaves for the provider", async () => {
    signInWithProviderMock.mockImplementation(() => new Promise<void>(() => {}));
    renderLoginPage();

    const googleButton = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleButton);
    fireEvent.click(googleButton);

    expect(signInWithProviderMock).toHaveBeenCalledTimes(1);
    expect(googleButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /continue with github/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /send verification code/i })).toBeDisabled();
  });

  it("shows an error and re-enables the buttons when OAuth sign-in fails", async () => {
    signInWithProviderMock.mockRejectedValue(new Error("Provider not configured"));
    renderLoginPage();

    fireEvent.click(screen.getByRole("button", { name: /continue with apple/i }));

    await waitFor(() => {
      expect(screen.getByText(/we couldn't start sign-in with this provider/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /continue with apple/i })).toBeEnabled();
  });

  it("clears OTP send loading state on timeout and allows retry", async () => {
    vi.useFakeTimers();
    sendOtpCodeMock.mockImplementation(() => new Promise<void>(() => {}));

    renderLoginPage();

    fireEvent.change(screen.getByLabelText("Email", { exact: true }), {
      target: { value: "otp-user@example.com" },
    });

    fireEvent.click(screen.getByRole("button", { name: /send verification code/i }));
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
    expect(screen.getByRole("button", { name: /send verification code/i })).toBeEnabled();
  });

  it("prevents repeated OTP send requests while in-flight", async () => {
    let resolveSend: (() => void) | undefined;
    sendOtpCodeMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSend = resolve;
        })
    );

    renderLoginPage();

    fireEvent.change(screen.getByLabelText("Email", { exact: true }), {
      target: { value: "otp-user@example.com" },
    });

    const sendButton = screen.getByRole("button", {
      name: /send verification code/i,
    });

    fireEvent.click(sendButton);
    fireEvent.click(sendButton);

    expect(sendOtpCodeMock).toHaveBeenCalledTimes(1);
    expect(sendButton).toBeDisabled();

    resolveSend?.();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /enter verification code/i })).toBeInTheDocument();
    });
  });

  it("prevents repeated OTP verify submits while request is in-flight", async () => {
    let resolveVerify: (() => void) | undefined;
    loginWithOtpMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveVerify = resolve;
        })
    );

    renderLoginPage();

    fireEvent.change(screen.getByLabelText("Email", { exact: true }), {
      target: { value: "otp-user@example.com" },
    });

    fireEvent.click(screen.getByRole("button", { name: /send verification code/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /enter verification code/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("000000"), {
      target: { value: "123456" },
    });

    const verifyButton = screen.getByRole("button", { name: /verify code/i });
    fireEvent.click(verifyButton);
    fireEvent.click(verifyButton);

    expect(loginWithOtpMock).toHaveBeenCalledTimes(1);
    expect(loginWithOtpMock).toHaveBeenCalledWith("otp-user@example.com", "123456");
    expect(verifyButton).toBeDisabled();

    resolveVerify?.();

    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith("/");
    });
  });
});
