// OAuth 2.1 endpoints of the MCP server (#270), on the same origin as /mcp: the protected
// resource metadata (RFC 9728), the authorization server metadata (RFC 8414), and the
// authorization, token, registration (RFC 7591) and revocation (RFC 7009) endpoints, as the
// MCP authorization specification (2025-11-25 and 2026-07-28) describes them.
//
// The issuer and the resource are derived from the origin of the request: tokens issued
// through one address of the deployment (its .convex.site address, or mcp.answel.com once
// connected) are valid on that address only. Clients are public (PKCE S256, no secret), known
// by a Client ID Metadata Document (an https URL, fetched again after 10 minutes) or
// registered dynamically. The consent screen is a page of the web app (SITE_URL).
//
// The authorization endpoint never redirects on an error (RFC 9700 §4.11.2): nobody is signed
// in yet, so it would send the browser wherever a client registered. Only the consent page
// sends the person back, with a code or `access_denied`. The anonymous endpoints are rate
// limited per client address.

import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { Id } from "../_generated/dataModel";
import type { HttpCtx } from "../publicApi/handler";
import type { OAuthClientSummary, TokenOutcome } from "../oauth";
import {
  ACCESS_TOKEN_PREFIX,
  AUTHORIZATION_SERVER_METADATA_PATH,
  AUTHORIZE_PATH,
  CONSENT_PAGE_PATH,
  MAX_REDIRECT_URIS,
  MAX_STATE_LENGTH,
  METADATA_DOCUMENT_CACHE_MS,
  PROTECTED_RESOURCE_METADATA_PATH,
  REFRESH_TOKEN_PREFIX,
  REGISTER_PATH,
  RESOURCE_SCOPES,
  REVOKE_PATH,
  SCOPE_OFFLINE_ACCESS,
  SCOPE_WRITE,
  TOKEN_PATH,
  cleanClientName,
  clientAddressKey,
  clientMetadataUrlProblem,
  fingerprint,
  grantedScope,
  isAccessToken,
  isAuthorizationCode,
  isRefreshToken,
  isValidCodeChallenge,
  isValidCodeVerifier,
  mcpResourceFor,
  newDynamicClientId,
  newRequestId,
  newSecret,
  parseRequestedScopes,
  redirectUriProblem,
  resourceForOrigin,
  s256Challenge,
} from "../lib/oauth";
import { EgressRefusedError, fetchPublic } from "../lib/egressGuard";
import { MCP_PATH } from "./server";

export const OAUTH_GET_PATHS = [
  PROTECTED_RESOURCE_METADATA_PATH,
  `${PROTECTED_RESOURCE_METADATA_PATH}${MCP_PATH}`,
  AUTHORIZATION_SERVER_METADATA_PATH,
  AUTHORIZE_PATH,
];
export const OAUTH_POST_PATHS = [TOKEN_PATH, REGISTER_PATH, REVOKE_PATH];

const MAX_FORM_BYTES = 16 * 1024;
const MAX_METADATA_DOCUMENT_BYTES = 10 * 1024;
const METADATA_FETCH_TIMEOUT_MS = 5_000;

// ---- Function references ----

type ClientArgs = { clientId: string; name: string; redirectUris: string[] };
type AddressArgs = { addressHash: string | null };

const CONSUME_AUTHORIZE_LIMIT_REF = makeFunctionReference<"mutation", AddressArgs, boolean>(
  "oauth:consumeAuthorizeLimit"
) as unknown as FunctionReference<"mutation", "internal", AddressArgs, boolean>;

const FIND_CLIENT_REF = makeFunctionReference<"query", { clientId: string }, OAuthClientSummary | null>(
  "oauth:findClient"
) as unknown as FunctionReference<"query", "internal", { clientId: string }, OAuthClientSummary | null>;

const UPSERT_METADATA_CLIENT_REF = makeFunctionReference<"mutation", ClientArgs, OAuthClientSummary>(
  "oauth:upsertMetadataClient"
) as unknown as FunctionReference<"mutation", "internal", ClientArgs, OAuthClientSummary>;

