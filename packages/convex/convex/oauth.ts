// OAuth 2.1 authorization server of the MCP server (#270): clients, consent, authorization
// codes, tokens, and the authorizations granted, listed and revoked in Settings.
//
// An authorization (grant) is a row of `apiKeys` of kind "oauth", created when its code is
// exchanged: the MCP tools, rate limits, idempotency and audit log treat it like a key of its
// workspace, with the person who consented as its creator. It stays valid while that person
// is a member who can read the inbox, by the membership they had when consenting (removing a
// member revokes their authorizations); its write access lasts while they can still give it
// (settings.integrations, owner and admins by default), else it falls back to read.
//
// Codes and tokens are generated in actions and HTTP actions (mcp/oauthServer.ts): the
// functions here only see their SHA-256 fingerprints, as for the API keys.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { authAction, authMutation, authQuery } from "./lib/authWrappers";
import { hashesMatch, type ApiKeyScope } from "./lib/apiKeys";
import {
  ACCESS_TOKEN_TTL_MS,
  AUTHORIZATION_CODE_PREFIX,
  AUTHORIZATION_CODE_TTL_MS,
  AUTHORIZATION_REQUEST_TTL_MS,
  CLIENT_RETENTION_MS,
  CLIENT_TOUCH_INTERVAL_MS,
  MAX_ACTIVE_GRANTS_PER_WORKSPACE,
  MAX_PENDING_REQUESTS_PER_CLIENT,
  MAX_PENDING_REQUESTS_PER_KNOWN_CLIENT,
  OAUTH_RATE_LIMITS,
  REFRESH_TOKEN_REUSE_GRACE_MS,
  REFRESH_TOKEN_TTL_MS,
  REQUEST_ID_PATTERN,
  ROTATED_REFRESH_TOKEN_TTL_MS,
  UNUSED_CLIENT_RETENTION_MS,
  fingerprint,
  hostOf,
  isLoopbackRedirect,
  knownClientOf,
  newSecret,
  normalizeResource,
  redirectWith,
  type OAuthRateLimitedEndpoint,
} from "./lib/oauth";
import { consumeAnonymousRateLimit } from "./publicApi/rateLimit";
import { getEffectiveWorkspaceAccess } from "./billing/access";
import { memberHasPermission, requirePermission, type Permission, type Role } from "./permissions";
import { logAudit } from "./auditLogs";
import { createError, throwNotFound, throwPermissionDenied } from "./utils/errors";

// Granting read access needs what reading the inbox needs; write access, what a key needs
const READ_PERMISSION: Permission = "conversations.read";
const WRITE_PERMISSION: Permission = "settings.integrations";
const MAX_LISTED_REVOKED = 20;
const MAX_LISTED_WORKSPACES = 50;
const PURGE_BATCH = 500;

const scopeValidator = v.union(v.literal("read"), v.literal("read_write"));

type Reader = Pick<QueryCtx, "db">;

// ---- Access of an authorization ----

async function membershipOf(ctx: Reader, userId: Id<"users">, workspaceId: Id<"workspaces">) {
  return await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user_workspace", (q) => q.eq("userId", userId).eq("workspaceId", workspaceId))
    .first();
}

/**
 * What an authorization still gives: null when the person who granted it left the workspace
 * or can no longer read it, "read" when they can no longer give write access. `createdAt` is
 * when they consented: a membership created since (they left and came back) does not carry
 * the authorization over.
 */
export async function grantAccess(
  ctx: Reader,
  grant: Pick<Doc<"apiKeys">, "createdBy" | "workspaceId" | "scope" | "createdAt">
): Promise<ApiKeyScope | null> {
  const membership = await membershipOf(ctx, grant.createdBy, grant.workspaceId);
  if (!membership || membership._creationTime > grant.createdAt) {
    return null;
  }
  const member = { role: membership.role as Role, permissions: membership.permissions };
  if (!memberHasPermission(member, READ_PERMISSION)) {
    return null;
  }
  return grant.scope === "read_write" && memberHasPermission(member, WRITE_PERMISSION)
    ? "read_write"
    : "read";
}

