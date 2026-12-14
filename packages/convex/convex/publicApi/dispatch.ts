// Runs a route of the public API (#33) in one query (reads) or one mutation (writes), so that
// a request sees and changes the data in a single transaction. Called by the HTTP action
// (http.ts) once the key, its scope, the rate limit and the input are checked.
//
// A write also: refuses a read-only workspace (except the routes allowed in that state),
// replays the response stored for a reused `Idempotency-Key`, and is recorded in the audit
// log as done by the API, with the key's name.

import { v } from "convex/values";
import { internalMutation, internalQuery, type QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { assertWorkspaceWritable } from "../billing/access";
import { logAudit } from "../auditLogs";
import { grantAccess } from "../oauth";
import { resolveActingMember } from "./authors";
import { apiError } from "./errors";
import { findIdempotentResponse, storeIdempotentResponse } from "./idempotency";
import { ApiResponse, type ApiCallContext, type ApiRoute } from "./route";
import { getRoute } from "./routes";

export type DispatchResult = { status: number; body: unknown; replayed: boolean };

const callArgs = {
  operationId: v.string(),
  workspaceId: v.id("workspaces"),
  keyId: v.id("apiKeys"),
  requestId: v.string(),
  // The input validated by the HTTP action (path, query, body), as JSON
  inputJson: v.string(),
};

async function callContext(
  ctx: Pick<QueryCtx, "db">,
  args: {
    workspaceId: Id<"workspaces">;
    keyId: Id<"apiKeys">;
    requestId: string;
    generatedSecret?: string;
  }
): Promise<ApiCallContext> {
  const key = await ctx.db.get(args.keyId);
  // Revoked between the authentication and now: refused like an unknown key
  if (!key || key.revokedAt !== undefined || key.workspaceId !== args.workspaceId) {
    throw apiError(401, "invalid_api_key", "Missing, invalid or revoked API key.");
  }
  if (key.kind === "oauth") {
    // An OAuth authorization (#270) acts as the person who granted it, while it holds
    const scope = await grantAccess(ctx, key);
    if (!scope) {
      throw apiError(401, "invalid_api_key", "Missing, invalid or revoked API key.");
    }
    return {
      workspaceId: key.workspaceId,
      keyId: key._id,
      keyName: key.name,
      scope,
      actorId: key.createdBy,
      requestId: args.requestId,
    };
  }
  const actorId = await resolveActingMember(ctx, key);
  if (!actorId) {
    throw apiError(500, "internal_error", "The workspace has no owner.");
  }
  return {
    workspaceId: key.workspaceId,
    keyId: key._id,
    keyName: key.name,
    scope: key.scope,
    actorId,
    requestId: args.requestId,
    ...(args.generatedSecret ? { generatedSecret: args.generatedSecret } : {}),
  };
}

function routeOfKind<K extends ApiRoute["kind"]>(
  operationId: string,
  kind: K
): Extract<ApiRoute, { kind: K }> {
  const route = getRoute(operationId);
  if (!route || route.kind !== kind) {
    throw new Error(`No ${kind} route ${operationId}`);
  }
  return route as Extract<ApiRoute, { kind: K }>;
}

function toResult(route: ApiRoute, value: unknown): DispatchResult {
  if (value instanceof ApiResponse) {
    return { status: value.status, body: value.body, replayed: false };
  }
  return { status: route.successStatus ?? 200, body: value, replayed: false };
}

export const read = internalQuery({
  args: callArgs,
  handler: async (ctx, args): Promise<DispatchResult> => {
    const route = routeOfKind(args.operationId, "read");
    const api = await callContext(ctx, args);
    return toResult(route, await route.handler(ctx, api, JSON.parse(args.inputJson)));
  },
});

export const write = internalMutation({
  args: {
    ...callArgs,
    idempotencyKey: v.optional(v.string()),
    // SHA-256 of the request, computed by the HTTP action; sent with an idempotency key
    fingerprint: v.optional(v.string()),
    // Signing secret drawn by the HTTP action for a route that creates one (webhooks, #34)
    generatedSecret: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<DispatchResult> => {
    const route = routeOfKind(args.operationId, "write");
    const api = await callContext(ctx, args);
    if (!route.allowReadOnlyWorkspace) {
      await assertWorkspaceWritable(ctx, api.workspaceId);
    }

    const now = Date.now();
    const idempotencyKey = route.idempotent ? args.idempotencyKey : undefined;
    const fingerprint = args.fingerprint;
    if (idempotencyKey && !fingerprint) {
      throw new Error("An idempotency key needs the request fingerprint");
    }
    if (idempotencyKey && fingerprint) {
      const stored = await findIdempotentResponse(ctx, {
        workspaceId: api.workspaceId,
        keyId: api.keyId,
        key: idempotencyKey,
        fingerprint,
        now,
      });
      if (stored) {
        return { ...stored, replayed: true };
      }
    }

    const result = toResult(route, await route.handler(ctx, api, JSON.parse(args.inputJson)));

    if (idempotencyKey && fingerprint) {
      await storeIdempotentResponse(ctx, {
        workspaceId: api.workspaceId,
        keyId: api.keyId,
        key: idempotencyKey,
        operationId: route.operationId,
        fingerprint,
        response: { status: result.status, body: result.body },
        now,
      });
    }

    const body = result.body as { object?: unknown; id?: unknown } | null;
    await logAudit(ctx, {
      workspaceId: api.workspaceId,
      actorId: api.actorId,
      actorType: "api",
      action: "api.write",
      resourceType: typeof body?.object === "string" ? body.object : route.tag,
      resourceId: typeof body?.id === "string" ? body.id : undefined,
      metadata: {
        operation: route.operationId,
        keyId: api.keyId,
        keyName: api.keyName,
        requestId: api.requestId,
      },
    });
    return result;
  },
});
