// MCP server of answel (#35), over the Streamable HTTP transport, at POST /mcp. Stateless:
// every request carries a workspace API key or an OAuth access token (#270, oauthServer.ts) as
// `Authorization: Bearer`, no session is kept, and every answer is a single JSON body (no SSE
// stream).
//
// Two eras of the protocol are served on the same endpoint:
// - 2025-03-26 to 2025-11-25, which open with an `initialize` handshake (most clients today);
// - 2026-07-28, without handshake: each request carries its protocol version in `_meta` and
//   the `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` headers.
//
// The tools are the operations of the public API (tools.ts) and run through `runOperation`,
// as a REST request: same scope check, rate limits, validation, workspace boundary and audit.

import { authenticateApiKeyRequest } from "../apiKeys";
import { MAX_IDEMPOTENCY_KEY_LENGTH } from "../publicApi/idempotency";
import { readBearerKey, type ApiKeyAuth } from "../lib/apiKeys";
import { RESOURCE_SCOPES, resourceForOrigin, resourceMetadataUrl } from "../lib/oauth";
import { errorResult, toApiError, type ApiErrorBody, type ApiErrorResult } from "../publicApi/errors";
import {
  newRequestId,
  parseInputPart,
  runOperation,
  type HttpCtx,
  type OperationOutcome,
  type ParsedInput,
} from "../publicApi/handler";
import { findTool, IDEMPOTENCY_KEY_ARGUMENT, mcpTools, type McpTool } from "./tools";

export const MCP_PATH = "/mcp";

const MODERN_VERSIONS = ["2026-07-28"];
const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SUPPORTED_VERSIONS = [...MODERN_VERSIONS, ...LEGACY_VERSIONS];
// A request of the legacy era without the header comes from a 2025-03-26 client (the spec)
const VERSION_WITHOUT_HEADER = "2025-03-26";

const PROTOCOL_VERSION_META = "io.modelcontextprotocol/protocolVersion";
const SERVER_INFO_META = "io.modelcontextprotocol/serverInfo";

export const SERVER_INFO = { name: "answel", title: "answel", version: "1.0.0" };

// Same bound as a REST body: the arguments travel to a query or mutation
const MAX_BODY_BYTES = 900 * 1024;
const TOOLS_TTL_MS = 5 * 60_000;

const INSTRUCTIONS = [
  "answel is a customer messaging tool: inbox conversations with contacts, tickets, and a help center.",
  "Every tool acts on the one workspace of the API key; call get_workspace first to know it and whether the key can write.",
  "reply_to_conversation and add_ticket_comment (without internal) reach the contact: write as the support team, in the contact's language. add_note is for the team only.",
  "Before answering a question, search_articles and list_saved_replies hold the workspace's own answers.",
  "Lists are paginated: pass nextCursor as cursor for the next page. Dates are ISO 8601 (UTC).",
].join(" ");

// JSON-RPC error codes
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const UNAUTHORIZED = -32001;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_PROTOCOL_VERSION = -32022;

type RequestId = string | number | null;
type JsonRpcError = { code: number; message: string; data?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...(body === null ? {} : { "Content-Type": "application/json" }), ...headers },
  });
}

function rpcError(
  status: number,
  id: RequestId,
  error: JsonRpcError,
  headers: Record<string, string> = {}
): Response {
  return jsonResponse(status, { jsonrpc: "2.0", id, error }, headers);
}

function rpcResult(id: RequestId, result: unknown, headers: Record<string, string> = {}): Response {
  return jsonResponse(200, { jsonrpc: "2.0", id, result }, headers);
}