type Registration = { ok: true; createdAt: number } | { ok: false };

type RegisterArgs = ClientArgs & AddressArgs;

const REGISTER_CLIENT_REF = makeFunctionReference<"mutation", RegisterArgs, Registration>(
  "oauth:registerDynamicClient"
) as unknown as FunctionReference<"mutation", "internal", RegisterArgs, Registration>;

type CreateRequestArgs = {
  requestId: string;
  clientId: Id<"oauthClients">;
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  requestedWrite: boolean;
  offlineAccess: boolean;
  resource: string;
  issuer: string;
};

const CREATE_REQUEST_REF = makeFunctionReference<"mutation", CreateRequestArgs, boolean>(
  "oauth:createAuthorizationRequest"
) as unknown as FunctionReference<"mutation", "internal", CreateRequestArgs, boolean>;

type ExchangeArgs = {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  resource?: string;
  accessTokenHash: string;
  refreshTokenHash: string;
};

const EXCHANGE_CODE_REF = makeFunctionReference<"mutation", ExchangeArgs, TokenOutcome>(
  "oauth:exchangeCode"
) as unknown as FunctionReference<"mutation", "internal", ExchangeArgs, TokenOutcome>;

type RefreshArgs = {
  refreshTokenHash: string;
  clientId: string;
  resource?: string;
  wantsWrite: boolean;
  accessTokenHash: string;
  newRefreshTokenHash: string;
};

const REFRESH_TOKENS_REF = makeFunctionReference<"mutation", RefreshArgs, TokenOutcome>(
  "oauth:refreshTokens"
) as unknown as FunctionReference<"mutation", "internal", RefreshArgs, TokenOutcome>;

type RevokeArgs = { tokenHash: string; clientId?: string };

const REVOKE_TOKEN_REF = makeFunctionReference<"mutation", RevokeArgs, { ok: boolean }>(
  "oauth:revokeToken"
) as unknown as FunctionReference<"mutation", "internal", RevokeArgs, { ok: boolean }>;

/** The context of the HTTP action: `meta` gives the client's address on Convex. */
type OAuthHttpCtx = HttpCtx & {
  meta?: { getRequestMetadata?: () => Promise<{ ip: string | null }> };
};

/**
 * The fingerprint of the client's address, the key of the per-address rate limits (the
 * address itself is never stored), or null when the runtime does not give it.
 */
async function addressHashOf(ctx: OAuthHttpCtx): Promise<string | null> {
  try {
    const metadata = await ctx.meta?.getRequestMetadata?.();
    const key = clientAddressKey(metadata?.ip);
    return key ? (await fingerprint(`oauth-address:${key}`)).slice(0, 32) : null;
  } catch {
    return null;
  }
}

function runners(ctx: HttpCtx) {
  return {
    runQuery: ctx.runQuery as <Args extends Record<string, unknown>, Result>(
      ref: FunctionReference<"query", "internal", Args, Result>,
      args: Args
    ) => Promise<Result>,
    runMutation: ctx.runMutation as <Args extends Record<string, unknown>, Result>(
      ref: FunctionReference<"mutation", "internal", Args, Result>,
      args: Args
    ) => Promise<Result>,
  };
}

// ---- Responses ----

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...NO_STORE, ...headers },
  });
}

function oauthError(status: number, error: string, description: string): Response {
  return json(status, { error, error_description: description });
}

/** A plain error page: the authorization endpoint never sends an error back to a client. */
function errorPage(status: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(`answel could not start the authorization: ${message}\n`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE, ...headers },
  });
}

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, ...NO_STORE } });
}

// ---- Metadata ----

/**
 * Protected resource metadata (RFC 9728) of the MCP server on this origin. `resource` is the
 * identifier the document's address derives from (§3.3): the MCP server's URL for the
 * path-suffixed document, the origin for the one at the root, both taken for the MCP server.
 */
