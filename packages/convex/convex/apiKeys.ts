// Workspace API keys (#32), first brick of the public API (#33) and of the MCP server (#35).
//
// The key is generated in an action, where randomness is not replayable, and handed back to
// the caller once. Only its SHA-256 fingerprint reaches a mutation and the database. Requests
// authenticate with `authenticateApiKeyRequest`, which hashes the bearer key before calling
// `authenticate`: the key itself is never a function argument, stored or logged.
// `authenticate` is a query: a request writes to the key only to record its last use, at most
// once a minute (`touch`), so concurrent requests do not conflict on the key document.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { authAction, authMutation, authQuery } from "./lib/authWrappers";
import {
  generateApiKey,
  hashApiKey,
  hashesMatch,
  isWellFormedApiKey,
  readBearerKey,
  type ApiKeyAuth,
  type ApiKeyScope,
} from "./lib/apiKeys";
import { fingerprint, isAccessToken } from "./lib/oauth";
import { getWorkspaceMembership, hasPermission, requirePermission } from "./permissions";
import { logAudit } from "./auditLogs";
import { createError, throwNotFound, throwPermissionDenied } from "./utils/errors";

const PERMISSION = "settings.integrations" as const;
const MAX_ACTIVE_KEYS = 20;
const MAX_LISTED_KEYS = 100;
const MAX_NAME_LENGTH = 60;
// Precision of `lastUsedAt`: one write per key and per minute at most, whatever the traffic
const LAST_USED_PRECISION_MS = 60_000;

const scopeValidator = v.union(v.literal("read"), v.literal("read_write"));

export type ApiKeySummary = {
  _id: Id<"apiKeys">;
  name: string;
  prefix: string;
  scope: ApiKeyScope;
  createdAt: number;
  createdByName: string | null;
  lastUsedAt: number | null;
  revokedAt: number | null;
};

export type CreatedApiKey = {
  keyId: Id<"apiKeys">;
  // Shown once by the app, never returned again
  key: string;
  prefix: string;
};

type InsertKeyArgs = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  name: string;
  scope: ApiKeyScope;
  prefix: string;
  keyHash: string;
};

const INSERT_KEY_REF = makeFunctionReference<"mutation", InsertKeyArgs, Id<"apiKeys">>(
  "apiKeys:insertKey"
) as unknown as FunctionReference<"mutation", "internal", InsertKeyArgs, Id<"apiKeys">>;

type AuthenticatedKey = ApiKeyAuth & { lastUsedAt: number | null };

const AUTHENTICATE_REF = makeFunctionReference<
  "query",
  { keyHash: string },
  AuthenticatedKey | null
>("apiKeys:authenticate") as unknown as FunctionReference<
  "query",
  "internal",
  { keyHash: string },
  AuthenticatedKey | null
>;

const TOUCH_REF = makeFunctionReference<"mutation", { keyId: Id<"apiKeys"> }, null>(
  "apiKeys:touch"
) as unknown as FunctionReference<"mutation", "internal", { keyId: Id<"apiKeys"> }, null>;

function lastUseIsStale(lastUsedAt: number | null | undefined, now: number): boolean {
  return lastUsedAt === null || lastUsedAt === undefined || now - lastUsedAt >= LAST_USED_PRECISION_MS;
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
    throw createError(
      "INVALID_INPUT",
      `Give the key a name of 1 to ${MAX_NAME_LENGTH} characters.`
    );
  }
  return trimmed;
}

/**
 * Keys of a workspace: every active key, newest first, then the most recently revoked ones.
 * An active key is always listed, however many keys were revoked since. Never the fingerprint.
 * null for a member without the permission (the settings page renders the section for every
 * admin, whose custom permissions can leave it out); a non-member is still refused.
 */
export const list = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<ApiKeySummary[] | null> => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, PERMISSION))) {
      if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
        throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
      }
      return null;
    }
    // OAuth authorizations (#270) are rows of this table too, listed apart (oauth:listGrants)
    const active = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", undefined).eq("revokedAt", undefined)
      )
      .order("desc")
      .take(MAX_LISTED_KEYS);
    const revoked = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", undefined).gt("revokedAt", 0)
      )
      .order("desc")
      .take(MAX_LISTED_KEYS);
    const keys = [...active, ...revoked];
    const creatorNames = new Map<Id<"users">, string | null>();
    for (const key of keys) {
      if (!creatorNames.has(key.createdBy)) {
        const creator = await ctx.db.get(key.createdBy);
        creatorNames.set(key.createdBy, creator?.name ?? creator?.email ?? null);
      }
    }
    return keys.map((key) => ({
      _id: key._id,
      name: key.name,
      prefix: key.prefix,
      scope: key.scope,
      createdAt: key.createdAt,
      createdByName: creatorNames.get(key.createdBy) ?? null,
      lastUsedAt: key.lastUsedAt ?? null,
      revokedAt: key.revokedAt ?? null,
    }));
  },
});

/** Creates a key and returns it in full, the only time it can be read. */
export const create = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    scope: scopeValidator,
  },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<CreatedApiKey> => {
    const name = normalizeName(args.name);
    const { key, prefix } = generateApiKey();
    const keyHash = await hashApiKey(key);
    const keyId = await ctx.runMutation(INSERT_KEY_REF, {
      workspaceId: args.workspaceId,
      userId: ctx.user._id,
      name,
      scope: args.scope,
      prefix,
      keyHash,
    });
    return { keyId, key, prefix };
  },
});

