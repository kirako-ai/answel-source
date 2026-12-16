import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WidgetDemoPage from "./page";

const { useWebQueryMock } = vi.hoisted(() => ({
  useWebQueryMock: vi.fn(),
}));

const WORKSPACE_ID = "wh79s34mctmsmtfq2htt006d218m74cz";
let search = `workspaceId=${WORKSPACE_ID}`;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock("next/script", () => ({
  default: () => null,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuthOptional: () => null,
}));

vi.mock("@/lib/convex/hooks", () => ({
  webQueryRef: (name: string) => name,
  useWebQuery: (ref: string, args: unknown) => useWebQueryMock(ref, args),
}));

describe("WidgetDemoPage origin notice (#452)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    search = `workspaceId=${WORKSPACE_ID}`;
    vi.stubGlobal("location", { ...window.location, origin: "https://app.answel.com" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("explains how to allow the current origin when workspaces:validateOrigin rejects it", () => {
    useWebQueryMock.mockReturnValue({
      valid: false,
      reason: "Origin not in allowed list",
    });

    render(<WidgetDemoPage />);

    expect(useWebQueryMock).toHaveBeenCalledWith("workspaces:validateOrigin", {
      workspaceId: WORKSPACE_ID,
      origin: "https://app.answel.com",
    });

    const notice = screen.getByTestId("origin-blocked-notice");
    expect(notice.textContent).toContain(
      "This workspace only allows its widget on its own sites."
    );
    expect(notice.textContent).toContain("https://app.answel.com");

    const settingsLink = screen.getByRole("link", {
      name: "Settings > Security > Allowed Origins",
    });
    expect(settingsLink.getAttribute("href")).toBe("/settings#allowed-origins");
  });

  it("renders no origin notice when workspaces:validateOrigin allows the page origin", () => {
    useWebQueryMock.mockReturnValue({
      valid: true,
      reason: "Origin allowed",
    });

    render(<WidgetDemoPage />);

    expect(useWebQueryMock).toHaveBeenCalledWith("workspaces:validateOrigin", {
      workspaceId: WORKSPACE_ID,
      origin: "https://app.answel.com",
    });
    expect(screen.queryByTestId("origin-blocked-notice")).toBeNull();
  });

  it("does not show an allowed-origins notice for non-origin validation failures", () => {
    useWebQueryMock.mockReturnValue({
      valid: false,
      reason: "Workspace subscription is inactive",
    });

    render(<WidgetDemoPage />);

    expect(screen.queryByTestId("origin-blocked-notice")).toBeNull();
  });
});
