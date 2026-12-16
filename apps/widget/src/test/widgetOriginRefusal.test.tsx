import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetConvexProvider } from "../lib/convex/transport";
import { useWidgetShellValidation } from "../hooks/useWidgetShellValidation";
import { bootRetryDelay, useWidgetSession } from "../hooks/useWidgetSession";

// #469: a refused origin made the widget call widgetSessions:boot ~30 times a second, forever.

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

let calls: string[] = [];
let bootResponse: () => Promise<Response>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockConvexHttp() {
  return vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { path } = JSON.parse(String(init?.body ?? "{}")) as { path?: string };
    calls.push(String(path));
    if (path === "widgetSessions:boot") {
      return await bootResponse();
    }
    // A new object on every read, as over the network
    const value =
      path === "workspaces:get"
        ? { _id: workspaceId }
        : path === "workspaces:validateOrigin"
          ? { valid: false, reason: "Origin not in allowed list" }
          : null;
    return json({ status: "success", value, logLines: [] });
  });
}

function Shell({ userInfo }: { userInfo?: { userId?: string; email?: string } }) {
  const { workspaceValidation } = useWidgetShellValidation(workspaceId);
  const { bootError } = useWidgetSession({
    activeWorkspaceId: workspaceId,
    userInfo,
    workspaceValidation,
    isOpen: false,
  });
  return <span data-testid="boot-error">{bootError?.code ?? "none"}</span>;
}

function renderShell(userInfo?: { userId?: string; email?: string }) {
  const view = (info?: { userId?: string; email?: string }) => (
    <WidgetConvexProvider convexUrl="https://example.convex.cloud">
      <Shell userInfo={info} />
    </WidgetConvexProvider>
  );
  const result = render(view(userInfo));
  return (info?: { userId?: string; email?: string }) => result.rerender(view(info));
}

const refusedOrigin = async () =>
  json(
    {
      status: "error",
      errorMessage: "Origin validation failed: Origin not in allowed list",
      errorData: {
        code: "PERMISSION_DENIED",
        message: "Origin validation failed: Origin not in allowed list",
      },
      logLines: [],
    },
    560
  );

const bootCalls = () => calls.filter((path) => path === "widgetSessions:boot").length;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("widget boot after a refusal (#469)", () => {
  beforeEach(() => {
    calls = [];
    vi.stubGlobal("fetch", mockConvexHttp());
    vi.stubGlobal("WebSocket", class {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stops after a refused origin: one boot, no refetch loop", async () => {
    bootResponse = async () =>
      json(
        {
          status: "error",
          errorMessage: "Origin validation failed: Origin not in allowed list",
          errorData: {
            code: "PERMISSION_DENIED",
            message: "Origin validation failed: Origin not in allowed list",
          },
          logLines: [],
        },
        560
      );

    renderShell();

    await waitFor(() =>
      expect(screen.getByTestId("boot-error").textContent).toBe("PERMISSION_DENIED")
    );
    const callsAfterRefusal = calls.length;
    await wait(500);

    expect(bootCalls()).toBe(1);
    expect(calls.length).toBe(callsAfterRefusal);
  });

  it("does not boot again when identify() passes the same identity in a new object", async () => {
    bootResponse = refusedOrigin;

    const rerender = renderShell({ userId: "u1", email: "a@example.com" });
    await waitFor(() =>
      expect(screen.getByTestId("boot-error").textContent).toBe("PERMISSION_DENIED")
    );
    rerender({ userId: "u1", email: "a@example.com" });
    rerender({ userId: "u1", email: "a@example.com" });
    await wait(300);
    expect(bootCalls()).toBe(1);

    // Another visitor is a new boot
    rerender({ userId: "u2", email: "b@example.com" });
    await waitFor(() => expect(bootCalls()).toBe(2));
  });

  it("retries a transient failure with a growing delay", async () => {
    bootResponse = async () => {
      throw new TypeError("Failed to fetch");
    };

    renderShell();

    await waitFor(() => expect(bootCalls()).toBe(1));
    await wait(500);
    // No retry before the first delay (1 s)
    expect(bootCalls()).toBe(1);
    await waitFor(() => expect(bootCalls()).toBe(2), { timeout: 2_000 });
    expect(screen.getByTestId("boot-error").textContent).toBe("none");
  });

  it("caps the retry delay", () => {
    expect(bootRetryDelay(0)).toBe(1_000);
    expect(bootRetryDelay(1)).toBe(2_000);
    expect(bootRetryDelay(5)).toBe(32_000);
    expect(bootRetryDelay(6)).toBe(60_000);
    expect(bootRetryDelay(20)).toBe(60_000);
  });
});
