import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigationState = vi.hoisted(() => ({
  pathname: "/inbox",
  search: "",
}));

const authState = vi.hoisted(() => ({
  token: "session-token" as string | null,
  auth: {
    user: { _id: "user_1" },
    activeWorkspace: { _id: "ws_1" },
    needsWorkspaceSelection: false,
  } as {
    user: { _id: string } | null;
    activeWorkspace: { _id: string } | null;
    needsWorkspaceSelection: boolean;
  } | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationState.pathname,
  useSearchParams: () => new URLSearchParams(navigationState.search),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthToken: () => authState.token,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => authState.auth,
}));

import { SupportWidget, isSupportWidgetExcludedRoute } from "./SupportWidget";

describe("isSupportWidgetExcludedRoute", () => {
  it("allows core authenticated app routes", () => {
    expect(isSupportWidgetExcludedRoute("/inbox")).toBe(false);
    expect(isSupportWidgetExcludedRoute("/contacts/123")).toBe(false);
    expect(isSupportWidgetExcludedRoute("/tickets")).toBe(false);
    expect(isSupportWidgetExcludedRoute("/settings", "section=workspace")).toBe(false);
    expect(isSupportWidgetExcludedRoute("/settings", "", "#security")).toBe(false);
  });

  it("excludes onboarding, billing/payment, preview, help center, auth, and root redirect routes", () => {
    expect(isSupportWidgetExcludedRoute("/")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/onboarding")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/onboarding/step")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/settings", "section=billing")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/settings", "", "#billing")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/settings", "checkout=success&session_id=cs_1")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/settings", "pack=success&session_id=cs_2")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/widget-preview")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/widget-demo")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/hc/acme")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/help")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/login")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/signup")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/invite/accept")).toBe(true);
    expect(isSupportWidgetExcludedRoute("/oauth/consent")).toBe(true);
  });
});

describe("SupportWidget", () => {
  const widgetApi = {
    init: vi.fn(),
    identify: vi.fn(),
    destroy: vi.fn(),
  };

  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    navigationState.pathname = "/inbox";
    navigationState.search = "";
    window.location.hash = "";
    authState.token = "session-token";
    authState.auth = {
      user: { _id: "user_1" },
      activeWorkspace: { _id: "ws_1" },
      needsWorkspaceSelection: false,
    };
    widgetApi.init.mockReset();
    widgetApi.identify.mockReset();
    widgetApi.destroy.mockReset();
    (window as unknown as { AnswelWidget?: typeof widgetApi }).AnswelWidget = widgetApi;
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        convexUrl: "https://backend.example.convex.cloud",
        workspaceId: "support_ws",
        user: {
          userId: "user_1",
          email: "jane@example.com",
          name: "Jane",
          userHash: "hash_1",
          customAttributes: {
            signedUpAt: "2026-12-16",
            workspace: "Acme",
            workspaceId: "ws_1",
            plan: "trial",
            subscriptionStatus: "trialing",
            memberCount: 3,
            role: "owner",
          },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete (window as unknown as { AnswelWidget?: typeof widgetApi }).AnswelWidget;
    delete document.documentElement.dataset.supportWidget;
    document.documentElement.style.removeProperty("--answel-support-banner-offset");
    document.body.style.removeProperty("padding-top");
    vi.unstubAllGlobals();
  });

  it("initializes with verified identity, persists across page navigation, and updates attributes on workspace switch", async () => {
    const { rerender, unmount } = render(<SupportWidget />);

    await waitFor(() => expect(widgetApi.init).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/support-identity",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer session-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ workspaceId: "ws_1" }),
      })
    );
    expect(widgetApi.init).toHaveBeenCalledWith(
      expect.objectContaining({
        convexUrl: "https://backend.example.convex.cloud",
        workspaceId: "support_ws",
        trackPageViews: true,
        user: expect.objectContaining({
          userId: "user_1",
          userHash: "hash_1",
        }),
      })
    );
    expect(document.documentElement.dataset.supportWidget).toBe("active");

    // Navigating between allowed app pages keeps the widget alive without re-fetching or destroying.
    navigationState.pathname = "/contacts";
    rerender(<SupportWidget />);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(widgetApi.destroy).not.toHaveBeenCalled();

    // Switching workspace updates attributes via identify() without destroying the widget.
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        convexUrl: "https://backend.example.convex.cloud",
        workspaceId: "support_ws",
        user: {
          userId: "user_1",
          userHash: "hash_1",
          customAttributes: {
            workspace: "Beta",
            workspaceId: "ws_2",
            plan: "standard",
            subscriptionStatus: "active",
            role: "agent",
          },
        },
      }),
    });
    authState.auth = {
      user: { _id: "user_1" },
      activeWorkspace: { _id: "ws_2" },
      needsWorkspaceSelection: false,
    };
    rerender(<SupportWidget />);

    await waitFor(() => expect(widgetApi.identify).toHaveBeenCalledTimes(1));
    expect(widgetApi.identify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_1",
        userHash: "hash_1",
        customAttributes: expect.objectContaining({
          workspace: "Beta",
          workspaceId: "ws_2",
          plan: "standard",
          subscriptionStatus: "active",
          role: "agent",
        }),
      })
    );
    expect(widgetApi.destroy).not.toHaveBeenCalled();

    unmount();
    expect(widgetApi.destroy).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.supportWidget).toBeUndefined();
  });

  it("tears down when entering onboarding or billing and never loads on excluded pages", async () => {
    const { rerender } = render(<SupportWidget />);
    await waitFor(() => expect(widgetApi.init).toHaveBeenCalledTimes(1));

    navigationState.pathname = "/onboarding";
    rerender(<SupportWidget />);
    expect(widgetApi.destroy).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.supportWidget).toBeUndefined();

    navigationState.pathname = "/settings";
    navigationState.search = "section=billing";
    rerender(<SupportWidget />);
    expect(widgetApi.init).toHaveBeenCalledTimes(1);
  });

  it("does nothing when /api/support-identity returns 404 (not configured)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    render(<SupportWidget />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(widgetApi.init).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.supportWidget).toBeUndefined();
  });

  it("mirrors outbound banner body padding into --answel-support-banner-offset", async () => {
    const { unmount } = render(<SupportWidget />);
    await waitFor(() => expect(widgetApi.init).toHaveBeenCalledTimes(1));

    document.body.style.setProperty("padding-top", "48px", "important");
    await waitFor(() =>
      expect(document.documentElement.style.getPropertyValue("--answel-support-banner-offset")).toBe(
        "48px"
      )
    );

    unmount();
    expect(document.documentElement.style.getPropertyValue("--answel-support-banner-offset")).toBe(
      ""
    );
  });
});