/** Revokes an authorization at once and deletes its tokens. */
async function revokeGrantRow(
  ctx: MutationCtx,
  grant: Doc<"apiKeys">,
  revokedBy: Id<"users"> | undefined,
  reason: string
): Promise<void> {
  if (grant.revokedAt === undefined) {
    await ctx.db.patch(grant._id, { revokedAt: Date.now(), revokedBy });
    await logAudit(ctx, {
      workspaceId: grant.workspaceId,
      actorId: revokedBy,
      actorType: revokedBy ? "user" : "system",
      action: "integration.revoked",
      resourceType: "oauth_grant",
      resourceId: grant._id,
      metadata: { name: grant.name, host: grant.prefix, reason },
    });
  }
  for (;;) {
    const tokens = await ctx.db
      .query("oauthTokens")
      .withIndex("by_grant_id", (q) => q.eq("grantId", grant._id))
      .take(200);
    for (const token of tokens) {
      await ctx.db.delete(token._id);
    }
    if (tokens.length < 200) break;
  }
}

/**
 * Revokes the OAuth authorizations a member gave on a workspace, when they are removed from
 * it (workspaceMembers.remove).
 */
export async function revokeMemberGrants(
  ctx: MutationCtx,
  userId: Id<"users">,
  workspaceId: Id<"workspaces">,
  revokedBy: Id<"users">
): Promise<void> {
  // The workspace's active authorizations, 200 at most
  const active = await ctx.db
    .query("apiKeys")
    .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
      q.eq("workspaceId", workspaceId).eq("kind", "oauth").eq("revokedAt", undefined)
    )
    .take(MAX_ACTIVE_GRANTS_PER_WORKSPACE);
  for (const grant of active) {
    if (grant.createdBy === userId) {
      await revokeGrantRow(ctx, grant, revokedBy, "member removed from the workspace");
    }
  }
}

// ---- Clients ----

export type OAuthClientSummary = {
  _id: Id<"oauthClients">;
  clientId: string;
  kind: "metadata_document" | "dynamic";
  name: string;
  redirectUris: string[];
  // Last fetch of the metadata document
  fetchedAt: number | null;
};

function summarizeClient(client: Doc<"oauthClients">): OAuthClientSummary {
  return {
    _id: client._id,
    clientId: client.clientId,
    kind: client.kind,
    name: client.name,
    redirectUris: client.redirectUris,
    fetchedAt: client.fetchedAt ?? null,
  };
}

/** Records that a client was used, at most hourly: the anonymous endpoints write little. */
async function touchClient(ctx: MutationCtx, client: Doc<"oauthClients">, now: number): Promise<void> {
  if (client.updatedAt < now - CLIENT_TOUCH_INTERVAL_MS) {
    await ctx.db.patch(client._id, { updatedAt: now });
  }
}

function sameUris(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((uri, index) => uri === right[index]);
}

/**
 * Counts one request of an anonymous endpoint: per client address (its fingerprint) when the
 * request gave one, else against the higher limit all clients share. false when it is over.
 */
async function consumeEndpointLimit(
  ctx: MutationCtx,
  endpoint: OAuthRateLimitedEndpoint,
  addressHash: string | null
): Promise<boolean> {
  const limits = OAUTH_RATE_LIMITS[endpoint];
  return addressHash
    ? await consumeAnonymousRateLimit(ctx, `oauth:${endpoint}:${addressHash}`, {
        limit: limits.perAddress,
        shards: 1,
      })
    : await consumeAnonymousRateLimit(ctx, `oauth:${endpoint}:all`, {
        limit: limits.overall,
        shards: limits.shards,
      });
}

/** The rate limit of the authorization endpoint, checked before any fetch or write. */
export const consumeAuthorizeLimit = internalMutation({
  args: { addressHash: v.union(v.string(), v.null()) },
  handler: async (ctx, args): Promise<boolean> => {
    return await consumeEndpointLimit(ctx, "authorize", args.addressHash);
  },
});

async function clientByClientId(ctx: Reader, clientId: string) {
  return await ctx.db
    .query("oauthClients")
    .withIndex("by_client_id", (q) => q.eq("clientId", clientId))
    .first();
}

export const findClient = internalQuery({
  args: { clientId: v.string() },
  handler: async (ctx, args): Promise<OAuthClientSummary | null> => {
    const client = await clientByClientId(ctx, args.clientId);
    return client ? summarizeClient(client) : null;
  },
});

/**
 * Records a client known by its metadata document, as just fetched. Its name and redirect
 * URIs are written only when they changed; otherwise only the time of the fetch.
 */
