import { afterEach, describe, expect, it, vi } from "vitest";

/** Widget error reports (#55): only the widget's own errors, never visitor data. */
describe("widget error reporting", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function setUp(dsn: string | undefined) {
    const sent: string[] = [];
    vi.stubGlobal("__ANSWEL_WIDGET_VERSION__", "0.0.0-test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        sent.push(String(init?.body ?? ""));
        return new Response("{}", { status: 200 });
      })
    );
    if (dsn) vi.stubEnv("VITE_ANSWEL_ERRORS_DSN", dsn);
    const reporting = await import("../lib/errorReporting");
    reporting.initWidgetErrorReporting();
    return { sent, reporting };
  }

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  it("sends nothing without a DSN", async () => {
    const { sent, reporting } = await setUp(undefined);
    reporting.reportWidgetError(new Error("boom"));
    await settle();
    expect(sent).toEqual([]);
  });

  it("sends a widget error without the visitor's e-mail", async () => {
    const { sent, reporting } = await setUp("https://key@errors.example.test/1");
    reporting.reportWidgetError(new Error("Could not send for jane.doe@example.com"));
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Could not send for [email]");
    expect(sent[0]).not.toContain("jane.doe");
  });

  it("ignores the host page's own errors", async () => {
    const { sent } = await setUp("https://key@errors.example.test/1");
    const hostError = new Error("host page failure");
    hostError.stack = "Error: host page failure\n    at https://shop.example.com/app.js:1:1";
    window.dispatchEvent(new ErrorEvent("error", { error: hostError }));
    await settle();
    expect(sent).toEqual([]);
  });
});
