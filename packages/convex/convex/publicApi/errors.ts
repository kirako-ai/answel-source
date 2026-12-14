// Errors of the public API (#33): `{ "error": { type, code, message, param, requestId } }`.
//
// Inside queries and mutations, errors are thrown as ConvexError, whose data survives the
// call from the HTTP action. The business code throws its usual errors (`createError`,
// `throwNotFound`...); `toApiError` translates them. Errors specific to the API carry their
// HTTP status and code with `apiError`.

import { ConvexError } from "convex/values";

export type ApiErrorType =
  | "invalid_request_error"
  | "authentication_error"
  | "permission_error"
  | "not_found_error"
  | "conflict_error"
  | "unprocessable_error"
  | "rate_limit_error"
  | "api_error";

export type ApiErrorBody = {
  error: {
    type: ApiErrorType;
    code: string;
    message: string;
    param: string | null;
    requestId: string;
  };
};

export type ApiErrorResult = { status: number; body: ApiErrorBody };

type ApiErrorData = {
  code: "PUBLIC_API_ERROR";
  status: number;
  apiCode: string;
  message: string;
  param: string | null;
};

const TYPE_BY_STATUS: Record<number, ApiErrorType> = {
  400: "invalid_request_error",
  401: "authentication_error",
  403: "permission_error",
  404: "not_found_error",
  405: "invalid_request_error",
  409: "conflict_error",
  413: "invalid_request_error",
  415: "invalid_request_error",
  422: "unprocessable_error",
  429: "rate_limit_error",
};

/** An error of the API itself, with its HTTP status and stable code. */
export function apiError(
  status: number,
  apiCode: string,
  message: string,
  param: string | null = null
): ConvexError<ApiErrorData> {
  return new ConvexError({ code: "PUBLIC_API_ERROR", status, apiCode, message, param });
}

export function notFound(resource: string, param: string | null = null): ConvexError<ApiErrorData> {
  return apiError(404, "resource_not_found", `${resource} not found.`, param);
}

export function invalidParam(param: string, message: string): ConvexError<ApiErrorData> {
  return apiError(400, "invalid_parameter", message, param);
}

// Codes of `utils/errors.ts`, as the API reports them
const BUSINESS_CODES: Record<string, { status: number; apiCode: string }> = {
  NOT_AUTHENTICATED: { status: 401, apiCode: "not_authenticated" },
  SESSION_EXPIRED: { status: 401, apiCode: "not_authenticated" },
  INVALID_CREDENTIALS: { status: 401, apiCode: "not_authenticated" },
  NOT_AUTHORIZED: { status: 403, apiCode: "permission_denied" },
  PERMISSION_DENIED: { status: 403, apiCode: "permission_denied" },
  WORKSPACE_READ_ONLY: { status: 403, apiCode: "workspace_read_only" },
  // In the API, a member referenced by the request (author, assignee) who is not one
  NOT_WORKSPACE_MEMBER: { status: 422, apiCode: "not_workspace_member" },
  ASSIGNEE_CANNOT_REPLY: { status: 422, apiCode: "assignee_cannot_reply" },
  NOT_FOUND: { status: 404, apiCode: "resource_not_found" },
  ALREADY_EXISTS: { status: 409, apiCode: "already_exists" },
  CONFLICT: { status: 409, apiCode: "conflict" },
  INVALID_INPUT: { status: 400, apiCode: "invalid_parameter" },
  MISSING_REQUIRED_FIELD: { status: 400, apiCode: "missing_parameter" },
  INVALID_FORMAT: { status: 400, apiCode: "invalid_parameter" },
  RATE_LIMITED: { status: 429, apiCode: "rate_limited" },
};

function readData(error: unknown): unknown {
  let data: unknown;
  if (error instanceof ConvexError) {
    data = error.data;
  } else if (error && typeof error === "object" && "data" in error) {
    // A ConvexError thrown in a query or mutation reaches the action with its data, but may not
    // be an instance of this module's class
    data = (error as { data: unknown }).data;
  }
  // The data of an object can arrive serialized as JSON
  if (typeof data === "string" && data.startsWith("{")) {
    try {
      return JSON.parse(data);
    } catch {
      return data;
    }
  }
  return data;
}

/** HTTP status and body of an error thrown while serving a request. */
export function toApiError(error: unknown, requestId: string): ApiErrorResult {
  const data = readData(error);
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (record.code === "PUBLIC_API_ERROR" && typeof record.status === "number") {
      return errorResult(
        record.status,
        String(record.apiCode),
        String(record.message),
        typeof record.param === "string" ? record.param : null,
        requestId
      );
    }
    if (typeof record.code === "string") {
      const known = BUSINESS_CODES[record.code];
      const message = typeof record.message === "string" ? record.message : "Request refused.";
      if (known) {
        return errorResult(known.status, known.apiCode, message, null, requestId);
      }
      // Other business rules (a series not ready to start...): refused as such
      return errorResult(422, record.code.toLowerCase(), message, null, requestId);
    }
  }
  if (typeof data === "string") {
    return errorResult(422, "request_refused", data, null, requestId);
  }
  return errorResult(500, "internal_error", "An unexpected error occurred.", null, requestId);
}

export function errorResult(
  status: number,
  code: string,
  message: string,
  param: string | null,
  requestId: string
): ApiErrorResult {
  return {
    status,
    body: {
      error: {
        type: TYPE_BY_STATUS[status] ?? "api_error",
        code,
        message,
        param,
        requestId,
      },
    },
  };
}
