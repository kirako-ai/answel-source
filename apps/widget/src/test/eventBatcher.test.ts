import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEventBatcher,
  EVENT_QUEUE_STORAGE_KEY,
  eventBatchEndpoint,
  type EventBatchSession,
} from "../lib/eventBatcher";

const ENDPOINT = "https://happy-otter-123.convex.site/api/widget/events";
const SESSION: EventBatchSession = {
  workspaceId: "ws_1",
  sessionToken: "wst_token",
  sessionId: "session-1",
};

describe("eventBatchEndpoint", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("maps a Convex Cloud URL to its HTTP routes when no public API URL is set", () => {
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud")).toBe(ENDPOINT);
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud/")).toBe(ENDPOINT);
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud", "")).toBe(ENDPOINT);
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud", "   ")).toBe(ENDPOINT);
  });

  it("uses the configured public API URL when provided explicitly or via VITE_ANSWEL_PUBLIC_API_URL", () => {
    expect(
      eventBatchEndpoint("https://happy-otter-123.convex.cloud", "https://api.answel.com")
    ).toBe("https://api.answel.com/api/widget/events");
    expect(
      eventBatchEndpoint("https://happy-otter-123.convex.cloud", "https://api.answel.com/")
    ).toBe("https://api.answel.com/api/widget/events");
    expect(
      eventBatchEndpoint("https://convex.example.com", "https://api.example.com/v1?ignored=1")
    ).toBe("https://api.example.com/api/widget/events");

    vi.stubEnv("VITE_ANSWEL_PUBLIC_API_URL", "https://api.answel.com");
    vi.stubEnv("VITE_ANSWEL_PUBLIC_API_BACKEND_URL", "https://happy-otter-123.convex.cloud");
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud")).toBe(
      "https://api.answel.com/api/widget/events"
    );
  });

  it("keeps another backend's own HTTP routes when the build has a public API URL", () => {
    vi.stubEnv("VITE_ANSWEL_PUBLIC_API_URL", "https://api.answel.com");
    vi.stubEnv("VITE_ANSWEL_PUBLIC_API_BACKEND_URL", "https://happy-otter-123.convex.cloud");
    expect(eventBatchEndpoint("https://other-deer-456.convex.cloud")).toBe(
      "https://other-deer-456.convex.site/api/widget/events"
    );
    expect(eventBatchEndpoint("https://convex.example.com")).toBeNull();

    vi.stubEnv("VITE_ANSWEL_PUBLIC_API_BACKEND_URL", "");
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud")).toBe(ENDPOINT);
  });

  it("falls back to .convex.site when the public API URL is invalid or not HTTPS", () => {
    expect(
      eventBatchEndpoint("https://happy-otter-123.convex.cloud", "http://api.answel.com")
    ).toBe(ENDPOINT);
    expect(eventBatchEndpoint("https://happy-otter-123.convex.cloud", "not a url")).toBe(ENDPOINT);
  });

  it("has no route for a self-hosted backend without a public API URL, or invalid convexUrl", () => {
    expect(eventBatchEndpoint("https://convex.example.com")).toBeNull();
    expect(eventBatchEndpoint(undefined)).toBeNull();
    expect(eventBatchEndpoint(undefined, "https://api.answel.com")).toBeNull();
    expect(eventBatchEndpoint("not a url")).toBeNull();
    expect(eventBatchEndpoint("not a url", "https://api.answel.com")).toBeNull();
  });
});

