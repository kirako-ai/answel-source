// Convex prefixes the errors it relays with "[CONVEX <kind>(<function>)]". Those are plain
// server errors (masked as "Server Error" in production) or raw traces: never show them.
const CONVEX_TRACE_PREFIX = "[CONVEX ";

function clean(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The message to show for a caught error: the message of a user-facing ConvexError
 * (`data` is `{ code, message }` or a string), a plain client-side error message,
 * or the fallback. Same rules as `getErrorMessage` in `@answel/web-shared`.
 */
export function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && "data" in error) {
    const data = (error as Error & { data: unknown }).data;
    const message =
      typeof data === "string"
        ? clean(data)
        : data && typeof data === "object"
          ? clean((data as { message?: unknown }).message)
          : null;
    return message ?? fallbackMessage;
  }
  const message = error instanceof Error ? clean(error.message) : clean(error);
  if (!message || message.startsWith(CONVEX_TRACE_PREFIX)) {
    return fallbackMessage;
  }
  return message;
}
