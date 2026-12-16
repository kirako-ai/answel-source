// OAuth 2.1 authorization of the MCP server (#270): formats, lifetimes, addresses and checks.
// No database access here.
//
// Codes and tokens are random base62 secrets with a recognizable prefix, like the API keys;
// only their SHA-256 fingerprint is stored. Generate them in an action or an HTTP action, where
// randomness is real.

import { hashApiKey, randomBase62, type ApiKeyScope } from "./apiKeys";
import { isBlockedHost } from "./egressGuard";

export const ACCESS_TOKEN_PREFIX = "ans_oat_";
export const REFRESH_TOKEN_PREFIX = "ans_ort_";
export const AUTHORIZATION_CODE_PREFIX = "ans_oac_";
export const DYNAMIC_CLIENT_PREFIX = "ans_client_";
const SECRET_LENGTH = 40;
const REQUEST_ID_LENGTH = 32;

const ACCESS_TOKEN_PATTERN = new RegExp(`^${ACCESS_TOKEN_PREFIX}[0-9A-Za-z]{${SECRET_LENGTH}}$`);
const REFRESH_TOKEN_PATTERN = new RegExp(`^${REFRESH_TOKEN_PREFIX}[0-9A-Za-z]{${SECRET_LENGTH}}$`);
const AUTHORIZATION_CODE_PATTERN = new RegExp(
  `^${AUTHORIZATION_CODE_PREFIX}[0-9A-Za-z]{${SECRET_LENGTH}}$`
);
export const REQUEST_ID_PATTERN = new RegExp(`^[0-9A-Za-z]{${REQUEST_ID_LENGTH}}$`);

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const ACCESS_TOKEN_TTL_MS = 60 * MINUTE_MS;
export const REFRESH_TOKEN_TTL_MS = 90 * DAY_MS;
// A refresh token already exchanged is kept this long, to detect its reuse (theft)
export const ROTATED_REFRESH_TOKEN_TTL_MS = 7 * DAY_MS;
// A refresh token presented again this soon after its exchange is refused without revoking
// the authorization: two requests of the client crossed (a retry, two processes)
export const REFRESH_TOKEN_REUSE_GRACE_MS = 60_000;
export const AUTHORIZATION_CODE_TTL_MS = 5 * MINUTE_MS;
// Time to sign in and consent
export const AUTHORIZATION_REQUEST_TTL_MS = 15 * MINUTE_MS;
// A client unused for longer than a refresh token lives can no longer have a valid token
export const CLIENT_RETENTION_MS = REFRESH_TOKEN_TTL_MS + 30 * DAY_MS;
// A client that never exchanged a code is purged after a day without an authorization request
export const UNUSED_CLIENT_RETENTION_MS = DAY_MS;
// A client metadata document is fetched again after this long, not at each request
export const METADATA_DOCUMENT_CACHE_MS = 10 * MINUTE_MS;
// The last use of a client is recorded at most this often by the anonymous endpoints
export const CLIENT_TOUCH_INTERVAL_MS = 60 * MINUTE_MS;

export const MAX_ACTIVE_GRANTS_PER_WORKSPACE = 200;
export const MAX_REDIRECT_URIS = 10;
export const MAX_CLIENT_NAME_LENGTH = 60;
export const MAX_STATE_LENGTH = 2048;
// Authorization requests waiting for consent, per client: a known client (claude.ai,
// ChatGPT) is shared by all its users, any other one by a few people at most
export const MAX_PENDING_REQUESTS_PER_CLIENT = 100;
export const MAX_PENDING_REQUESTS_PER_KNOWN_CLIENT = 2000;

/**
 * Rate limits of the anonymous endpoints, per minute, counted like the public API's
 * (publicApi/rateLimit.ts). Per client address when the request gives one, else for all
 * clients together, higher and split into shards.
 */
export const OAUTH_RATE_LIMITS = {
  authorize: { perAddress: 60, overall: 1200, shards: 20 },
  register: { perAddress: 20, overall: 600, shards: 10 },
} as const;
export type OAuthRateLimitedEndpoint = keyof typeof OAUTH_RATE_LIMITS;

// Addresses, on the origin of the deployment's HTTP routes (or of mcp.answel.com)
export const MCP_RESOURCE_PATH = "/mcp";
export const PROTECTED_RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource";
export const AUTHORIZATION_SERVER_METADATA_PATH = "/.well-known/oauth-authorization-server";
export const AUTHORIZE_PATH = "/oauth/authorize";
export const TOKEN_PATH = "/oauth/token";
export const REGISTER_PATH = "/oauth/register";
export const REVOKE_PATH = "/oauth/revoke";
// The consent page of the web app
export const CONSENT_PAGE_PATH = "/oauth/consent";