describe("createEventBatcher", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let now: number;

  beforeEach(() => {
    vi.useFakeTimers();
    now = 1_000_000;
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function makeBatcher(overrides: Partial<Parameters<typeof createEventBatcher>[0]> = {}) {
    return createEventBatcher({
      endpoint: ENDPOINT,
      sendWithMutation: vi.fn().mockResolvedValue({ accepted: 0 }),
      getSession: () => SESSION,
      storage: window.sessionStorage,
      now: () => now,
      ...overrides,
    });
  }

  function sentBodies() {
    return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
  }

  it("sends the page views of several navigations in one call", () => {
    const batcher = makeBatcher();
    batcher.start();
    batcher.enqueue({ type: "session_start", url: "https://acme.test/" });
    batcher.enqueue({ type: "page_view", url: "https://acme.test/" });
    now += 3_000;
    batcher.enqueue({ type: "page_view", url: "https://acme.test/pricing" });
    now += 3_000;
    batcher.enqueue({ type: "event", name: "signup_clicked", url: "https://acme.test/pricing" });

    expect(fetchMock).not.toHaveBeenCalled();
    now += 4_000;
    vi.advanceTimersByTime(10_000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(ENDPOINT);
    expect(init).toMatchObject({ method: "POST", mode: "no-cors", keepalive: true });
    expect((init as RequestInit).headers).toEqual({ "Content-Type": "text/plain;charset=UTF-8" });
    expect(sentBodies()[0]).toEqual({
      ...SESSION,
      items: [
        { type: "session_start", url: "https://acme.test/", ageMs: 10_000 },
        { type: "page_view", url: "https://acme.test/", ageMs: 10_000 },
        { type: "page_view", url: "https://acme.test/pricing", ageMs: 7_000 },
        { type: "event", name: "signup_clicked", url: "https://acme.test/pricing", ageMs: 4_000 },
      ],
    });
    expect(window.sessionStorage.getItem(EVENT_QUEUE_STORAGE_KEY)).toBeNull();
    batcher.stop();
  });

  it("waits for the widget session before sending", () => {
    let session: EventBatchSession | null = null;
    const batcher = makeBatcher({ getSession: () => session });
    batcher.start();
    batcher.enqueue({ type: "page_view", url: "https://acme.test/" });
    vi.advanceTimersByTime(10_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(batcher.size()).toBe(1);

    session = SESSION;
    vi.advanceTimersByTime(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    batcher.stop();
  });

  it("keeps the queue across a full page load", () => {
    makeBatcher().enqueue({ type: "page_view", url: "https://acme.test/" });

    const nextPage = makeBatcher();
    nextPage.enqueue({ type: "page_view", url: "https://acme.test/docs" });
    nextPage.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBodies()[0].items.map((item: { url: string }) => item.url)).toEqual([
      "https://acme.test/",
      "https://acme.test/docs",
    ]);
  });

  it("uses sendBeacon when the page is left, and keeps the events if it refuses", () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon });
    const batcher = makeBatcher();
    batcher.enqueue({ type: "session_end", url: "https://acme.test/", properties: { maxScrollDepth: 50 } });
    batcher.flush({ unload: true });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, blob] = sendBeacon.mock.calls[0];
    expect(url).toBe(ENDPOINT);
    expect((blob as Blob).type).toBe("text/plain;charset=utf-8");
    expect(batcher.size()).toBe(0);

    sendBeacon.mockReturnValue(false);
    batcher.enqueue({ type: "page_view", url: "https://acme.test/" });
    batcher.flush({ unload: true });
    expect(batcher.size()).toBe(1);
    expect(window.sessionStorage.getItem(EVENT_QUEUE_STORAGE_KEY)).toContain("page_view");
  });

  it("splits a long queue into batches of 50", () => {
    const batcher = makeBatcher({ getSession: () => null });
    for (let i = 0; i < 120; i += 1) {
      batcher.enqueue({ type: "event", name: `e${i}` });
    }
    expect(fetchMock).not.toHaveBeenCalled();

    const ready = makeBatcher();
    ready.flush();
    expect(sentBodies().map((body) => body.items.length)).toEqual([50, 50, 20]);
  });

  it("goes through the trackBatch mutation without an HTTP route", () => {
    const sendWithMutation = vi.fn().mockResolvedValue({ accepted: 1 });
    const batcher = makeBatcher({ endpoint: null, sendWithMutation });
    batcher.enqueue({ type: "page_view", url: "https://acme.test/" });
    batcher.flush({ unload: true });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendWithMutation).toHaveBeenCalledWith({
      ...SESSION,
      items: [{ type: "page_view", url: "https://acme.test/", ageMs: 0 }],
    });
  });
});
