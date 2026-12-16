import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexHttpClient } from "convex/browser";
import { getFunctionName, type FunctionReference } from "convex/server";

/**
 * On-demand real-time connection (#43).
 *
 * Every open WebSocket counts as a Convex session, and the plan caps concurrent sessions. The
 * widget loads on every page of every customer site, so it must not open one per page view.
 * Until something asks for real time (the visitor opens the messenger, or has a conversation
 * going), queries are fetched once over HTTP and refetched after each write of the visitor;
 * mutations and actions go over HTTP too. `ConvexReactClient` only connects on its first
 * subscription, mutation or action, so it stays idle meanwhile. When the last demand is
 * released, the connection is closed after `REALTIME_IDLE_CLOSE_MS`.
 */

export const REALTIME_IDLE_CLOSE_MS = 2 * 60 * 1000;

type QueryRef = FunctionReference<"query", "public">;

type HttpQueryEntry = {
  ref: QueryRef;
  args: Record<string, unknown>;
  value: unknown;
  error: unknown;
  settled: boolean;
  // Incremented each time a request settles: the snapshot read by useSyncExternalStore
  version: number;
  stale: boolean;
  inflight: boolean;
  mounted: number;
  listeners: Set<() => void>;
};

export function queryKey(ref: QueryRef, args: Record<string, unknown>): string {
  return `${getFunctionName(ref)}:${JSON.stringify(args)}`;
}

/** One-shot HTTP query results, shared by every component that reads the same query. */
export class HttpQueryStore {
  private entries = new Map<string, HttpQueryEntry>();
  private generation = 0;

  constructor(private readonly http: Pick<ConvexHttpClient, "query">) {}

  private entry(ref: QueryRef, args: Record<string, unknown>): HttpQueryEntry {
    const key = queryKey(ref, args);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        ref,
        args,
        value: undefined,
        error: undefined,
        settled: false,
        version: 0,
        stale: true,
        inflight: false,
        mounted: 0,
        listeners: new Set(),
      };
      this.entries.set(key, entry);
    }
    return entry;
  }

  read(ref: QueryRef, args: Record<string, unknown>): HttpQueryEntry {
    return this.entry(ref, args);
  }

  subscribe(ref: QueryRef, args: Record<string, unknown>, listener: () => void): () => void {
    const entry = this.entry(ref, args);
    entry.listeners.add(listener);
    entry.mounted += 1;
    return () => {
      entry.listeners.delete(listener);
      entry.mounted -= 1;
    };
  }

  /** Fetch the query if it has no fresh result yet. */
  ensure(ref: QueryRef, args: Record<string, unknown>): void {
    const entry = this.entry(ref, args);
    if (entry.stale && !entry.inflight) {
      this.fetch(entry);
    }
  }

  /** The data may have changed: refetch what is on screen, mark the rest as stale. */
  invalidateAll(): void {
    this.generation += 1;
    for (const entry of this.entries.values()) {
      entry.stale = true;
      // An entry already in flight is fetched again when its request settles
      if (entry.mounted > 0 && !entry.inflight) {
        this.fetch(entry);
      }
    }
  }

  private fetch(entry: HttpQueryEntry): void {
    entry.inflight = true;
    entry.stale = false;
    const generation = this.generation;
    this.http
      .query(entry.ref, entry.args)
      .then(
        (value) => {
          entry.value = value;
          entry.error = undefined;
        },
        (error: unknown) => {
          entry.error = error;
        }
      )
      .finally(() => {
        entry.settled = true;
        entry.version += 1;
        entry.inflight = false;
        // A write happened during the request: its result may already be outdated
        if (generation !== this.generation && entry.mounted > 0) {
          this.fetch(entry);
        }
        for (const listener of entry.listeners) {
          listener();
        }
      });
  }
}