export const upsertMetadataClient = internalMutation({
  args: { clientId: v.string(), name: v.string(), redirectUris: v.array(v.string()) },
  handler: async (ctx, args): Promise<OAuthClientSummary> => {
    const now = Date.now();
    const existing = await clientByClientId(ctx, args.clientId);
    if (existing) {
      if (existing.kind !== "metadata_document") {
        throw new Error("A dynamic client cannot have a URL as its id");
      }
      const changed = existing.name !== args.name || !sameUris(existing.redirectUris, args.redirectUris);
      await ctx.db.patch(existing._id, {
        ...(changed ? { name: args.name, redirectUris: args.redirectUris } : {}),
        fetchedAt: now,
        updatedAt: now,
      });
      return summarizeClient({
        ...existing,
        name: args.name,
        redirectUris: args.redirectUris,
        fetchedAt: now,
      });
    }
    const id = await ctx.db.insert("oauthClients", {
      clientId: args.clientId,
      kind: "metadata_document",
      name: args.name,
      redirectUris: args.redirectUris,
      createdAt: now,
      updatedAt: now,
      fetchedAt: now,
    });
    return {
      _id: id,
      clientId: args.clientId,
      kind: "metadata_document",
      name: args.name,
      redirectUris: args.redirectUris,
      fetchedAt: now,
    };
  },
});

/**
 * A dynamic registration (RFC 7591), rate limited per client address (`addressHash`, its
 * fingerprint), or for all clients together when the request gave none.
 */
export const registerDynamicClient = internalMutation({
  args: {
    clientId: v.string(),
    name: v.string(),
    redirectUris: v.array(v.string()),
    addressHash: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args): Promise<{ ok: true; createdAt: number } | { ok: false }> => {
    const now = Date.now();
    if (!(await consumeEndpointLimit(ctx, "register", args.addressHash))) {
      return { ok: false };
    }
    await ctx.db.insert("oauthClients", {
      clientId: args.clientId,
      kind: "dynamic",
      name: args.name,
      redirectUris: args.redirectUris,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, createdAt: now };
  },
});

// ---- Authorization requests and consent ----

/**
 * Stores an authorization request until the person consents. Refused (false) when the client
 * already has too many requests waiting: the endpoint is anonymous.
 */
export const createAuthorizationRequest = internalMutation({
  args: {
    requestId: v.string(),
    clientId: v.id("oauthClients"),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    codeChallenge: v.string(),
    requestedWrite: v.boolean(),
    offlineAccess: v.boolean(),
    resource: v.string(),
    issuer: v.string(),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const now = Date.now();
    const client = await ctx.db.get(args.clientId);
    if (!client) {
      return false;
    }
    const cap = knownClientOf(client, args.redirectUri)
      ? MAX_PENDING_REQUESTS_PER_KNOWN_CLIENT
      : MAX_PENDING_REQUESTS_PER_CLIENT;
    const pending = await ctx.db
      .query("oauthAuthorizationRequests")
      .withIndex("by_client_id_and_expires_at", (q) => q.eq("clientId", args.clientId).gt("expiresAt", now))
      .take(cap);
    if (pending.length >= cap) {
      return false;
    }
    await ctx.db.insert("oauthAuthorizationRequests", {
      ...args,
      createdAt: now,
      expiresAt: now + AUTHORIZATION_REQUEST_TTL_MS,
    });
    await touchClient(ctx, client, now);
    return true;
  },
});

async function pendingRequest(ctx: Reader, requestId: string) {
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    return null;
  }
  const request = await ctx.db
    .query("oauthAuthorizationRequests")
    .withIndex("by_request_id", (q) => q.eq("requestId", requestId))
    .first();
  return request && request.expiresAt > Date.now() ? request : null;
}

export type ConsentWorkspace = {
  workspaceId: Id<"workspaces">;
  name: string;
  role: string;
  // The person may give read access, and write access, on this workspace
  canGrantRead: boolean;
  canGrantWrite: boolean;
};

export type ConsentRequest = {
  requestId: string;
  client: {
    // The known client's name when verified, else what the client says about itself
    name: string;
    // One of the known clients (lib/oauth.ts KNOWN_CLIENTS): its codes reach its vendor only
    verified: boolean;
    // The host of its metadata document, null for a client registered dynamically
    clientIdHost: string | null;
  };
  redirectUri: string;
  redirectHost: string;
  // The client is known by a metadata document on another host than its redirect URI's
  hostMismatch: boolean;
  // The redirect only reaches the person's own machine (a desktop or command-line client),
  // where any program can receive it
  loopbackRedirect: boolean;
  requestedWrite: boolean;
  expiresAt: number;
  workspaces: ConsentWorkspace[];
};