/** A header value, decoded from the `=?base64?...?=` form a client uses for unsafe values. */
function decodeHeaderValue(value: string): string {
  const match = /^=\?base64\?(.*)\?=$/.exec(value);
  if (!match) {
    return value;
  }
  try {
    const bytes = Uint8Array.from(atob(match[1]), (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return value;
  }
}

// ---- Tools ----

function toolsFor(auth: ApiKeyAuth): McpTool[] {
  // A read key sees only the tools it can call
  return mcpTools().filter((tool) => tool.route.kind === "read" || auth.scope === "read_write");
}

function describeTool(tool: McpTool) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

function errorText(error: ApiErrorBody["error"], status: number): string {
  return [
    `Error: ${error.message}`,
    `code: ${error.code}`,
    `status: ${status}`,
    ...(error.param ? [`param: ${error.param}`] : []),
    `requestId: ${error.requestId}`,
  ].join("\n");
}

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError: boolean;
};

function toolError(error: ApiErrorResult): ToolResult {
  return {
    content: [{ type: "text", text: errorText(error.body.error, error.status) }],
    structuredContent: error.body as unknown as Record<string, unknown>,
    isError: true,
  };
}

function toolResult(outcome: OperationOutcome): ToolResult {
  if (outcome.status >= 400) {
    return toolError({ status: outcome.status, body: outcome.body as ApiErrorBody });
  }
  const body = outcome.body;
  return {
    content: [{ type: "text", text: body === null || body === undefined ? "Done." : JSON.stringify(body) }],
    ...(isRecord(body) ? { structuredContent: body } : {}),
    isError: false,
  };
}

/** The tool's arguments, split into the route's path, query and body, then validated. */
function splitArguments(
  tool: McpTool,
  args: Record<string, unknown>,
  requestId: string
): ParsedInput | ApiErrorResult {
  const path: Record<string, unknown> = {};
  const query: Record<string, unknown> = {};
  const body: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(args)) {
    if (name === IDEMPOTENCY_KEY_ARGUMENT && tool.acceptsIdempotencyKey) continue;
    const target = tool.pathKeys.has(name)
      ? path
      : tool.queryKeys.has(name)
        ? query
        : tool.bodyKeys.has(name)
          ? body
          : null;
    if (!target) {
      return errorResult(400, "invalid_parameter", `Unknown argument: ${name}.`, name, requestId);
    }
    target[name] = value;
  }
  const input = tool.route.input;
  const parts = [
    parseInputPart(input.path, path, "path", requestId),
    parseInputPart(input.query, query, "argument", requestId),
    parseInputPart(input.body, body, "argument", requestId),
  ];
  for (const parsed of parts) {
    if ("status" in parsed) return parsed;
  }
  const [parsedPath, parsedQuery, parsedBody] = parts as Array<{ data: unknown }>;
  return { path: parsedPath.data, query: parsedQuery.data, body: parsedBody.data };
}

async function callTool(
  ctx: HttpCtx,
  auth: ApiKeyAuth,
  tool: McpTool,
  rawArguments: unknown,
  requestId: string
): Promise<{ result: ToolResult; headers: Record<string, string> }> {
  if (rawArguments !== undefined && !isRecord(rawArguments)) {
    return {
      result: toolError(
        errorResult(400, "invalid_parameter", "The arguments must be an object.", null, requestId)
      ),
      headers: {},
    };
  }
  const args = rawArguments ?? {};
  const idempotencyKey = tool.acceptsIdempotencyKey ? args[IDEMPOTENCY_KEY_ARGUMENT] : undefined;
  if (idempotencyKey !== undefined && (typeof idempotencyKey !== "string" || idempotencyKey.trim() === "")) {
    return {
      result: toolError(
        errorResult(
          400,
          "invalid_idempotency_key",
          "idempotencyKey must be a non-empty string.",
          IDEMPOTENCY_KEY_ARGUMENT,
          requestId
        )
      ),
      headers: {},
    };
  }
  if (typeof idempotencyKey === "string" && idempotencyKey.trim().length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return {
      result: toolError(
        errorResult(
          400,
          "invalid_idempotency_key",
          `idempotencyKey is limited to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters.`,
          IDEMPOTENCY_KEY_ARGUMENT,
          requestId
        )
      ),
      headers: {},
    };
  }
  const outcome = await runOperation(ctx, auth, tool.route, {
    requestId,
    readInput: async () => splitArguments(tool, args, requestId),
    idempotencyKey: typeof idempotencyKey === "string" ? idempotencyKey.trim() : undefined,
  });
  return { result: toolResult(outcome), headers: outcome.headers };
}

// ---- Protocol ----

type Era = { modern: true; version: string } | { modern: false; version: string };

/**
 * The protocol era and version of a request, or the error to answer. A request is of the
 * 2026 era when its `_meta` carries a protocol version, or when it is `server/discover`.
 */