export const insertKey = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    name: v.string(),
    scope: scopeValidator,
    prefix: v.string(),
    keyHash: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"apiKeys">> => {
    // Checked again inside the transaction; refuses a read-only workspace too
    await requirePermission(ctx, args.userId, args.workspaceId, PERMISSION);
    const name = normalizeName(args.name);
    const active = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", undefined).eq("revokedAt", undefined)
      )
      .take(MAX_ACTIVE_KEYS);
    if (active.length >= MAX_ACTIVE_KEYS) {
      throw createError(
        "CONFLICT",
        `A workspace can have ${MAX_ACTIVE_KEYS} active keys. Revoke one you no longer use.`
      );
    }
    const keyId = await ctx.db.insert("apiKeys", {
      workspaceId: args.workspaceId,
      name,
      prefix: args.prefix,
      keyHash: args.keyHash,
      scope: args.scope,
      createdBy: args.userId,
      createdAt: Date.now(),
    });
    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: args.userId,
      actorType: "user",
      action: "integration.created",
      resourceType: "api_key",
      resourceId: keyId,
      metadata: { name, prefix: args.prefix, scope: args.scope },
    });
    return keyId;
  },
});

/** Revokes a key at once. Allowed in a read-only workspace: a leaked key must stop working. */
export const revoke = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    keyId: v.id("apiKeys"),
  },
  handler: async (ctx, args): Promise<null> => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, PERMISSION))) {
      throwPermissionDenied(PERMISSION);
    }
    const key = await ctx.db.get(args.keyId);
    // An OAuth authorization is revoked with oauth:revokeGrant, which also deletes its tokens
    if (!key || key.workspaceId !== args.workspaceId || key.kind === "oauth") {
      throwNotFound("API key");
    }
    if (key.revokedAt !== undefined) {
      return null;
    }
    await ctx.db.patch(key._id, { revokedAt: Date.now(), revokedBy: ctx.user._id });
    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "integration.revoked",
      resourceType: "api_key",
      resourceId: key._id,
      metadata: { name: key.name, prefix: key.prefix },
    });
    return null;
  },
});

/**
 * Workspace and scope of the key with this fingerprint, or null when the key is unknown,
 * revoked or its workspace is gone. A query: it writes nothing (see `touch`).
 */
export const authenticate = internalQuery({
  args: { keyHash: v.string() },
  handler: async (ctx, args): Promise<AuthenticatedKey | null> => {
    const key = await ctx.db
      .query("apiKeys")
      .withIndex("by_key_hash", (q) => q.eq("keyHash", args.keyHash))
      .first();
    if (
      !key ||
      key.keyHash === undefined ||
      !hashesMatch(args.keyHash, key.keyHash) ||
      key.revokedAt !== undefined
    ) {
      return null;
    }
    const workspace = await ctx.db.get(key.workspaceId);
    if (!workspace) {
      return null;
    }
    return {
      keyId: key._id,
      keyName: key.name,
      workspaceId: key.workspaceId,
      workspaceName: workspace.name,
      scope: key.scope,
      lastUsedAt: key.lastUsedAt ?? null,
    };
  },
});

/** Records the last use of a key, to the minute: at most one write per key and per minute. */
export const touch = internalMutation({
  args: { keyId: v.id("apiKeys") },
  handler: async (ctx, args): Promise<null> => {
    const key = await ctx.db.get(args.keyId);
    const now = Date.now();
    if (key && key.revokedAt === undefined && lastUseIsStale(key.lastUsedAt, now)) {
      await ctx.db.patch(key._id, { lastUsedAt: now });
    }
    return null;
  },
});

type AccessTokenArgs = { tokenHash: string; resource: string; now: number };

const AUTHENTICATE_ACCESS_TOKEN_REF = makeFunctionReference<
  "query",
  AccessTokenArgs,
  AuthenticatedKey | null
>("oauth:authenticateAccessToken") as unknown as FunctionReference<
  "query",
  "internal",
  AccessTokenArgs,
  AuthenticatedKey | null
>;

/**
 * Authenticates an HTTP request by its `Authorization: Bearer <key>` header. Returns null for
 * a missing, malformed, unknown or revoked key. For HTTP actions of the public API and MCP.
 * It does not check whether the workspace is read-only: a write operation must still call
 * `assertWorkspaceWritable`, whatever the scope of the key.
 *
 * With `oauthResource` (the MCP server, #270), an OAuth access token issued for that resource
 * is accepted too. Without it (the REST API), access tokens are refused: they are issued for
 * the MCP server only.
 */
export async function authenticateApiKeyRequest(
  ctx: { runQuery: unknown; runMutation: unknown },
  headers: Headers,
  options: { oauthResource?: string } = {}
): Promise<ApiKeyAuth | null> {
  const key = readBearerKey(headers);
  if (!key) {
    return null;
  }
  const runQuery = ctx.runQuery as <Args extends Record<string, unknown>>(
    ref: FunctionReference<"query", "internal", Args, AuthenticatedKey | null>,
    args: Args
  ) => Promise<AuthenticatedKey | null>;
  let authenticated: AuthenticatedKey | null;
  if (isAccessToken(key)) {
    if (!options.oauthResource) {
      return null;
    }
    authenticated = await runQuery(AUTHENTICATE_ACCESS_TOKEN_REF, {
      tokenHash: await fingerprint(key),
      resource: options.oauthResource,
      now: Date.now(),
    });
  } else if (isWellFormedApiKey(key)) {
    authenticated = await runQuery(AUTHENTICATE_REF, { keyHash: await hashApiKey(key) });
  } else {
    return null;
  }
  if (!authenticated) {
    return null;
  }
  const { lastUsedAt, ...auth } = authenticated;
  if (lastUseIsStale(lastUsedAt, Date.now())) {
    const runMutation = ctx.runMutation as (
      ref: typeof TOUCH_REF,
      args: { keyId: Id<"apiKeys"> }
    ) => Promise<null>;
    await runMutation(TOUCH_REF, { keyId: auth.keyId });
  }
  return auth;
}
