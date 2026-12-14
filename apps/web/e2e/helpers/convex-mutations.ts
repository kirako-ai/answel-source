import type { Page, WebSocket } from "@playwright/test";

type Waiter = {
  functionName: string;
  resolve: (outcome: { success: boolean; error?: string }) => void;
};

// The sync protocol sends "series.js:update" or "series:update" depending on the client.
function normalizeFunctionName(name: string): string {
  return name.replace(/\.js:/, ":");
}

function parseFrame(payload: string | Buffer): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(payload.toString());
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Watches the Convex sync websocket of a page, so a test can wait for the server to
 * acknowledge a mutation when the UI gives no visible confirmation (for example before
 * reloading the page, which would drop a mutation still in flight).
 *
 * Create it before the page navigates: it only sees websockets opened afterwards.
 */
export class ConvexMutationTracker {
  private waiters: Waiter[] = [];

  constructor(page: Page) {
    page.on("websocket", (socket) => this.watch(socket));
  }

  private watch(socket: WebSocket) {
    // Request ids are numbered per connection.
    const inFlight = new Map<number, string>();

    socket.on("framesent", ({ payload }) => {
      const frame = parseFrame(payload);
      if (frame?.type === "Mutation" && typeof frame.requestId === "number") {
        inFlight.set(frame.requestId, normalizeFunctionName(String(frame.udfPath)));
      }
    });

    socket.on("framereceived", ({ payload }) => {
      const frame = parseFrame(payload);
      if (frame?.type !== "MutationResponse" || typeof frame.requestId !== "number") {
        return;
      }
      const functionName = inFlight.get(frame.requestId);
      inFlight.delete(frame.requestId);
      const index = this.waiters.findIndex((waiter) => waiter.functionName === functionName);
      if (index === -1) {
        return;
      }
      const [waiter] = this.waiters.splice(index, 1);
      waiter.resolve({
        success: frame.success === true,
        error: frame.success === true ? undefined : String(frame.result),
      });
    });
  }

  /**
   * Runs `action` and resolves once the server has applied the mutation `functionName`
   * ("module:function") it triggers. Throws if the mutation fails or never completes.
   */
  async run(functionName: string, action: () => Promise<void>, timeoutMs = 15000): Promise<void> {
    const expected = normalizeFunctionName(functionName);
    let timer: NodeJS.Timeout | undefined;
    let waiter: Waiter | undefined;
    const outcome = new Promise<{ success: boolean; error?: string }>((resolve, reject) => {
      waiter = { functionName: expected, resolve };
      this.waiters.push(waiter);
      timer = setTimeout(() => {
        reject(new Error(`Mutation ${expected} was not acknowledged within ${timeoutMs}ms`));
      }, timeoutMs);
    });
    // Awaited below; this only keeps a timeout during `action` from being reported as unhandled.
    outcome.catch(() => undefined);

    try {
      await action();
      const result = await outcome;
      if (!result.success) {
        throw new Error(`Mutation ${expected} failed: ${result.error}`);
      }
    } finally {
      clearTimeout(timer);
      this.waiters = this.waiters.filter((entry) => entry !== waiter);
    }
  }
}