function resolveEra(
  request: Request,
  id: RequestId,
  method: string,
  params: Record<string, unknown>,
  headers: Record<string, string>
): Era | Response {
  const meta = isRecord(params._meta) ? params._meta : {};
  const metaVersion = meta[PROTOCOL_VERSION_META];
  const headerVersion = request.headers.get("mcp-protocol-version")?.trim() || undefined;
  const unsupported = (requested: string) =>
    rpcError(
      400,
      id,
      {
        code: UNSUPPORTED_PROTOCOL_VERSION,
        message: "Unsupported protocol version",
        data: { supported: SUPPORTED_VERSIONS, requested },
      },
      headers
    );

  if (typeof metaVersion === "string" || method === "server/discover") {
    const version = typeof metaVersion === "string" ? metaVersion : headerVersion;
    if (version !== undefined && headerVersion !== version) {
      return rpcError(
        400,
        id,
        {
          code: HEADER_MISMATCH,
          message: `Header mismatch: MCP-Protocol-Version is ${headerVersion ?? "missing"}, _meta says ${version}.`,
        },
        headers
      );
    }
    const requested = version ?? MODERN_VERSIONS[0];
    // A version of the earlier era named in `_meta` is served as that era
    if (LEGACY_VERSIONS.includes(requested)) {
      return { modern: false, version: requested };
    }
    if (!MODERN_VERSIONS.includes(requested)) {
      return unsupported(requested);
    }
    const methodHeader = request.headers.get("mcp-method");
    if (methodHeader === null || decodeHeaderValue(methodHeader.trim()) !== method) {
      return rpcError(
        400,
        id,
        {
          code: HEADER_MISMATCH,
          message: `Header mismatch: Mcp-Method is ${methodHeader ?? "missing"}, the body says ${method}.`,
        },
        headers
      );
    }
    if (method === "tools/call") {
      const nameHeader = request.headers.get("mcp-name");
      if (nameHeader === null || decodeHeaderValue(nameHeader.trim()) !== params.name) {
        return rpcError(
          400,
          id,
          {
            code: HEADER_MISMATCH,
            message: `Header mismatch: Mcp-Name is ${nameHeader ?? "missing"}, the body says ${String(params.name)}.`,
          },
          headers
        );
      }
    }
    return { modern: true, version: requested };
  }

  if (method === "initialize") {
    const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : undefined;
    // The spec: answer with the requested version if supported, else the latest we support
    const version = requested && LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0];
    return { modern: false, version };
  }
  const version = headerVersion ?? VERSION_WITHOUT_HEADER;
  if (MODERN_VERSIONS.includes(version)) {
    // The 2026 revision states its version in `_meta` too, and the header must match it
    return rpcError(
      400,
      id,
      {
        code: HEADER_MISMATCH,
        message: `Header mismatch: MCP-Protocol-Version is ${version}, but the request has no ${PROTOCOL_VERSION_META} in _meta.`,
      },
      headers
    );
  }
  if (!LEGACY_VERSIONS.includes(version)) {
    return unsupported(version);
  }
  return { modern: false, version };
}

/** A result, with what the 2026 era adds to every result. */
function eraResult(era: Era, result: Record<string, unknown>): Record<string, unknown> {
  return era.modern
    ? { resultType: "complete", ...result, _meta: { [SERVER_INFO_META]: SERVER_INFO } }
    : result;
}

/**
 * The browser origins allowed to call the endpoint: none unless `MCP_ALLOWED_ORIGINS` lists
 * some (comma-separated, e.g. https://inspector.example.com). Agents and desktop clients send
 * no `Origin` header and are not concerned.
 */
function originAllowed(origin: string): boolean {
  const allowed = (process.env.MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value !== "");
  return allowed.includes(origin.trim().toLowerCase());
}

/**
 * The `WWW-Authenticate` challenge of a 401: where the protected resource metadata is (RFC 9728),
 * so that an OAuth client finds the authorization server, and the scopes to ask for. A request
 * that sent a token is told it is invalid (RFC 6750 §3.1).
 */
function authenticateChallenge(origin: string, headers: Headers): string {
  return [
    'Bearer realm="answel"',
    `resource_metadata="${resourceMetadataUrl(origin)}"`,
    `scope="${RESOURCE_SCOPES.join(" ")}"`,
    ...(readBearerKey(headers) ? ['error="invalid_token"'] : []),
  ].join(", ");
}