/** The authorization request shown on the consent page, or null once expired or used. */
export const getConsentRequest = authQuery({
  args: { requestId: v.string() },
  handler: async (ctx, args): Promise<ConsentRequest | null> => {
    const request = await pendingRequest(ctx, args.requestId);
    if (!request) {
      return null;
    }
    const client = await ctx.db.get(request.clientId);
    if (!client) {
      return null;
    }
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", ctx.user._id))
      .take(MAX_LISTED_WORKSPACES);
    const workspaces: ConsentWorkspace[] = [];
    for (const membership of memberships) {
      const workspace = await ctx.db.get(membership.workspaceId);
      if (!workspace) continue;
      const member = { role: membership.role as Role, permissions: membership.permissions };
      const { access } = await getEffectiveWorkspaceAccess(ctx, workspace._id);
      workspaces.push({
        workspaceId: workspace._id,
        name: workspace.name,
        role: membership.role,
        canGrantRead: memberHasPermission(member, READ_PERMISSION),
        // Like creating a key: not while the workspace is read-only
        canGrantWrite: memberHasPermission(member, WRITE_PERMISSION) && access !== "read_only",
      });
    }
    const known = knownClientOf(client, request.redirectUri);
    const clientIdHost = client.kind === "metadata_document" ? hostOf(client.clientId) : null;
    const redirectHost = hostOf(request.redirectUri);
    return {
      requestId: request.requestId,
      client: { name: known?.name ?? client.name, verified: known !== null, clientIdHost },
      redirectUri: request.redirectUri,
      redirectHost,
      hostMismatch: clientIdHost !== null && clientIdHost !== redirectHost,
      loopbackRedirect: isLoopbackRedirect(request.redirectUri),
      requestedWrite: request.requestedWrite,
      expiresAt: request.expiresAt,
      workspaces,
    };
  },
});

type ApprovalArgs = {
  userId: Id<"users">;
  requestId: string;
  workspaceId: Id<"workspaces">;
  scope: ApiKeyScope;
  codeHash: string;
};

type Approval = { redirectUri: string; state: string | null; issuer: string };

const STORE_APPROVAL_REF = makeFunctionReference<"mutation", ApprovalArgs, Approval>(
  "oauth:storeApproval"
) as unknown as FunctionReference<"mutation", "internal", ApprovalArgs, Approval>;

/**
 * The person allows the client on one workspace, with read or read and write access. Returns
 * the address to send the browser to, with the authorization code.
 */
export const approve = authAction({
  args: {
    requestId: v.string(),
    workspaceId: v.id("workspaces"),
    scope: scopeValidator,
  },
  handler: async (ctx, args): Promise<{ redirectUrl: string }> => {
    const code = newSecret(AUTHORIZATION_CODE_PREFIX);
    const approval = await ctx.runMutation(STORE_APPROVAL_REF, {
      userId: ctx.user._id,
      requestId: args.requestId,
      workspaceId: args.workspaceId,
      scope: args.scope,
      codeHash: await fingerprint(code),
    });
    return {
      redirectUrl: redirectWith(approval.redirectUri, {
        code,
        state: approval.state ?? undefined,
        iss: approval.issuer,
      }),
    };
  },
});

export const storeApproval = internalMutation({
  args: {
    userId: v.id("users"),
    requestId: v.string(),
    workspaceId: v.id("workspaces"),
    scope: scopeValidator,
    codeHash: v.string(),
  },
  handler: async (ctx, args): Promise<Approval> => {
    const request = await pendingRequest(ctx, args.requestId);
    if (!request) {
      throwNotFound("Authorization request");
    }
    await requirePermission(ctx, args.userId, args.workspaceId, READ_PERMISSION);
    if (args.scope === "read_write") {
      if (!request.requestedWrite) {
        throw createError("INVALID_INPUT", "This app asked for read access only.");
      }
      // Owner and admins only, and not while the workspace is read-only (like a key)
      await requirePermission(ctx, args.userId, args.workspaceId, WRITE_PERMISSION);
    }
    const now = Date.now();
    await ctx.db.insert("oauthAuthorizationCodes", {
      codeHash: args.codeHash,
      clientId: request.clientId,
      userId: args.userId,
      workspaceId: args.workspaceId,
      scope: args.scope,
      offlineAccess: request.offlineAccess,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      resource: request.resource,
      createdAt: now,
      expiresAt: now + AUTHORIZATION_CODE_TTL_MS,
    });
    // One consent per request
    await ctx.db.delete(request._id);
    return { redirectUri: request.redirectUri, state: request.state ?? null, issuer: request.issuer };
  },
});

