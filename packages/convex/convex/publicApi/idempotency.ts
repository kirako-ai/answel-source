// `Idempotency-Key` of the public API (#33). A POST that creates or sends something, sent
// again with the same key within 24 hours, gets the first response back instead of acting
// twice: an agent that retries after a timeout does not send the visitor the same reply twice.
// The same key with another request is refused (409). A key belongs to the API key that sent
// it: two API keys of a workspace can use the same Idempotency-Key without meeting. Checked
// and stored in the same transaction as the write itself.

import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { apiError } from "./errors";

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
// A response body larger than this, in UTF-8 bytes, is not kept: a document holds 1 MiB at
// most. Sending the request again then answers 409 `idempotency_response_unavailable`.
export const MAX_STORED_BODY_BYTES = 700 * 1024;

export type StoredResponse = { status: number; body: unknown };

/**
 * SHA-256 (hex) of the operation and its input: a fixed size whatever the request, so the row
 * stays under the document limit. Computed in the HTTP action, which has the input.
 */
export async function requestFingerprint(operationId: string, input: unknown): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify({ operationId, input }));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** The response stored for this key, or null when the request must run. */
export async function findIdempotentResponse(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    keyId: Id<"apiKeys">;
    key: string;
    fingerprint: string;
    now: number;
  }
): Promise<StoredResponse | null> {
  const existing = await ctx.db
    .query("apiIdempotencyKeys")
    .withIndex("by_workspace_and_key_id_and_key", (q) =>
      q.eq("workspaceId", args.workspaceId).eq("keyId", args.keyId).eq("key", args.key)
    )
    .unique();
  if (!existing) {
    return null;
  }
  if (existing.expiresAt <= args.now) {
    await ctx.db.delete(existing._id);
    return null;
  }
  if (existing.fingerprint !== args.fingerprint) {
    throw apiError(
      409,
      "idempotency_key_reused",
      "This Idempotency-Key was already used for another request.",
      null
    );
  }
  if (existing.body === undefined) {
    throw apiError(
      409,
      "idempotency_response_unavailable",
      "This request was already processed; its response is too large to be sent again.",
      null
    );
  }
  return { status: existing.status, body: JSON.parse(existing.body) };
}

export async function storeIdempotentResponse(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    keyId: Id<"apiKeys">;
    key: string;
    operationId: string;
    fingerprint: string;
    response: StoredResponse;
    now: number;
  }
): Promise<void> {
  const body = JSON.stringify(args.response.body);
  await ctx.db.insert("apiIdempotencyKeys", {
    workspaceId: args.workspaceId,
    keyId: args.keyId,
    key: args.key,
    operationId: args.operationId,
    fingerprint: args.fingerprint,
    status: args.response.status,
    ...(utf8Length(body) <= MAX_STORED_BODY_BYTES ? { body } : {}),
    createdAt: args.now,
    expiresAt: args.now + IDEMPOTENCY_TTL_MS,
  });
}

const PURGE_BATCH = 500;

const PURGE_EXPIRED_REF = makeFunctionReference<"mutation", Record<string, never>, null>(
  "publicApi/idempotency:purgeExpired"
) as unknown as FunctionReference<"mutation", "internal", Record<string, never>, null>;

/** Deletes the responses kept more than 24 hours, a batch at a time. Run by a cron. */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const expired = await ctx.db
      .query("apiIdempotencyKeys")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", Date.now()))
      .take(PURGE_BATCH);
    for (const row of expired) {
      await ctx.db.delete(row._id);
    }
    if (expired.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(0, PURGE_EXPIRED_REF, {});
    }
    return null;
  },
});