export const SCOPE_READ = "read";
export const SCOPE_WRITE = "write";
export const SCOPE_OFFLINE_ACCESS = "offline_access";
// Scopes of the MCP resource. `offline_access` is the authorization server's (refresh tokens)
export const RESOURCE_SCOPES = [SCOPE_READ, SCOPE_WRITE];

/** The canonical URI of the MCP server on an origin: the audience of its tokens. */
export function resourceForOrigin(origin: string): string {
  return `${origin}${MCP_RESOURCE_PATH}`;
}

/** The protected resource metadata of the MCP server (RFC 9728, path-suffixed form). */
export function resourceMetadataUrl(origin: string): string {
  return `${origin}${PROTECTED_RESOURCE_METADATA_PATH}${MCP_RESOURCE_PATH}`;
}

/** A resource indicator sent by a client, compared without a trailing slash. */
export function normalizeResource(value: string): string {
  return value.length > 1 ? value.replace(/\/+$/, "") : value;
}

/**
 * The MCP resource a client's resource indicator designates on an origin, or null. The origin
 * alone is accepted too: it is the resource of the root protected resource metadata (RFC 9728
 * §3.3), and the MCP server is the only resource of the origin that takes these tokens.
 */
export function mcpResourceFor(value: string, origin: string): string | null {
  const normalized = normalizeResource(value);
  const resource = resourceForOrigin(origin);
  return normalized === resource || normalized === origin ? resource : null;
}

/**
 * The rate limit key of a client address: the address itself for IPv4, its /64 network for
 * IPv6 (one machine often holds a whole /64). null when the request gave no address.
 */