/** The person refuses: the client is told `access_denied`. null once the request is gone. */
export const deny = authMutation({
  args: { requestId: v.string() },
  handler: async (ctx, args): Promise<{ redirectUrl: string } | null> => {
    const request = await pendingRequest(ctx, args.requestId);
    if (!request) {
      return null;
    }
    await ctx.db.delete(request._id);
    return {
      redirectUrl: redirectWith(request.redirectUri, {
        error: "access_denied",
        error_description: "The person refused the authorization.",
        state: request.state,
        iss: request.issuer,
      }),
    };
  },
});

// ---- Tokens ----

export type TokenOutcome =
  | { ok: true; scope: ApiKeyScope; offlineAccess: boolean; expiresIn: number }
  | { ok: false; status: number; error: string; description: string };

function tokenError(error: string, description: string, status = 400): TokenOutcome {
  return { ok: false, status, error, description };
}

async function insertTokenPair(
  ctx: MutationCtx,
  grant: Pick<Doc<"apiKeys">, "_id" | "workspaceId">,
  resource: string,
  offlineAccess: boolean,
  accessTokenHash: string,
  refreshTokenHash: string
): Promise<void> {
  const now = Date.now();
  await ctx.db.insert("oauthTokens", {
    tokenHash: accessTokenHash,
    kind: "access",
    grantId: grant._id,
    workspaceId: grant.workspaceId,
    resource,
    createdAt: now,
    expiresAt: now + ACCESS_TOKEN_TTL_MS,
  });
  await ctx.db.insert("oauthTokens", {
    tokenHash: refreshTokenHash,
    kind: "refresh",
    grantId: grant._id,
    workspaceId: grant.workspaceId,
    resource,
    createdAt: now,
    expiresAt: now + REFRESH_TOKEN_TTL_MS,
    offlineAccess,
  });
}

