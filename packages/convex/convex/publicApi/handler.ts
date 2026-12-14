// The HTTP side of the public API (#33): every request to /v1/... comes here. In order: find
// the route, authenticate the key, check its scope, count the request against the rate limits,
// validate the input, then run the route in one query or mutation (dispatch.ts).
// Server to server only: no CORS headers, a browser page must not hold a secret key.

import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { z } from "zod";
import type { Id } from "../_generated/dataModel";
import { authenticateApiKeyRequest } from "../apiKeys";
import { scopeAllowsWrite, type ApiKeyAuth } from "../lib/apiKeys";
import type { DispatchResult } from "./dispatch";
import { errorResult, toApiError, type ApiErrorResult } from "./errors";
import { MAX_IDEMPOTENCY_KEY_LENGTH, requestFingerprint } from "./idempotency";
import { generateWebhookSecret } from "../webhooks/signature";
import { openApiDocumentJson } from "./openapi";
import type { RateLimitBucket, RateLimitResult } from "./rateLimit";
import type { ApiRoute } from "./route";
import { matchRoute } from "./routes";

export const API_PATH_PREFIX = "/v1/";
export const OPENAPI_PATH = "/v1/openapi.json";
// Under Convex's 1 MB limit for a string argument: the body travels to the query or mutation
const MAX_BODY_BYTES = 900 * 1024;

type CallArgs = {
  operationId: string;
  workspaceId: Id<"workspaces">;
  keyId: Id<"apiKeys">;
  requestId: string;
  inputJson: string;
};

const READ_REF = makeFunctionReference<"query", CallArgs, DispatchResult>(
  "publicApi/dispatch:read"
) as unknown as FunctionReference<"query", "internal", CallArgs, DispatchResult>;

type WriteArgs = CallArgs & {
  idempotencyKey?: string;
  fingerprint?: string;
  generatedSecret?: string;
};

const WRITE_REF = makeFunctionReference<"mutation", WriteArgs, DispatchResult>(
  "publicApi/dispatch:write"
) as unknown as FunctionReference<"mutation", "internal", WriteArgs, DispatchResult>;

type ConsumeArgs = { workspaceId: Id<"workspaces">; buckets: RateLimitBucket[] };

const CONSUME_REF = makeFunctionReference<"mutation", ConsumeArgs, RateLimitResult>(
  "publicApi/rateLimit:consume"
) as unknown as FunctionReference<"mutation", "internal", ConsumeArgs, RateLimitResult>;

export type HttpCtx = { runQuery: unknown; runMutation: unknown };