export function protectedResourceMetadata(origin: string, resource: string = resourceForOrigin(origin)) {
  return {
    resource,
    authorization_servers: [origin],
    scopes_supported: RESOURCE_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "answel",
  };
}

/** Authorization server metadata (RFC 8414). The issuer is the origin, without a path. */
export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${TOKEN_PATH}`,
    registration_endpoint: `${origin}${REGISTER_PATH}`,
    revocation_endpoint: `${origin}${REVOKE_PATH}`,
    // offline_access is listed for the clients that ask for refresh tokens with it (claude.ai)
    scopes_supported: [...RESOURCE_SCOPES, SCOPE_OFFLINE_ACCESS],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

function metadataResponse(body: unknown): Response {
  // Public documents: cacheable, and readable by a client running in a browser
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// ---- Clients ----

type FetchedClient = { name: string; redirectUris: string[] } | { error: string };

// The only answer about a refused metadata document: the endpoint must not tell what another
// server answered (status, size, content), the details go to the logs
const METADATA_DOCUMENT_REFUSED = "the client metadata document could not be used";

async function readLimited(response: Response, limit: number): Promise<string | null> {
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function redirectUrisOf(value: unknown): string[] | string {
  if (!Array.isArray(value) || value.length === 0) {
    return "redirect_uris must be a non-empty array";
  }
  if (value.length > MAX_REDIRECT_URIS) {
    return `redirect_uris is limited to ${MAX_REDIRECT_URIS} addresses`;
  }
  const uris: string[] = [];
  for (const uri of value) {
    if (typeof uri !== "string") {
      return "redirect_uris must contain strings";
    }
    const problem = redirectUriProblem(uri);
    if (problem) {
      return `redirect_uri ${uri} ${problem}`;
    }
    uris.push(uri);
  }
  return uris;
}

/**
 * Fetches and checks a Client ID Metadata Document: its `client_id` must be its own URL, with a
 * name and redirect URIs. No redirect is followed, 10 KB and 5 seconds at most.
 */
async function fetchClientMetadata(url: string): Promise<FetchedClient> {
  const result = await readClientMetadata(url);
  if ("error" in result) {
    console.warn(`OAuth client metadata document ${url} refused: ${result.error}`);
    return { error: METADATA_DOCUMENT_REFUSED };
  }
  return result;
}

async function readClientMetadata(url: string): Promise<FetchedClient> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), METADATA_FETCH_TIMEOUT_MS);
  try {
    // Any address can be given as client_id, by anyone: through the egress guard (#267)
    const { response } = await fetchPublic(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (response.status !== 200) {
      return { error: `status ${response.status}` };
    }
    const text = await readLimited(response, MAX_METADATA_DOCUMENT_BYTES);
    if (text === null) {
      return { error: "larger than 10 KB" };
    }
    let document: unknown;
    try {
      document = JSON.parse(text);
    } catch {
      return { error: "not JSON" };
    }
    if (typeof document !== "object" || document === null || Array.isArray(document)) {
      return { error: "not a JSON object" };
    }
    const fields = document as Record<string, unknown>;
    if (fields.client_id !== url) {
      return { error: "its client_id is not its URL" };
    }
    const name = cleanClientName(fields.client_name);
    if (!name) {
      return { error: "no client_name" };
    }
    const redirectUris = redirectUrisOf(fields.redirect_uris);
    if (typeof redirectUris === "string") {
      return { error: redirectUris };
    }
    return { name, redirectUris };
  } catch (error) {
    if (error instanceof EgressRefusedError) {
      return { error: error.message };
    }
    return { error: "fetch failed" };
  } finally {
    clearTimeout(timer);
  }
}

// ---- Authorization endpoint ----

/**
 * The client of an authorization request. A metadata document is fetched again once the copy
 * stored is 10 minutes old, not at each request.
 */
async function resolveClient(ctx: HttpCtx, clientId: string): Promise<OAuthClientSummary | string> {
  const { runQuery, runMutation } = runners(ctx);
  const stored = await runQuery(FIND_CLIENT_REF, { clientId });
  if (!clientId.startsWith("https://")) {
    return stored && stored.kind === "dynamic" ? stored : "unknown client_id. Register the client first.";
  }
  const problem = clientMetadataUrlProblem(clientId);
  if (problem) {
    return `client_id ${problem}.`;
  }
  if (
    stored &&
    stored.kind === "metadata_document" &&
    stored.fetchedAt !== null &&
    stored.fetchedAt > Date.now() - METADATA_DOCUMENT_CACHE_MS
  ) {
    return stored;
  }
  const fetched = await fetchClientMetadata(clientId);
  if ("error" in fetched) {
    return `${fetched.error}.`;
  }
  return await runMutation(UPSERT_METADATA_CLIENT_REF, {
    clientId,
    name: fetched.name,
    redirectUris: fetched.redirectUris,
  });
}

async function handleAuthorize(ctx: OAuthHttpCtx, url: URL): Promise<Response> {
  const { runMutation } = runners(ctx);
  if (!(await runMutation(CONSUME_AUTHORIZE_LIMIT_REF, { addressHash: await addressHashOf(ctx) }))) {
    return errorPage(429, "too many authorization requests. Retry in a minute.", { "Retry-After": "60" });
  }
  const origin = url.origin;
  const params = url.searchParams;
  for (const name of [
    "client_id",
    "redirect_uri",
    "response_type",
    "code_challenge",
    "code_challenge_method",
    "scope",
    "resource",
    "state",
  ]) {
    if (params.getAll(name).length > 1) {
      return errorPage(400, `${name} must be given once.`);
    }
  }
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  if (!clientId) {
    return errorPage(400, "client_id is missing.");
  }
  if (!redirectUri) {
    return errorPage(400, "redirect_uri is missing.");
  }
  const state = params.get("state");
  if (state !== null && state.length > MAX_STATE_LENGTH) {
    return errorPage(400, `state is limited to ${MAX_STATE_LENGTH} characters.`);
  }
  if (params.get("response_type") !== "code") {
    return errorPage(400, "only response_type=code is supported.");
  }
  const codeChallenge = params.get("code_challenge");
  if (!codeChallenge || params.get("code_challenge_method") !== "S256") {
    return errorPage(400, "PKCE is required: send code_challenge with code_challenge_method=S256.");
  }
  if (!isValidCodeChallenge(codeChallenge)) {
    return errorPage(400, "code_challenge is not an S256 challenge.");
  }
  const expectedResource = resourceForOrigin(origin);
  const resource = params.get("resource");
  if (resource !== null && mcpResourceFor(resource, origin) === null) {
    return errorPage(400, `resource must be ${expectedResource}.`);
  }

  const client = await resolveClient(ctx, clientId);
  if (typeof client === "string") {
    return errorPage(400, client);
  }
  // Exact match only: never send a code to an address the client did not register
  if (!client.redirectUris.includes(redirectUri)) {
    return errorPage(400, "redirect_uri is not registered for this client.");
  }
  const siteUrl = (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (!siteUrl) {
    console.error("OAuth authorization: SITE_URL is not set, the consent page cannot be reached.");
    return errorPage(500, "the consent page is not configured.");
  }
  const scopes = parseRequestedScopes(params.get("scope"));
  const requestId = newRequestId();
  const created = await runMutation(CREATE_REQUEST_REF, {
    requestId,
    clientId: client._id,
    redirectUri,
    ...(state !== null ? { state } : {}),
    codeChallenge,
    requestedWrite: scopes.write,
    offlineAccess: scopes.offlineAccess,
    resource: expectedResource,
    issuer: origin,
  });
  if (!created) {
    return errorPage(429, "too many authorization requests are waiting for this app. Retry in a few minutes.", {
      "Retry-After": "300",
    });
  }
  return redirect(`${siteUrl}${CONSENT_PAGE_PATH}?request=${requestId}`);
}

// ---- Token, registration and revocation endpoints ----

/** The form of a token or revocation request (JSON accepted too), or an error response. */
async function readForm(request: Request): Promise<Record<string, string> | Response> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_FORM_BYTES) {
    return oauthError(413, "invalid_request", "The request body is larger than 16 KB.");
  }
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  const fields: Record<string, string> = {};
  if (type.startsWith("application/json")) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const [name, value] of Object.entries(parsed)) {
          if (typeof value === "string") fields[name] = value;
        }
      }
    } catch {
      return oauthError(400, "invalid_request", "The request body is not valid JSON.");
    }
    return fields;
  }
  const params = new URLSearchParams(text);
  for (const name of new Set(params.keys())) {
    if (params.getAll(name).length > 1) {
      return oauthError(400, "invalid_request", `${name} must be given once.`);
    }
    fields[name] = params.get(name) ?? "";
  }
  return fields;
}

/** The client_id of the body, or of an `Authorization: Basic` header (its secret is ignored). */
function clientIdOf(request: Request, fields: Record<string, string>): string | undefined {
  if (fields.client_id) {
    return fields.client_id;
  }
  const match = /^Basic\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match) {
    return undefined;
  }
  try {
    const decoded = atob(match[1]);
    const id = decoded.slice(0, decoded.includes(":") ? decoded.indexOf(":") : decoded.length);
    return decodeURIComponent(id) || undefined;
  } catch {
    return undefined;
  }
}

function tokenResponse(outcome: TokenOutcome, accessToken: string, refreshToken: string): Response {
  if (!outcome.ok) {
    return oauthError(outcome.status, outcome.error, outcome.description);
  }
  return json(200, {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: outcome.expiresIn,
    refresh_token: refreshToken,
    scope: grantedScope(outcome.scope, outcome.offlineAccess),
  });
}

async function handleToken(ctx: HttpCtx, request: Request, origin: string): Promise<Response> {
  const { runMutation } = runners(ctx);
  const fields = await readForm(request);
  if (fields instanceof Response) {
    return fields;
  }
  const clientId = clientIdOf(request, fields);
  if (!clientId) {
    return oauthError(401, "invalid_client", "client_id is missing.");
  }
  // The origin designates the MCP server too (root protected resource metadata); any other
  // value is passed on, and refused as another resource
  const resource = fields.resource ? (mcpResourceFor(fields.resource, origin) ?? fields.resource) : undefined;
  const accessToken = newSecret(ACCESS_TOKEN_PREFIX);
  const refreshToken = newSecret(REFRESH_TOKEN_PREFIX);

  if (fields.grant_type === "authorization_code") {
    const { code, redirect_uri: redirectUri, code_verifier: verifier } = fields;
    if (!code || !redirectUri || !verifier) {
      return oauthError(400, "invalid_request", "code, redirect_uri and code_verifier are required.");
    }
    if (!isAuthorizationCode(code)) {
      return oauthError(400, "invalid_grant", "Unknown authorization code.");
    }
    if (!isValidCodeVerifier(verifier)) {
      return oauthError(400, "invalid_grant", "code_verifier is not a valid PKCE verifier.");
    }
    const outcome = await runMutation(EXCHANGE_CODE_REF, {
      codeHash: await fingerprint(code),
      clientId,
      redirectUri,
      codeChallenge: await s256Challenge(verifier),
      ...(resource ? { resource } : {}),
      accessTokenHash: await fingerprint(accessToken),
      refreshTokenHash: await fingerprint(refreshToken),
    });
    return tokenResponse(outcome, accessToken, refreshToken);
  }

  if (fields.grant_type === "refresh_token") {
    const presented = fields.refresh_token;
    if (!presented) {
      return oauthError(400, "invalid_request", "refresh_token is required.");
    }
    if (!isRefreshToken(presented)) {
      return oauthError(400, "invalid_grant", "Unknown refresh token.");
    }
    const outcome = await runMutation(REFRESH_TOKENS_REF, {
      refreshTokenHash: await fingerprint(presented),
      clientId,
      ...(resource ? { resource } : {}),
      wantsWrite: (fields.scope ?? "").split(/\s+/).includes(SCOPE_WRITE),
      accessTokenHash: await fingerprint(accessToken),
      newRefreshTokenHash: await fingerprint(refreshToken),
    });
    return tokenResponse(outcome, accessToken, refreshToken);
  }

  return oauthError(
    400,
    "unsupported_grant_type",
    "Supported grant types: authorization_code, refresh_token."
  );
}

async function handleRegister(ctx: OAuthHttpCtx, request: Request): Promise<Response> {
  const { runMutation } = runners(ctx);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_FORM_BYTES) {
    return oauthError(413, "invalid_client_metadata", "The request body is larger than 16 KB.");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return oauthError(400, "invalid_client_metadata", "The request body is not valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return oauthError(400, "invalid_client_metadata", "The request body must be a JSON object.");
  }
  const metadata = body as Record<string, unknown>;
  const redirectUris = redirectUrisOf(metadata.redirect_uris);
  if (typeof redirectUris === "string") {
    return oauthError(400, "invalid_redirect_uri", `${redirectUris}.`);
  }
  const name = cleanClientName(metadata.client_name) ?? "Unnamed app";
  const clientId = newDynamicClientId();
  const registration = await runMutation(REGISTER_CLIENT_REF, {
    clientId,
    name,
    redirectUris,
    addressHash: await addressHashOf(ctx),
  });
  if (!registration.ok) {
    return json(
      429,
      { error: "temporarily_unavailable", error_description: "Too many registrations: retry in a minute." },
      { "Retry-After": "60" }
    );
  }
  // Public client: whatever authentication method was asked for, the token endpoint takes none
  // (RFC 7591 §3.2.1 lets the server replace requested values), and PKCE protects the code.
  return json(201, {
    client_id: clientId,
    client_id_issued_at: Math.floor(registration.createdAt / 1000),
    client_name: name,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
}

async function handleRevoke(ctx: HttpCtx, request: Request): Promise<Response> {
  const { runMutation } = runners(ctx);
  const fields = await readForm(request);
  if (fields instanceof Response) {
    return fields;
  }
  const token = fields.token;
  if (!token) {
    return oauthError(400, "invalid_request", "token is required.");
  }
  // An unknown or malformed token is not an error (RFC 7009 §2.2)
  if (isAccessToken(token) || isRefreshToken(token)) {
    const clientId = clientIdOf(request, fields);
    const result = await runMutation(REVOKE_TOKEN_REF, {
      tokenHash: await fingerprint(token),
      ...(clientId ? { clientId } : {}),
    });
    if (!result.ok) {
      return oauthError(401, "invalid_client", "This token was not issued to this client.");
    }
  }
  return new Response(null, { status: 200, headers: NO_STORE });
}

/** Serves a request to one of the OAuth endpoints or metadata documents. */
export async function handleOAuthRequest(ctx: OAuthHttpCtx, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  try {
    if (request.method === "GET") {
      if (path === `${PROTECTED_RESOURCE_METADATA_PATH}${MCP_PATH}`) {
        return metadataResponse(protectedResourceMetadata(url.origin));
      }
      if (path === PROTECTED_RESOURCE_METADATA_PATH) {
        return metadataResponse(protectedResourceMetadata(url.origin, url.origin));
      }
      if (path === AUTHORIZATION_SERVER_METADATA_PATH) {
        return metadataResponse(authorizationServerMetadata(url.origin));
      }
      if (path === AUTHORIZE_PATH) {
        return await handleAuthorize(ctx, url);
      }
    }
    if (request.method === "POST") {
      if (path === TOKEN_PATH) return await handleToken(ctx, request, url.origin);
      if (path === REGISTER_PATH) return await handleRegister(ctx, request);
      if (path === REVOKE_PATH) return await handleRevoke(ctx, request);
    }
    return oauthError(404, "invalid_request", `No route ${request.method} ${path}.`);
  } catch (error) {
    console.error(`OAuth ${request.method} ${path} failed:`, error);
    return oauthError(500, "server_error", "The authorization server failed. Try again.");
  }
}
