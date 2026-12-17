import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetConvexProvider } from "../lib/convex/transport";
import { getPreviewSettings, setPreviewSettings } from "../lib/previewSettings";
import { updatePreviewSettings } from "../main";
import { Widget } from "../Widget";

// #517: the Messenger settings page shows the real widget with the settings being edited.

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

let calls: string[] = [];

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockConvexHttp() {
  return vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { path } = JSON.parse(String(init?.body ?? "{}")) as { path?: string };
    calls.push(String(path));
    const value =
      path === "workspaces:get"
        ? { _id: workspaceId }
        : path === "workspaces:validateOrigin"
          ? // The admin app is not an allowed origin of the workspace
            { valid: false, reason: "Origin not in allowed list" }
          : path === "messengerSettings:getPublicSettings"
            ? { primaryColor: "#111111", launcherBottomSpacing: 20 }
            : null;
    return json({ status: "success", value, logLines: [] });
  });
}

function renderWidget() {
  return render(
    <WidgetConvexProvider convexUrl="https://example.convex.cloud">
      <Widget workspaceId={workspaceId} convexUrl="https://example.convex.cloud" />
    </WidgetConvexProvider>
  );
}

const rootStyle = (property: string) => document.documentElement.style.getPropertyValue(property);

describe("widget settings preview (#517)", () => {
  beforeEach(() => {
    calls = [];
    vi.stubGlobal("fetch", mockConvexHttp());
    vi.stubGlobal("WebSocket", class {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    setPreviewSettings(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens with the previewed settings and starts no visitor session", async () => {
    setPreviewSettings({
      themeMode: "light",
      primaryColor: "#ff5500",
      launcherBottomSpacing: 44,
    });
    const { container } = renderWidget();

    await waitFor(() => expect(calls).toContain("workspaces:validateOrigin"));
    await waitFor(() => expect(container.querySelector(".answel-chat")).not.toBeNull());
    expect(rootStyle("--answel-primary-color")).toBe("#ff5500");
    expect(rootStyle("--answel-launcher-bottom")).toBe("44px");

    act(() => {
      updatePreviewSettings({
        themeMode: "light",
        primaryColor: "#00aa55",
        launcherBottomSpacing: 60,
      });
    });
    expect(rootStyle("--answel-primary-color")).toBe("#00aa55");
    expect(rootStyle("--answel-launcher-bottom")).toBe("60px");

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(calls).not.toContain("widgetSessions:boot");
  });

  it("ignores preview settings outside a preview", () => {
    updatePreviewSettings({ primaryColor: "#00aa55" });
    expect(getPreviewSettings()).toBeNull();
  });
});
