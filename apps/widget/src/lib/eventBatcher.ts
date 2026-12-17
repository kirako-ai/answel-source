/**
 * Groups the widget's page views and tracked events into batches (#148).
 *
 * Events wait in a queue kept in sessionStorage, so the events of one page survive
 * a full navigation to the next page. The queue is sent every `intervalMs`, when it
 * reaches `maxItems`, and when the page is hidden or left (`flush({ unload: true })`,
 * with navigator.sendBeacon). Batches go to the backend HTTP route
 * `/api/widget/events`, which takes a text/plain body: no CORS preflight, no
 * WebSocket, and no refetch of the widget's queries. When that route's address
 * cannot be derived from the Convex URL (self-hosted backend), batches go through
 * the `events:trackBatch` mutation instead.
 */

export type BatchedEventType = "event" | "page_view" | "session_start" | "session_end";

export type BatchedEventProperties = Record<
  string,
  string | number | boolean | null | Array<string | number>
>;

export interface BatchedEvent {
  type: BatchedEventType;
  name?: string;
  url?: string;
  properties?: BatchedEventProperties;
}

interface QueuedEvent extends BatchedEvent {
  at: number;
}

export interface EventBatchSession {
  workspaceId: string;
  sessionToken: string;
  sessionId: string;
}

export type EventBatchPayload = {
  workspaceId: string;
  sessionToken: string;
  sessionId: string;
  items: Array<BatchedEvent & { ageMs: number }>;
};

export interface EventBatcherOptions {
  /** URL of the backend route, or null to send through `sendWithMutation`. */
  endpoint: string | null;
  sendWithMutation: (payload: EventBatchPayload) => Promise<unknown>;
  getSession: () => EventBatchSession | null;
  storage?: Storage | null;
  intervalMs?: number;
  now?: () => number;
}

export const EVENT_QUEUE_STORAGE_KEY = "answel_event_queue";
export const EVENT_BATCH_INTERVAL_MS = 10_000;
/** Same limit as MAX_EVENT_BATCH_ITEMS in packages/convex/convex/events.ts. */
export const EVENT_BATCH_MAX_ITEMS = 50;
const MAX_QUEUED_EVENTS = 200;
/** Events older than this when the queue is read back are dropped. */
const MAX_QUEUED_EVENT_AGE_MS = 30 * 60 * 1000;

/**
 * The build-time public API URL (`VITE_ANSWEL_PUBLIC_API_URL`, e.g. `https://api.answel.com`),
 * only for the backend it fronts (`VITE_ANSWEL_PUBLIC_API_BACKEND_URL`). The CDN widget can be
 * embedded with any backend address: another backend keeps its own HTTP routes.
 */
function buildTimePublicApiUrlFor(convexUrl: string | undefined): string | undefined {
  const publicApiUrl = import.meta.env.VITE_ANSWEL_PUBLIC_API_URL;
  const backendUrl = import.meta.env.VITE_ANSWEL_PUBLIC_API_BACKEND_URL;
  if (!publicApiUrl || !backendUrl || !convexUrl) return undefined;
  try {
    return new URL(convexUrl).origin === new URL(backendUrl).origin ? publicApiUrl : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves the `/api/widget/events` HTTP endpoint.
 * Prefers `publicApiUrl` (by default the build-time public API URL, when `convexUrl` is the
 * backend it fronts) when set to a valid HTTPS URL; otherwise maps
 * `https://x.convex.cloud` to `https://x.convex.site`.
 */
export function eventBatchEndpoint(
  convexUrl: string | undefined,
  publicApiUrl: string | undefined = buildTimePublicApiUrlFor(convexUrl)
): string | null {
  if (!convexUrl) return null;
  let parsedConvexUrl: URL;
  try {
    parsedConvexUrl = new URL(convexUrl);
  } catch {
    return null;
  }

  const trimmedPublicApiUrl = publicApiUrl?.trim();
  if (trimmedPublicApiUrl) {
    try {
      const url = new URL(trimmedPublicApiUrl);
      if (url.protocol === "https:") {
        url.pathname = "/api/widget/events";
        url.search = "";
        url.hash = "";
        return url.toString();
      }
    } catch {
      // Fall back to deriving from convexUrl when the override is not a valid URL.
    }
  }

  if (!parsedConvexUrl.hostname.endsWith(".convex.cloud")) {
    return null;
  }
  parsedConvexUrl.hostname = parsedConvexUrl.hostname.replace(/\.convex\.cloud$/, ".convex.site");
  parsedConvexUrl.pathname = "/api/widget/events";
  parsedConvexUrl.search = "";
  parsedConvexUrl.hash = "";
  return parsedConvexUrl.toString();
}

function readQueue(storage: Storage | null, now: number): QueuedEvent[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(EVENT_QUEUE_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedEvent =>
        !!item &&
        typeof item === "object" &&
        typeof (item as QueuedEvent).type === "string" &&
        typeof (item as QueuedEvent).at === "number" &&
        now - (item as QueuedEvent).at <= MAX_QUEUED_EVENT_AGE_MS
    );
  } catch {
    return [];
  }
}

export function createEventBatcher(options: EventBatcherOptions) {
  const storage = options.storage ?? null;
  const now = options.now ?? Date.now;
  const intervalMs = options.intervalMs ?? EVENT_BATCH_INTERVAL_MS;
  let queue = readQueue(storage, now());
  let timer: ReturnType<typeof setInterval> | null = null;

  const persist = () => {
    if (!storage) return;
    try {
      if (queue.length === 0) {
        storage.removeItem(EVENT_QUEUE_STORAGE_KEY);
      } else {
        storage.setItem(EVENT_QUEUE_STORAGE_KEY, JSON.stringify(queue));
      }
    } catch {
      // Storage full or blocked: the queue still lives in memory for this page.
    }
  };

  const requeue = (items: QueuedEvent[]) => {
    queue = [...items, ...queue].slice(-MAX_QUEUED_EVENTS);
    persist();
  };

  const flush = ({ unload = false }: { unload?: boolean } = {}) => {
    const session = options.getSession();
    if (!session || queue.length === 0) return;

    while (queue.length > 0) {
      const sent = queue.slice(0, EVENT_BATCH_MAX_ITEMS);
      queue = queue.slice(sent.length);
      persist();

      const sentAt = now();
      const payload: EventBatchPayload = {
        ...session,
        items: sent.map(({ at, ...item }) => ({ ...item, ageMs: Math.max(0, sentAt - at) })),
      };

      if (!options.endpoint) {
        options.sendWithMutation(payload).catch(console.error);
        continue;
      }

      const body = JSON.stringify(payload);
      if (unload && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const queued = navigator.sendBeacon(
          options.endpoint,
          new Blob([body], { type: "text/plain;charset=UTF-8" })
        );
        if (!queued) {
          // Kept for the next page of the same tab.
          requeue(sent);
          return;
        }
        continue;
      }

      fetch(options.endpoint, {
        method: "POST",
        body,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        mode: "no-cors",
        keepalive: true,
      }).catch(() => requeue(sent));
    }
  };

  return {
    enqueue(event: BatchedEvent) {
      queue = [...queue, { ...event, at: now() }].slice(-MAX_QUEUED_EVENTS);
      persist();
      if (queue.length >= EVENT_BATCH_MAX_ITEMS) {
        flush();
      }
    },
    flush,
    start() {
      if (timer === null) {
        timer = setInterval(() => flush(), intervalMs);
      }
    },
    stop() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    },
    size() {
      return queue.length;
    },
  };
}

export type EventBatcher = ReturnType<typeof createEventBatcher>;
