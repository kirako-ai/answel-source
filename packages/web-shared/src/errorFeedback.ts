export interface ErrorFeedbackMessage {
  message: string;
  nextAction?: string;
}

export interface NormalizeUnknownErrorOptions {
  fallbackMessage: string;
  nextAction?: string;
}

function sanitizeMessage(message: string | null | undefined): string | null {
  if (!message) {
    return null;
  }
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readObjectMessage(error: unknown): string | null {
  if (!error || typeof error !== "object") {
    return null;
  }
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" ? sanitizeMessage(message) : null;
}

// Convex prefixes the errors it relays with "[CONVEX <kind>(<function>)]". Those are plain
// server errors (masked as "Server Error" in production) or raw traces: never show them.
const CONVEX_TRACE_PREFIX = "[CONVEX ";

function isConvexErrorLike(error: unknown): error is Error & { data: unknown } {
  return error instanceof Error && "data" in error;
}

// A ConvexError thrown by the backend carries `{ code, message }` (or a string) in `data`.
function readConvexErrorData(data: unknown): string | null {
  if (typeof data === "string") {
    return sanitizeMessage(data);
  }
  return readObjectMessage(data);
}

function readUnknownErrorMessage(error: unknown): string | null {
  if (isConvexErrorLike(error)) {
    return readConvexErrorData(error.data);
  }
  const message =
    error instanceof Error
      ? sanitizeMessage(error.message)
      : typeof error === "string"
        ? sanitizeMessage(error)
        : readObjectMessage(error);
  if (message?.startsWith(CONVEX_TRACE_PREFIX)) {
    return null;
  }
  return message;
}

export function normalizeUnknownError(
  error: unknown,
  options: NormalizeUnknownErrorOptions
): ErrorFeedbackMessage {
  const message = readUnknownErrorMessage(error) ?? sanitizeMessage(options.fallbackMessage) ?? "Unexpected error";
  const nextAction = sanitizeMessage(options.nextAction) ?? undefined;
  return {
    message,
    nextAction,
  };
}

/**
 * The message to show for a caught error: the message of a user-facing ConvexError,
 * a plain client-side error message, or the fallback.
 */
export function getErrorMessage(error: unknown, fallbackMessage: string): string {
  return normalizeUnknownError(error, { fallbackMessage }).message;
}

/**
 * The code of a user-facing ConvexError (`{ code, message }`), if any.
 */
export function getErrorCode(error: unknown): string | undefined {
  if (!isConvexErrorLike(error) || !error.data || typeof error.data !== "object") {
    return undefined;
  }
  const code = (error.data as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}