/** Serves a request to the MCP endpoint. */
export async function handleMcpRequest(ctx: HttpCtx, request: Request): Promise<Response> {
  const requestId = newRequestId();
  const baseHeaders = { "Request-Id": requestId };

  // The spec's defence against DNS rebinding: an Origin that is present and not allowed is a 403
  const origin = request.headers.get("origin");
  if (origin !== null && !originAllowed(origin)) {
    return rpcError(403, null, { code: INVALID_REQUEST, message: "This Origin is not allowed." }, baseHeaders);
  }

  if (request.method !== "POST") {
    // No server-to-client stream (GET) and no session to end (DELETE): the spec's 405
    return jsonResponse(
      405,
      { error: { code: "method_not_allowed", message: "Send MCP messages with POST.", requestId } },
      { ...baseHeaders, Allow: "POST" }
    );
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return rpcError(413, null, { code: INVALID_REQUEST, message: "The request body is larger than 900 KB." }, baseHeaders);
  }
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return rpcError(400, null, { code: PARSE_ERROR, message: "The body is not valid JSON." }, baseHeaders);
  }
  if (Array.isArray(message)) {
    return rpcError(400, null, { code: INVALID_REQUEST, message: "Batches are not supported: send one message per request." }, baseHeaders);
  }
  if (!isRecord(message) || message.jsonrpc !== "2.0") {
    return rpcError(400, null, { code: INVALID_REQUEST, message: "Not a JSON-RPC 2.0 message." }, baseHeaders);
  }
  const hasId = "id" in message;
  const id: RequestId =
    typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
  if (typeof message.method !== "string") {
    // A response from the client: this server sends no requests, nothing to do
    if (hasId && ("result" in message || "error" in message)) {
      return jsonResponse(202, null, baseHeaders);
    }
    return rpcError(400, id, { code: INVALID_REQUEST, message: "The message has no method." }, baseHeaders);
  }
  const method = message.method;
  if (!hasId) {
    // A notification (initialized, cancelled...): accepted, nothing to do
    return jsonResponse(202, null, baseHeaders);
  }
  if (hasId && id === null) {
    return rpcError(400, null, { code: INVALID_REQUEST, message: "The id must be a string or a number." }, baseHeaders);
  }
  const params = isRecord(message.params) ? message.params : {};

  try {
    const origin = new URL(request.url).origin;
    const auth = await authenticateApiKeyRequest(ctx, request.headers, {
      oauthResource: resourceForOrigin(origin),
    });
    if (!auth) {
      return rpcError(
        401,
        id,
        {
          code: UNAUTHORIZED,
          message:
            "Missing, invalid, expired or revoked credentials. Connect with OAuth, or send a workspace API key as Authorization: Bearer <key> (Settings > API keys).",
        },
        { ...baseHeaders, "WWW-Authenticate": authenticateChallenge(origin, request.headers) }
      );
    }

    const era = resolveEra(request, id, method, params, baseHeaders);
    if (era instanceof Response) {
      return era;
    }

    switch (method) {
      case "initialize":
        if (era.modern) break;
        return rpcResult(
          id,
          {
            protocolVersion: era.version,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions: INSTRUCTIONS,
          },
          baseHeaders
        );
      case "server/discover":
        return rpcResult(
          id,
          eraResult(era, {
            supportedVersions: SUPPORTED_VERSIONS,
            capabilities: { tools: { listChanged: false } },
            instructions: INSTRUCTIONS,
            ttlMs: TOOLS_TTL_MS,
            // The tools offered depend on the key's scope
            cacheScope: "private",
          }),
          baseHeaders
        );
      case "ping":
        return rpcResult(id, eraResult(era, {}), baseHeaders);
      case "tools/list":
        return rpcResult(
          id,
          eraResult(era, {
            tools: toolsFor(auth).map(describeTool),
            ...(era.modern ? { ttlMs: TOOLS_TTL_MS, cacheScope: "private" } : {}),
          }),
          baseHeaders
        );
      case "tools/call": {
        const name = params.name;
        const tool = typeof name === "string" ? findTool(name) : undefined;
        if (!tool) {
          return rpcError(
            200,
            id,
            { code: INVALID_PARAMS, message: `Unknown tool: ${String(name)}.` },
            baseHeaders
          );
        }
        const { result, headers } = await callTool(ctx, auth, tool, params.arguments, requestId);
        return rpcResult(id, eraResult(era, result), { ...baseHeaders, ...headers });
      }
    }
    // The 2026 era answers an unknown method with a 404, the earlier ones with a 200
    return rpcError(
      era.modern ? 404 : 200,
      id,
      { code: METHOD_NOT_FOUND, message: `Method not found: ${method}.` },
      baseHeaders
    );
  } catch (error) {
    const failure = toApiError(error, requestId);
    console.error(`MCP ${method} failed (${requestId}):`, error);
    return rpcError(
      500,
      id,
      { code: INTERNAL_ERROR, message: `${failure.body.error.message} (requestId: ${requestId})` },
      baseHeaders
    );
  }
}