export function newRequestId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `req_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function errorResponse(error: ApiErrorResult, headers: Record<string, string> = {}): Response {
  return json(error.status, error.body, { "Request-Id": error.body.error.requestId, ...headers });
}

function rateLimitHeaders(result: RateLimitResult, now: number): Record<string, string> {
  return {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(Math.max(0, Math.ceil((result.resetAt - now) / 1000))),
  };
}

function zodErrorResult(error: z.ZodError, location: string, requestId: string): ApiErrorResult {
  const issue = error.issues[0];
  const param = issue && issue.path.length > 0 ? issue.path.join(".") : null;
  const message =
    issue?.code === "unrecognized_keys"
      ? `Unknown ${location} parameter: ${issue.keys.join(", ")}.`
      : `${param ? `${param}: ` : ""}${issue?.message ?? "Invalid input."}`;
  const unknownParam = issue?.code === "unrecognized_keys" ? issue.keys[0] : param;
  return errorResult(400, "invalid_parameter", message, unknownParam ?? null, requestId);
}

export type ParsedInput = { path: unknown; query: unknown; body: unknown };

/** One part of a request's input (path, query or body) checked against the route's schema. */
export function parseInputPart(
  schema: z.ZodType | undefined,
  raw: unknown,
  location: string,
  requestId: string
): { data: unknown } | ApiErrorResult {
  if (!schema) {
    return { data: {} };
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? { data: parsed.data } : zodErrorResult(parsed.error, location, requestId);
}

async function parseInput(
  route: ApiRoute,
  request: Request,
  url: URL,
  params: Record<string, string>,
  requestId: string
): Promise<ParsedInput | ApiErrorResult> {
  const path = parseInputPart(route.input.path, params, "path", requestId);
  if ("status" in path) {
    return path;
  }

  const queryEntries = Object.fromEntries(url.searchParams.entries());
  if (!route.input.query && Object.keys(queryEntries).length > 0) {
    const name = Object.keys(queryEntries)[0];
    return errorResult(400, "invalid_parameter", `Unknown query parameter: ${name}.`, name, requestId);
  }
  const query = parseInputPart(route.input.query, queryEntries, "query", requestId);
  if ("status" in query) {
    return query;
  }

  let body: { data: unknown } | ApiErrorResult = { data: {} };
  if (route.input.body) {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return errorResult(413, "body_too_large", "The request body is larger than 900 KB.", null, requestId);
    }
    let raw: unknown = {};
    if (text.trim().length > 0) {
      try {
        raw = JSON.parse(text);
      } catch {
        return errorResult(400, "invalid_json", "The request body is not valid JSON.", null, requestId);
      }
    }
    body = parseInputPart(route.input.body, raw, "body", requestId);
    if ("status" in body) {
      return body;
    }
  }
  return { path: path.data, query: query.data, body: body.data };
}

/** The answer to one operation: a success or an error body, and its headers. */
export type OperationOutcome = {
  status: number;
  body: unknown;
  headers: Record<string, string>;
};

function errorOutcome(error: ApiErrorResult, headers: Record<string, string> = {}): OperationOutcome {
  return {
    status: error.status,
    body: error.body,
    headers: { "Request-Id": error.body.error.requestId, ...headers },
  };
}

/**
 * Runs one operation of the API for an authenticated key: checks the key's scope, counts the
 * request against the rate limits, validates the input, then runs the route in one query or
 * mutation. Shared by the REST API and the MCP server (#35): same rules, same limits.
 */
export async function runOperation(
  ctx: HttpCtx,
  auth: ApiKeyAuth,
  route: ApiRoute,
  options: {
    requestId: string;
    // Read after the request is counted, as the body of a REST request
    readInput: () => Promise<ParsedInput | ApiErrorResult>;
    idempotencyKey?: string;
  }
): Promise<OperationOutcome> {
  const { requestId } = options;
  if (route.kind === "write" && !scopeAllowsWrite(auth.scope)) {
    return errorOutcome(
      errorResult(
        403,
        "insufficient_scope",
        "This key can only read: create a read_write key to write.",
        null,
        requestId
      )
    );
  }

  const runMutation = ctx.runMutation as <Args extends Record<string, unknown>, Result>(
    ref: FunctionReference<"mutation", "internal", Args, Result>,
    args: Args
  ) => Promise<Result>;
  const runQuery = ctx.runQuery as <Args extends Record<string, unknown>, Result>(
    ref: FunctionReference<"query", "internal", Args, Result>,
    args: Args
  ) => Promise<Result>;

  // Search is checked first: a refused search does not count against the general limit
  const buckets: RateLimitBucket[] = route.rateLimit === "search" ? ["search", "default"] : ["default"];
  const limit = await runMutation(CONSUME_REF, { workspaceId: auth.workspaceId, buckets });
  const limitHeaders = rateLimitHeaders(limit, Date.now());
  if (!limit.allowed) {
    return errorOutcome(
      errorResult(
        429,
        "rate_limited",
        route.rateLimit === "search"
          ? "Too many requests: 60 searches a minute per workspace."
          : "Too many requests: 600 a minute per workspace.",
        null,
        requestId
      ),
      { ...limitHeaders, "Retry-After": limitHeaders["RateLimit-Reset"] }
    );
  }

  const input = await options.readInput();
  if ("status" in input) {
    return errorOutcome(input, limitHeaders);
  }

  const idempotencyKey = options.idempotencyKey;
  if (idempotencyKey && idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return errorOutcome(
      errorResult(
        400,
        "invalid_idempotency_key",
        `Idempotency-Key is limited to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters.`,
        null,
        requestId
      ),
      limitHeaders
    );
  }

  const callArgs: CallArgs = {
    operationId: route.operationId,
    workspaceId: auth.workspaceId,
    keyId: auth.keyId,
    requestId,
    inputJson: JSON.stringify(input),
  };
  // The SHA-256 of the request, stored with the response: a fixed size whatever the body
  const idempotency =
    route.kind === "write" && route.idempotent && idempotencyKey
      ? { idempotencyKey, fingerprint: await requestFingerprint(route.operationId, input) }
      : {};
  // A webhook signing secret, drawn here: an action's randomness is not replayable
  const secret =
    route.kind === "write" && route.generatesSecret
      ? { generatedSecret: generateWebhookSecret() }
      : {};
  let result: DispatchResult;
  try {
    result =
      route.kind === "read"
        ? await runQuery(READ_REF, callArgs)
        : await runMutation(WRITE_REF, { ...callArgs, ...idempotency, ...secret });
  } catch (error) {
    const failure = toApiError(error, requestId);
    if (failure.status >= 500) {
      console.error(`Public API ${route.operationId} failed (${requestId}):`, error);
    }
    return errorOutcome(failure, limitHeaders);
  }
  return {
    status: result.status,
    body: result.body,
    headers: {
      "Request-Id": requestId,
      ...limitHeaders,
      ...(result.replayed ? { "Idempotent-Replayed": "true" } : {}),
    },
  };
}

/** Serves a request to the public API. */
export async function handlePublicApiRequest(ctx: HttpCtx, request: Request): Promise<Response> {
  const requestId = newRequestId();
  const url = new URL(request.url);
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;

  if (pathname === OPENAPI_PATH && request.method === "GET") {
    // Built once per runtime instance, and cacheable by clients
    return new Response(openApiDocumentJson(), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
        "Request-Id": requestId,
      },
    });
  }

  const match = matchRoute(request.method, pathname);
  if (match.kind === "not_found") {
    return errorResponse(errorResult(404, "route_not_found", `No route ${pathname}.`, null, requestId));
  }
  if (match.kind === "method_not_allowed") {
    return errorResponse(
      errorResult(405, "method_not_allowed", `Use ${match.allowed.join(", ")} on ${pathname}.`, null, requestId),
      { Allow: match.allowed.join(", ") }
    );
  }
  const route = match.route;

  try {
    const auth: ApiKeyAuth | null = await authenticateApiKeyRequest(ctx, request.headers);
    if (!auth) {
      return errorResponse(
        errorResult(401, "invalid_api_key", "Missing, invalid or revoked API key.", null, requestId),
        { "WWW-Authenticate": 'Bearer realm="answel"' }
      );
    }
    const outcome = await runOperation(ctx, auth, route, {
      requestId,
      readInput: () => parseInput(route, request, url, match.params, requestId),
      idempotencyKey: request.headers.get("idempotency-key")?.trim() || undefined,
    });
    return json(outcome.status, outcome.body, outcome.headers);
  } catch (error) {
    const failure = toApiError(error, requestId);
    if (failure.status >= 500) {
      console.error(`Public API ${route.operationId} failed (${requestId}):`, error);
    }
    return errorResponse(failure);
  }
}
