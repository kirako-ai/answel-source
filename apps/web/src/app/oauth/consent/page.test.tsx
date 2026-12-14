import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OAuthConsentPage from "./page";
import { useOAuthConsentConvex, type ConsentRequest } from "./hooks/useOAuthConsentConvex";
import nextConfig from "../../../../next.config";

const REQUEST_ID = "a1B2".repeat(8);
let search = `request=${REQUEST_ID}`;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => mockAuth,
}));

vi.mock("./hooks/useOAuthConsentConvex", () => ({
  useOAuthConsentConvex: vi.fn(),
}));

let mockAuth: unknown = null;

const request: ConsentRequest = {
  requestId: REQUEST_ID,
  client: { name: "Claude", verified: true, clientIdHost: "claude.ai" },
  redirectUri: "https://claude.ai/api/mcp/auth_callback",
  redirectHost: "claude.ai",
  hostMismatch: false,
  loopbackRedirect: false,
  requestedWrite: true,
  expiresAt: Date.now() + 600_000,
  workspaces: [
    { workspaceId: "ws_admin" as never, name: "Acme", role: "admin", canGrantRead: true, canGrantWrite: true },
    { workspaceId: "ws_agent" as never, name: "Globex", role: "agent", canGrantRead: true, canGrantWrite: false },
  ],
};

describe("OAuth consent page", () => {
  const approve = vi.fn();
  const deny = vi.fn();
  const assign = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    search = `request=${REQUEST_ID}`;
    mockAuth = {
      user: { email: "ada@example.test" },
      isLoading: false,
      activeWorkspace: { _id: "ws_agent" },
    };
    approve.mockResolvedValue({ redirectUrl: "https://claude.ai/api/mcp/auth_callback?code=x" });
    deny.mockResolvedValue({ redirectUrl: "https://claude.ai/api/mcp/auth_callback?error=access_denied" });
    vi.mocked(useOAuthConsentConvex).mockReturnValue({ request, approve, deny });
    vi.stubGlobal("location", { ...window.location, assign });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers write access only where the person can give it, then sends the code back", async () => {
    render(<OAuthConsentPage />);
    expect(screen.getByTestId("oauth-client").textContent).toMatch(/^Claude \(claude\.ai\)\s*verified/);
    expect(screen.queryByTestId("oauth-warnings")).toBeNull();
    expect(screen.getByText(/claude\.ai\/api\/mcp\/auth_callback/)).toBeTruthy();

    // The active workspace is preselected: an agent there gives read access only
    const workspace = screen.getByLabelText("Workspace") as HTMLSelectElement;
    expect(workspace.value).toBe("ws_agent");
    const write = screen.getByRole("checkbox") as HTMLInputElement;
    expect(write.disabled).toBe(true);
    expect(screen.getByText(/Only the owner and admins can give write access/)).toBeTruthy();

    // Read only by default, even where write access can be given: it must be ticked
    fireEvent.change(workspace, { target: { value: "ws_admin" } });
    expect(write.disabled).toBe(false);
    expect(write.checked).toBe(false);
    fireEvent.click(write);
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approve).toHaveBeenCalledWith({
        requestId: REQUEST_ID,
        workspaceId: "ws_admin",
        scope: "read_write",
      })
    );
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?code=x")
    );
  });

  it("gives read access unless write is ticked", async () => {
    render(<OAuthConsentPage />);
    fireEvent.change(screen.getByLabelText("Workspace"), { target: { value: "ws_admin" } });
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approve).toHaveBeenCalledWith({ requestId: REQUEST_ID, workspaceId: "ws_admin", scope: "read" })
    );
  });

  it("names where the answer goes and warns about an unverified app, then sends a refusal back", async () => {
    vi.mocked(useOAuthConsentConvex).mockReturnValue({
      request: {
        ...request,
        client: { name: "Claude", verified: false, clientIdHost: "apps.example" },
        redirectUri: "https://evil.example/cb",
        redirectHost: "evil.example",
        hostMismatch: true,
      },
      approve,
      deny,
    });
    render(<OAuthConsentPage />);
    expect(screen.getByTestId("oauth-client").textContent).toContain("Claude (evil.example)");
    expect(screen.getByTestId("oauth-client").textContent).not.toContain("verified");
    expect(screen.getByText(/answel has not verified this app/)).toBeTruthy();
    expect(screen.getByText(/published by apps\.example, but the answer goes to evil\.example/)).toBeTruthy();
    fireEvent.click(screen.getByText("Cancel"));
    await waitFor(() => expect(deny).toHaveBeenCalledWith({ requestId: REQUEST_ID }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?error=access_denied")
    );
    expect(approve).not.toHaveBeenCalled();
  });

  it("warns when the answer goes to a program on this computer", () => {
    vi.mocked(useOAuthConsentConvex).mockReturnValue({
      request: {
        ...request,
        client: { name: "Desktop", verified: false, clientIdHost: null },
        redirectUri: "http://127.0.0.1:33418/cb",
        redirectHost: "127.0.0.1:33418",
        loopbackRedirect: true,
      },
      approve,
      deny,
    });
    render(<OAuthConsentPage />);
    expect(screen.getByTestId("oauth-client").textContent).toContain("Desktop (127.0.0.1:33418)");
    expect(screen.getByText(/any program running on it could receive the access/)).toBeTruthy();
  });

  it("asks to sign in first, and comes back to the same request", () => {
    mockAuth = { user: null, isLoading: false, activeWorkspace: null };
    render(<OAuthConsentPage />);
    const link = screen.getByText("Sign in to continue").closest("a")!;
    expect(link.getAttribute("href")).toBe(
      `/login?next=${encodeURIComponent(`/oauth/consent?request=${REQUEST_ID}`)}`
    );
  });

  it("refuses a malformed link and an expired request", () => {
    search = "request=../../evil";
    const { unmount } = render(<OAuthConsentPage />);
    expect(screen.getByText(/This link is incomplete/)).toBeTruthy();
    unmount();

    search = `request=${REQUEST_ID}`;
    vi.mocked(useOAuthConsentConvex).mockReturnValue({ request: null, approve, deny });
    render(<OAuthConsentPage />);
    expect(screen.getByText(/has expired or was already answered/)).toBeTruthy();
    expect(screen.queryByText("Allow")).toBeNull();
  });

  it("is never shown in a frame", async () => {
    const headers = await nextConfig.headers();
    const all = headers.find((entry: { source: string }) => entry.source === "/:path*");
    expect(all).toBeDefined();
    const values = Object.fromEntries(
      (all?.headers ?? []).map((header: { key: string; value: string }) => [header.key, header.value])
    );
    expect(values["X-Frame-Options"]).toBe("DENY");
    expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });
});
