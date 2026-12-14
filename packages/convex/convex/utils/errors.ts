/**
 * Standardized error codes and messages for consistent error handling.
 *
 * Errors meant for the user are thrown as `ConvexError<UserErrorData>`: Convex keeps
 * their data in production, while it replaces the message of a plain `Error` with
 * "Server Error". Keep plain `Error` for internal failures (configuration, broken
 * invariants, third-party payloads) that must stay hidden from clients.
 */
import { ConvexError } from "convex/values";

export const ErrorCodes = {
  // Authentication errors
  NOT_AUTHENTICATED: "NOT_AUTHENTICATED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",

  // Authorization errors
  NOT_AUTHORIZED: "NOT_AUTHORIZED",
  PERMISSION_DENIED: "PERMISSION_DENIED",
  NOT_WORKSPACE_MEMBER: "NOT_WORKSPACE_MEMBER",
  WORKSPACE_READ_ONLY: "WORKSPACE_READ_ONLY",
  ASSIGNEE_CANNOT_REPLY: "ASSIGNEE_CANNOT_REPLY",

  // Resource errors
  NOT_FOUND: "NOT_FOUND",
  ALREADY_EXISTS: "ALREADY_EXISTS",
  CONFLICT: "CONFLICT",

  // Validation errors
  INVALID_INPUT: "INVALID_INPUT",
  MISSING_REQUIRED_FIELD: "MISSING_REQUIRED_FIELD",
  INVALID_FORMAT: "INVALID_FORMAT",

  // Rate limiting
  RATE_LIMITED: "RATE_LIMITED",

  // Server errors
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export const ErrorMessages: Record<ErrorCode, string> = {
  NOT_AUTHENTICATED: "Authentication required",
  SESSION_EXPIRED: "Session has expired, please sign in again",
  INVALID_CREDENTIALS: "Invalid email or password",

  NOT_AUTHORIZED: "Not authorized to perform this action",
  PERMISSION_DENIED: "Permission denied",
  NOT_WORKSPACE_MEMBER: "Not a member of this workspace",
  WORKSPACE_READ_ONLY: "This workspace is read-only until its subscription is active",
  ASSIGNEE_CANNOT_REPLY: "A read-only member cannot be assigned conversations",

  NOT_FOUND: "Resource not found",
  ALREADY_EXISTS: "Resource already exists",
  CONFLICT: "Operation conflicts with existing data",

  INVALID_INPUT: "Invalid input provided",
  MISSING_REQUIRED_FIELD: "Required field is missing",
  INVALID_FORMAT: "Invalid format",

  RATE_LIMITED: "Too many requests, please try again later",

  INTERNAL_ERROR: "An unexpected error occurred",
};

export type UserErrorData = {
  code: ErrorCode;
  message: string;
};

/**
 * Create a user-facing error with code and message
 */
export function createError(code: ErrorCode, customMessage?: string): ConvexError<UserErrorData> {
  const message = customMessage || ErrorMessages[code];
  return new ConvexError({ code, message });
}

/**
 * Read the message of a caught error, including the message of a user-facing ConvexError
 */
export function readErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "string") {
      return data;
    }
    if (data && typeof data === "object" && typeof (data as { message?: unknown }).message === "string") {
      return (data as { message: string }).message;
    }
    return fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

/**
 * Throw a standardized not found error
 */
export function throwNotFound(resourceType: string): never {
  throw createError("NOT_FOUND", `${resourceType} not found`);
}

/**
 * Throw a standardized not authenticated error
 */
export function throwNotAuthenticated(): never {
  throw createError("NOT_AUTHENTICATED");
}

/**
 * Throw a standardized permission denied error
 */
export function throwPermissionDenied(permission?: string): never {
  const message = permission ? `Permission denied: ${permission}` : "Permission denied";
  throw createError("PERMISSION_DENIED", message);
}