/** Authorization code grant: checks the code, its client, redirect, PKCE and resource. */
export const exchangeCode = internalMutation({
  args: {
    codeHash: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    // The S256 challenge of the code_verifier sent, computed by the HTTP action
    codeChallenge: v.string(),
    resource: v.optional(v.string()),
    accessTokenHash: v.string(),
    refreshTokenHash: v.string(),
  },
  handler: async (ctx, args): Promise<TokenOutcome> => {
    const now = Date.now();
    const client = await clientByClientId(ctx, args.clientId);
    if (!client) {
      return tokenError("invalid_client", "Unknown client.", 401);
    }
    const code = await ctx.db
      .query("oauthAuthorizationCodes")
      .withIndex("by_code_hash", (q) => q.eq("codeHash", args.codeHash))
      .first();
    if (!code || !hashesMatch(args.codeHash, code.codeHash)) {
      return tokenError("invalid_grant", "Unknown authorization code.");
    }
    if (code.usedAt !== undefined) {
      // A code used twice may have been stolen: revoke what its first use gave (RFC 6749 §4.1.2)
      const grant = code.grantId ? await ctx.db.get(code.grantId) : null;
      if (grant) {
        await revokeGrantRow(ctx, grant, undefined, "authorization code reused");
      }
      return tokenError("invalid_grant", "This authorization code was already used.");
    }
    // Single use, whatever the outcome
    await ctx.db.patch(code._id, { usedAt: now });
    if (code.expiresAt <= now) {
      return tokenError("invalid_grant", "This authorization code has expired.");
    }
    if (code.clientId !== client._id) {
      return tokenError("invalid_grant", "This authorization code was issued to another client.");
    }
    if (code.redirectUri !== args.redirectUri) {
      return tokenError("invalid_grant", "redirect_uri does not match the authorization request.");
    }
    if (!hashesMatch(args.codeChallenge, code.codeChallenge)) {
      return tokenError("invalid_grant", "code_verifier does not match the code_challenge.");
    }
    if (args.resource !== undefined && normalizeResource(args.resource) !== code.resource) {
      return tokenError("invalid_target", "resource does not match the authorization request.");
    }
    const access = await grantAccess(ctx, {
      createdBy: code.userId,
      workspaceId: code.workspaceId,
      scope: code.scope,
      createdAt: code.createdAt,
    });
    if (!access) {
      return tokenError("invalid_grant", "The person who consented can no longer open this workspace.");
    }

    // A new consent of the same person for the same client and workspace replaces the old one
    const previous = await ctx.db
      .query("apiKeys")
      .withIndex("by_created_by_and_oauth_client_id", (q) =>
        q.eq("createdBy", code.userId).eq("oauthClientId", client._id)
      )
      .take(MAX_ACTIVE_GRANTS_PER_WORKSPACE);
    for (const grant of previous) {
      if (grant.workspaceId === code.workspaceId && grant.revokedAt === undefined) {
        await revokeGrantRow(ctx, grant, code.userId, "replaced by a new authorization");
      }
    }
    const active = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", code.workspaceId).eq("kind", "oauth").eq("revokedAt", undefined)
      )
      .take(MAX_ACTIVE_GRANTS_PER_WORKSPACE);
    if (active.length >= MAX_ACTIVE_GRANTS_PER_WORKSPACE) {
      return tokenError(
        "invalid_grant",
        `A workspace can have ${MAX_ACTIVE_GRANTS_PER_WORKSPACE} connected apps: revoke one in Settings.`
      );
    }

    // Listed by the name and host shown on the consent page
    const known = knownClientOf(client, code.redirectUri);
    const grantId = await ctx.db.insert("apiKeys", {
      workspaceId: code.workspaceId,
      name: known?.name ?? client.name,
      prefix: hostOf(code.redirectUri),
      scope: code.scope,
      createdBy: code.userId,
      createdAt: now,
      kind: "oauth",
      oauthClientId: client._id,
    });
    await ctx.db.patch(code._id, { grantId });
    await insertTokenPair(
      ctx,
      { _id: grantId, workspaceId: code.workspaceId },
      code.resource,
      code.offlineAccess,
      args.accessTokenHash,
      args.refreshTokenHash
    );
    await ctx.db.patch(client._id, { updatedAt: now, ...(client.usedAt === undefined ? { usedAt: now } : {}) });
    await logAudit(ctx, {
      workspaceId: code.workspaceId,
      actorId: code.userId,
      actorType: "user",
      action: "integration.created",
      resourceType: "oauth_grant",
      resourceId: grantId,
      metadata: { name: client.name, clientId: client.clientId, scope: code.scope },
    });
    return {
      ok: true,
      scope: access,
      offlineAccess: code.offlineAccess,
      expiresIn: ACCESS_TOKEN_TTL_MS / 1000,
    };
  },
});

/**
 * Refresh token grant, with rotation: the refresh token is exchanged once for a new pair. A
 * refresh token presented again after its exchange revokes the authorization (OAuth 2.1
 * §4.3.1, RFC 9700 §4.14.2): one of the two parties presenting it is not the client. Within a
 * minute of the exchange it is only refused: two requests of the client crossed. Write access
 * asked for and no longer given is left out, and the response says what the tokens allow.
 */
