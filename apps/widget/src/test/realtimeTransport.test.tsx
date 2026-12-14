import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useWidgetMutation,
  useWidgetQuery,
  widgetMutationRef,
  widgetQueryRef,
} from "../lib/convex/hooks";
import {
  HttpQueryStore,
  REALTIME_IDLE_CLOSE_MS,
  WidgetConvexProvider,
  useRealtimeDemand,
} from "../lib/convex/transport";

const countQueryRef = widgetQueryRef<{ visitorId: string }, number>("test:count");
const bumpMutationRef = widgetMutationRef<{ visitorId: string }, null>("test:bump");

let serverCount = 0;
let httpCalls: string[] = [];
let sockets = 0;

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  constructor() {
    sockets += 1;
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  addEventListener() {}
  removeEventListener() {}
}

function mockConvexHttp() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}")) as { path?: string };
    httpCalls.push(`${url.split("/api/")[1]}:${body.path}`);
    if (body.path === "test:bump") {
      serverCount += 1;
    }
    const value = body.path === "test:count" ? serverCount : null;
    return new Response(JSON.stringify({ status: "success", value, logLines: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

function Counter({ live }: { live: boolean }) {
  useRealtimeDemand(live);
  const count = useWidgetQuery(countQueryRef, { visitorId: "v1" });
  const bump = useWidgetMutation(bumpMutationRef);
  return (
    <div>
      <span data-testid="count">{count === undefined ? "loading" : count}</span>
      <button onClick={() => void bump({ visitorId: "v1" })}>bump</button>
    </div>
  );
}

describe("on-demand real-time connection (#43)", () => {
  beforeEach(() => {
    serverCount = 0;
    httpCalls = [];
    sockets = 0;
    vi.stubGlobal("fetch", mockConvexHttp());
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reads over HTTP and opens no WebSocket while nothing asks for real time", async () => {
    render(
      <WidgetConvexProvider convexUrl="https://example.convex.cloud">
        <Counter live={false} />
      </WidgetConvexProvider>
    );

    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("0"));

    act(() => screen.getByText("bump").click());
    // The visitor's write goes over HTTP and the query on screen is fetched again
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("1"));

    expect(httpCalls).toContain("mutation:test:bump");
    expect(httpCalls.filter((call) => call === "query:test:count").length).toBeGreaterThanOrEqual(
      2
    );
    expect(sockets).toBe(0);
  });

  it("opens the WebSocket on demand and closes it after the idle delay", async () => {
    const { rerender } = render(
      <WidgetConvexProvider convexUrl="https://example.convex.cloud">
        <Counter live={false} />
      </WidgetConvexProvider>
    );
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("0"));
    expect(sockets).toBe(0);

    rerender(
      <WidgetConvexProvider convexUrl="https://example.convex.cloud">
        <Counter live />
      </WidgetConvexProvider>
    );
    await waitFor(() => expect(sockets).toBe(1));
    // The last HTTP value stays on screen while the subscription starts
    expect(screen.getByTestId("count").textContent).toBe("0");

    vi.useFakeTimers();
    rerender(
      <WidgetConvexProvider convexUrl="https://example.convex.cloud">
        <Counter live={false} />
      </WidgetConvexProvider>
    );
    const callsBeforeClose = httpCalls.length;
    await act(async () => {
      vi.advanceTimersByTime(REALTIME_IDLE_CLOSE_MS + 10);
    });
    // Back on HTTP: the query on screen is fetched again
    expect(httpCalls.length).toBeGreaterThan(callsBeforeClose);
  });
});

describe("HttpQueryStore", () => {
  it("refetches when a write happens while a request is in flight", async () => {
    let resolveFirst: (value: number) => void = () => {};
    const query = vi
      .fn()
      .mockImplementationOnce(() => new Promise<number>((resolve) => (resolveFirst = resolve)))
      .mockResolvedValue(2);
    const store = new HttpQueryStore({ query });
    const args = { visitorId: "v1" };
    store.subscribe(countQueryRef, args, () => {});

    store.ensure(countQueryRef, args);
    store.invalidateAll();
    expect(query).toHaveBeenCalledTimes(1);

    resolveFirst(1);
    await waitFor(() => expect(store.read(countQueryRef, args).value).toBe(2));
    expect(query).toHaveBeenCalledTimes(2);
  });
});