export type WidgetTransport = {
  queries: HttpQueryStore;
  /** Run a mutation or an action over HTTP, then refetch the queries on screen. */
  runOverHttp: (
    kind: "mutation" | "action",
    ref: FunctionReference<"mutation" | "action", "public">,
    args: Record<string, unknown>
  ) => Promise<unknown>;
  /** Whether hooks currently go through the real-time connection, read at call time. */
  isRealtime: () => boolean;
  /** Ask for the real-time connection. Returns the release function. */
  demandRealtime: () => () => void;
};

// Stable for the life of the widget, so that mutation functions keep their identity
const WidgetTransportContext = createContext<WidgetTransport | null>(null);
const WidgetRealtimeContext = createContext(true);

/**
 * `null` outside `WidgetConvexProvider` (component tests render with a mocked `convex/react`):
 * hooks then behave as plain Convex hooks.
 */
export function useWidgetTransport(): WidgetTransport | null {
  return useContext(WidgetTransportContext);
}

/** Whether queries go through the real-time connection now. Always true outside the provider. */
export function useWidgetRealtime(): boolean {
  return useContext(WidgetRealtimeContext);
}

export function WidgetConvexProvider({
  convexUrl,
  children,
}: {
  convexUrl: string;
  children: ReactNode;
}) {
  const http = useMemo(() => new ConvexHttpClient(convexUrl), [convexUrl]);
  const queries = useMemo(() => new HttpQueryStore(http), [http]);
  // Lazy: no WebSocket until the first subscription, mutation or action goes through it
  const [client, setClient] = useState(() => new ConvexReactClient(convexUrl));
  const [realtime, setRealtime] = useState(false);
  const realtimeRef = useRef(false);
  const demands = useRef(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const demandRealtime = useCallback(() => {
    demands.current += 1;
    cancelClose();
    if (!realtimeRef.current) {
      realtimeRef.current = true;
      setRealtime(true);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      demands.current -= 1;
      if (demands.current > 0) return;
      cancelClose();
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null;
        if (demands.current > 0 || !realtimeRef.current) return;
        // Back to HTTP: hooks stop subscribing and a fresh idle client replaces the
        // connected one, which the effect below closes
        realtimeRef.current = false;
        setRealtime(false);
        setClient(new ConvexReactClient(convexUrl));
        queries.invalidateAll();
      }, REALTIME_IDLE_CLOSE_MS);
    };
  }, [convexUrl, queries]);

  // Close a client once it is replaced or the widget unmounts. The close is deferred so that
  // StrictMode's simulated unmount and remount does not close the client in use.
  const mountedClient = useRef<ConvexReactClient | null>(null);
  useEffect(() => {
    mountedClient.current = client;
    return () => {
      mountedClient.current = null;
      setTimeout(() => {
        if (mountedClient.current !== client) {
          void client.close();
        }
      }, 0);
    };
  }, [client]);

  useEffect(() => cancelClose, []);

  const transport = useMemo<WidgetTransport>(
    () => ({
      queries,
      runOverHttp: async (kind, ref, args) => {
        if (kind === "mutation") {
          // A mutation that throws is rolled back: nothing changed, so nothing to refetch.
          // Refetching after a refusal fed the boot retry loop of #469.
          const result = await http.mutation(ref as FunctionReference<"mutation", "public">, args);
          queries.invalidateAll();
          return result;
        }
        try {
          return await http.action(ref as FunctionReference<"action", "public">, args);
        } finally {
          // An action may have written before it failed
          queries.invalidateAll();
        }
      },
      isRealtime: () => realtimeRef.current,
      demandRealtime,
    }),
    [http, queries, demandRealtime]
  );

  return (
    <WidgetTransportContext.Provider value={transport}>
      <WidgetRealtimeContext.Provider value={realtime}>
        <ConvexProvider client={client}>{children}</ConvexProvider>
      </WidgetRealtimeContext.Provider>
    </WidgetTransportContext.Provider>
  );
}

/** Keep the real-time connection open while `active` is true (released after idle time). */
export function useRealtimeDemand(active: boolean): void {
  const transport = useWidgetTransport();
  const demandRealtime = transport?.demandRealtime;
  useEffect(() => {
    if (!active || !demandRealtime) return;
    return demandRealtime();
  }, [active, demandRealtime]);
}