export const refreshTokens = internalMutation({
  args: {
    refreshTokenHash: v.string(),
    clientId: v.string(),
    resource: v.optional(v.string()),
    // The client asks for write access in `scope`: given only if the authorization still
    // allows it, which the response's scope tells
    wantsWrite: v.boolean(),
    accessTokenHash: v.string(),
    newRefreshTokenHash: v.string(),
  },
  handler: async (ctx, args): Promise<TokenOutcome> => {
    const now = Date.now();
    const client = await clientByClientId(ctx, args.clientId);
    if (!client) {
      return tokenError("invalid_client", "Unknown client.", 401);
    }
    const token = await ctx.db
      .query("oauthTokens")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", args.refreshTokenHash))
      .first();
    if (!token || token.kind !== "refresh" || !hashesMatch(args.refreshTokenHash, token.tokenHash)) {
      return tokenError("invalid_grant", "Unknown refresh token.");
    }
    const grant = await ctx.db.get(token.grantId);
    if (!grant || grant.kind !== "oauth" || grant.revokedAt !== undefined) {
      return tokenError("invalid_grant", "This authorization was revoked.");
    }
    if (grant.oauthClientId !== client._id) {
      return tokenError("invalid_grant", "This refresh token was issued to another client.");
    }
    if (token.rotatedAt !== undefined) {
      if (now - token.rotatedAt <= REFRESH_TOKEN_REUSE_GRACE_MS) {
        return tokenError("invalid_grant", "This refresh token was just exchanged: use the new one.");
      }
      await revokeGrantRow(ctx, grant, undefined, "refresh token reused");
      return tokenError("invalid_grant", "This refresh token was already used: the authorization is revoked.");
    }
    if (token.expiresAt <= now) {
      return tokenError("invalid_grant", "This refresh token has expired.");
    }
    if (args.resource !== undefined && normalizeResource(args.resource) !== token.resource) {
      return tokenError("invalid_target", "resource does not match the authorization.");
    }
    const access = await grantAccess(ctx, grant);
    if (!access) {
      await revokeGrantRow(ctx, grant, undefined, "the person who consented left the workspace");
      return tokenError("invalid_grant", "The person who consented can no longer open this workspace.");
    }
    await ctx.db.patch(token._id, {
      rotatedAt: now,
      expiresAt: Math.min(token.expiresAt, now + ROTATED_REFRESH_TOKEN_TTL_MS),
    });
    const offlineAccess = token.offlineAccess === true;
    await insertTokenPair(
      ctx,
      grant,
      token.resource,
      offlineAccess,
      args.accessTokenHash,
      args.newRefreshTokenHash
    );
    await ctx.db.patch(client._id, { updatedAt: now });
    return { ok: true, scope: access, offlineAccess, expiresIn: ACCESS_TOKEN_TTL_MS / 1000 };
  },
});

/**
 * Token revocation (RFC 7009). A refresh token revokes its whole authorization, an access
 * token only itself. An unknown token is not an error; a token of another client is.
 */
export const revokeToken = internalMutation({
  args: { tokenHash: v.string(), clientId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    const token = await ctx.db
      .query("oauthTokens")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", args.tokenHash))
      .first();
    if (!token) {
      return { ok: true };
    }
    const grant = await ctx.db.get(token.grantId);
    if (args.clientId !== undefined) {
      const client = await clientByClientId(ctx, args.clientId);
      if (!client || !grant || grant.oauthClientId !== client._id) {
        return { ok: false };
      }
    }
    if (token.kind === "refresh" && grant) {
      await revokeGrantRow(ctx, grant, undefined, "revoked by the client");
    } else {
      await ctx.db.delete(token._id);
    }
    return { ok: true };
  },
});

export type AuthenticatedAccessToken = {
  keyId: Id<"apiKeys">;
  keyName: string;
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  scope: ApiKeyScope;
  lastUsedAt: number | null;
};

/**
 * The authorization of a valid access token for this resource, as a key's authentication
 * returns it, or null when the token is unknown, expired, for another resource, or its
 * authorization was revoked or no longer holds. `now` is an argument: a cached result must
 * not accept a token past its expiry.
 */
export const authenticateAccessToken = internalQuery({
  args: { tokenHash: v.string(), resource: v.string(), now: v.number() },
  handler: async (ctx, args): Promise<AuthenticatedAccessToken | null> => {
    const token = await ctx.db
      .query("oauthTokens")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", args.tokenHash))
      .first();
    if (
      !token ||
      token.kind !== "access" ||
      !hashesMatch(args.tokenHash, token.tokenHash) ||
      token.expiresAt <= args.now ||
      token.resource !== args.resource
    ) {
      return null;
    }
    const grant = await ctx.db.get(token.grantId);
    if (!grant || grant.kind !== "oauth" || grant.revokedAt !== undefined) {
      return null;
    }
    const workspace = await ctx.db.get(grant.workspaceId);
    const scope = workspace ? await grantAccess(ctx, grant) : null;
    if (!workspace || !scope) {
      return null;
    }
    return {
      keyId: grant._id,
      keyName: grant.name,
      workspaceId: grant.workspaceId,
      workspaceName: workspace.name,
      scope,
      lastUsedAt: grant.lastUsedAt ?? null,
    };
  },
});

// ---- Authorizations in Settings ----

export type OAuthGrantSummary = {
  _id: Id<"apiKeys">;
  name: string;
  host: string;
  verified: boolean;
  scope: ApiKeyScope;
  createdAt: number;
  createdByName: string | null;
  mine: boolean;
  lastUsedAt: number | null;
  revokedAt: number | null;
};

/**
 * Apps connected to a workspace by OAuth: all of them for a member who manages integrations,
 * else the member's own. Active ones first, then the most recently revoked.
 */