export function clientAddressKey(ip: string | null | undefined): string | null {
  const value = (ip ?? "").trim().toLowerCase();
  if (value === "") {
    return null;
  }
  if (!value.includes(":")) {
    return value;
  }
  const address = value.replace(/^\[|\]$/g, "").split("%")[0];
  // An IPv4 address written in IPv6 form is that IPv4 address
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
  if (mapped) {
    return mapped[1];
  }
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const missing = tail !== undefined ? Math.max(0, 8 - left.length - right.length) : 0;
  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

export function newSecret(prefix: string): string {
  return `${prefix}${randomBase62(SECRET_LENGTH)}`;
}

export function newRequestId(): string {
  return randomBase62(REQUEST_ID_LENGTH);
}

export function newDynamicClientId(): string {
  return `${DYNAMIC_CLIENT_PREFIX}${randomBase62(24)}`;
}

export function isAccessToken(value: string): boolean {
  return ACCESS_TOKEN_PATTERN.test(value);
}

export function isRefreshToken(value: string): boolean {
  return REFRESH_TOKEN_PATTERN.test(value);
}

export function isAuthorizationCode(value: string): boolean {
  return AUTHORIZATION_CODE_PATTERN.test(value);
}

/** SHA-256 fingerprint of a code or token, in lowercase hexadecimal (as for the keys). */
export async function fingerprint(secret: string): Promise<string> {
  return await hashApiKey(secret);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The PKCE S256 challenge of a code verifier (RFC 7636 §4.2). */
export async function s256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** A code verifier: 43 to 128 unreserved characters (RFC 7636 §4.1). */
export function isValidCodeVerifier(value: string): boolean {
  return /^[A-Za-z0-9\-._~]{43,128}$/.test(value);
}

/** An S256 challenge: the base64url form of a SHA-256 digest, 43 characters. */
export function isValidCodeChallenge(value: string): boolean {
  return /^[A-Za-z0-9\-_]{43}$/.test(value);
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Why a redirect URI is refused, or null when it is acceptable: https, or http on the
 * loopback interface only (the MCP specification), no fragment and no credentials.
 */
export function redirectUriProblem(value: string): string | null {
  if (value.length > 2000) {
    return "is longer than 2000 characters";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "is not an absolute URL";
  }
  if (url.hash !== "" || value.includes("#")) {
    return "must not have a fragment";
  }
  if (url.username !== "" || url.password !== "") {
    return "must not contain credentials";
  }
  if (url.protocol === "https:") {
    return null;
  }
  if (url.protocol === "http:" && isLoopbackHost(url.hostname)) {
    return null;
  }
  return "must use https (or http on localhost)";
}

/** Whether a redirect URI only reaches the user's own machine. */
export function isLoopbackRedirect(value: string): boolean {
  try {
    return isLoopbackHost(new URL(value).hostname);
  } catch {
    return false;
  }
}

function isIpLiteral(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith("[");
}

/**
 * Why a client identifier URL (Client ID Metadata Document) is refused, or null. https, a
 * path, no fragment or credentials, in canonical form (no dot segments), on a public host
 * name with the default port: the authorization server fetches it, it must not reach an
 * address of the deployment's own network.
 */
export function clientMetadataUrlProblem(value: string): string | null {
  if (value.length > 2000) {
    return "is longer than 2000 characters";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "is not an absolute URL";
  }
  if (url.protocol !== "https:") {
    return "must use https";
  }
  if (url.href !== value) {
    return "must be in canonical form";
  }
  if (url.pathname === "/" || url.pathname === "") {
    return "must have a path";
  }
  if (url.hash !== "" || url.username !== "" || url.password !== "") {
    return "must not have a fragment or credentials";
  }
  if (url.port !== "") {
    return "must use the default port";
  }
  const hostname = url.hostname.toLowerCase();
  if (isIpLiteral(hostname) || isBlockedHost(hostname)) {
    return "must be on a public host name";
  }
  return null;
}

export type RequestedScopes = {
  // The client asks for write access: the consent screen may offer it
  write: boolean;
  offlineAccess: boolean;
};

/**
 * The scopes a client asks for. Unknown scopes are ignored (RFC 6749 §3.3 lets the server
 * grant less). A request naming neither `read` nor `write` asks for both, the default.
 */
export function parseRequestedScopes(scope: string | null | undefined): RequestedScopes {
  const names = new Set((scope ?? "").split(/\s+/).filter((name) => name !== ""));
  const namesResource = names.has(SCOPE_READ) || names.has(SCOPE_WRITE);
  return {
    write: names.has(SCOPE_WRITE) || !namesResource,
    offlineAccess: names.has(SCOPE_OFFLINE_ACCESS),
  };
}

/** The `scope` of a token response: what the authorization allows. */
export function grantedScope(scope: ApiKeyScope, offlineAccess: boolean): string {
  return [
    SCOPE_READ,
    ...(scope === "read_write" ? [SCOPE_WRITE] : []),
    ...(offlineAccess ? [SCOPE_OFFLINE_ACCESS] : []),
  ].join(" ");
}

/** A client name fit for display: one line, no control characters, 60 characters at most. */
export function cleanClientName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned === "") {
    return null;
  }
  return cleaned.length > MAX_CLIENT_NAME_LENGTH
    ? `${cleaned.slice(0, MAX_CLIENT_NAME_LENGTH - 1)}…`
    : cleaned;
}

/**
 * Clients the consent page calls verified (#270): first-party connectors whose authorization
 * codes can only reach their vendor. Values from the vendors' documentation, checked on
 * 2026-12-13:
 * - Claude (claude.ai, desktop and mobile apps): https://claude.com/docs/connectors/building/authentication
 *   (metadata document fetched: client_name "Claude", redirect_uris the claude.ai callback).
 *   The claude.com callback is announced as a future address; claude.com is Anthropic's.
 * - ChatGPT: https://developers.openai.com/apps-sdk/build/auth (stable redirect URI and
 *   metadata document, used with servers that send `iss`, RFC 9207, as this one does).
 * Claude Code is left out: its redirect is on the person's machine, where any program can
 * pose as it.
 */
export const KNOWN_CLIENTS: ReadonlyArray<{
  name: string;
  clientIds: readonly string[];
  redirectUris: readonly string[];
}> = [
  {
    name: "Claude",
    clientIds: ["https://claude.ai/oauth/mcp-oauth-client-metadata"],
    redirectUris: ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"],
  },
  {
    name: "ChatGPT",
    clientIds: ["https://chatgpt.com/oauth/client.json"],
    redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  },
];

type ClientIdentity = {
  kind: "metadata_document" | "dynamic";
  clientId: string;
  redirectUris: readonly string[];
};

/**
 * The known client a client is, or null. Its codes must go to the vendor's callbacks only:
 * `redirectUri` (an authorization request's) when given, else every registered one. A client
 * known by its metadata document must also be the vendor's document; a dynamic client is
 * known by its callbacks alone, since a code sent there reaches the vendor and nobody else.
 */
export function knownClientOf(client: ClientIdentity, redirectUri?: string): { name: string } | null {
  const uris = redirectUri !== undefined ? [redirectUri] : client.redirectUris;
  for (const known of KNOWN_CLIENTS) {
    if (client.kind === "metadata_document" && !known.clientIds.includes(client.clientId)) {
      continue;
    }
    if (uris.length > 0 && uris.every((uri) => known.redirectUris.includes(uri))) {
      return { name: known.name };
    }
  }
  return null;
}

/** The host of a URL, as shown to the person who consents. */
export function hostOf(value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
}

/** A redirect URI with the response parameters added (code or error, state, iss). */
export function redirectWith(redirectUri: string, params: Record<string, string | undefined>): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) {
      url.searchParams.set(name, value);
    }
  }
  return url.toString();
}