export const listGrants = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<OAuthGrantSummary[]> => {
    const membership = await membershipOf(ctx, ctx.user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    const seesAll = memberHasPermission(
      { role: membership.role as Role, permissions: membership.permissions },
      WRITE_PERMISSION
    );
    const active = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "oauth").eq("revokedAt", undefined)
      )
      .order("desc")
      .take(MAX_ACTIVE_GRANTS_PER_WORKSPACE);
    const revoked = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "oauth").gt("revokedAt", 0)
      )
      .order("desc")
      .take(MAX_LISTED_REVOKED);
    const grants = [...active, ...revoked].filter(
      (grant) => seesAll || grant.createdBy === ctx.user._id
    );
    const names = new Map<Id<"users">, string | null>();
    const result: OAuthGrantSummary[] = [];
    for (const grant of grants) {
      if (!names.has(grant.createdBy)) {
        const user = await ctx.db.get(grant.createdBy);
        names.set(grant.createdBy, user?.name ?? user?.email ?? null);
      }
      const client = grant.oauthClientId ? await ctx.db.get(grant.oauthClientId) : null;
      result.push({
        _id: grant._id,
        name: grant.name,
        host: grant.prefix,
        verified: client ? knownClientOf(client) !== null : false,
        scope: grant.scope,
        createdAt: grant.createdAt,
        createdByName: names.get(grant.createdBy) ?? null,
        mine: grant.createdBy === ctx.user._id,
        lastUsedAt: grant.lastUsedAt ?? null,
        revokedAt: grant.revokedAt ?? null,
      });
    }
    return result;
  },
});

/**
 * Revokes a connected app at once: by the person who connected it, or by a member who
 * manages integrations. Allowed in a read-only workspace, like revoking a key.
 */
export const revokeGrant = authMutation({
  args: { workspaceId: v.id("workspaces"), grantId: v.id("apiKeys") },
  handler: async (ctx, args): Promise<null> => {
    const grant = await ctx.db.get(args.grantId);
    if (!grant || grant.kind !== "oauth" || grant.workspaceId !== args.workspaceId) {
      throwNotFound("Connected app");
    }
    const membership = await membershipOf(ctx, ctx.user._id, args.workspaceId);
    const manages =
      membership !== null &&
      memberHasPermission(
        { role: membership.role as Role, permissions: membership.permissions },
        WRITE_PERMISSION
      );
    if (!membership || (!manages && grant.createdBy !== ctx.user._id)) {
      throwPermissionDenied(WRITE_PERMISSION);
    }
    await revokeGrantRow(ctx, grant, ctx.user._id, "revoked in Settings");
    return null;
  },
});

// ---- Cleanup ----

const PURGE_EXPIRED_REF = makeFunctionReference<"mutation", Record<string, never>, null>(
  "oauth:purgeExpired"
) as unknown as FunctionReference<"mutation", "internal", Record<string, never>, null>;

/**
 * Deletes expired tokens, codes and requests, clients unused for long, and clients that never
 * exchanged a code after a day unused. Run by a cron.
 */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const now = Date.now();
    let full = false;
    const tokens = await ctx.db
      .query("oauthTokens")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", now))
      .take(PURGE_BATCH);
    const codes = await ctx.db
      .query("oauthAuthorizationCodes")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", now))
      .take(PURGE_BATCH);
    const requests = await ctx.db
      .query("oauthAuthorizationRequests")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", now))
      .take(PURGE_BATCH);
    const clients = await ctx.db
      .query("oauthClients")
      .withIndex("by_updated_at", (q) => q.lt("updatedAt", now - CLIENT_RETENTION_MS))
      .take(PURGE_BATCH);
    const unusedClients = await ctx.db
      .query("oauthClients")
      .withIndex("by_used_at_and_updated_at", (q) =>
        q.eq("usedAt", undefined).lt("updatedAt", now - UNUSED_CLIENT_RETENTION_MS)
      )
      .take(PURGE_BATCH);
    // A client can be in both lists: each is deleted once
    const deleted = new Set<string>();
    for (const batch of [tokens, codes, requests, clients, unusedClients]) {
      for (const row of batch) {
        if (deleted.has(row._id)) continue;
        deleted.add(row._id);
        await ctx.db.delete(row._id);
      }
      full = full || batch.length === PURGE_BATCH;
    }
    if (full) {
      await ctx.scheduler.runAfter(0, PURGE_EXPIRED_REF, {});
    }
    return null;
  },
});
