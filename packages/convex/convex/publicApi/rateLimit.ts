// Rate limits of the public API (#33): 600 requests a minute per workspace, all keys together,
// and 60 a minute for search (decision of 2026-12-13).
//
// Fixed one-minute windows. Each limit is split into shards: a request picks two shards at
// random and counts on the less used one ("power of two choices"), so concurrent requests
// rarely write the same document. The limit is approximate near its edge: a request can be
// refused when the two shards it drew are full while others still have room.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export const RATE_LIMIT_WINDOW_MS = 60_000;

export type RateLimitBucket = "default" | "search";

export const RATE_LIMITS: Record<RateLimitBucket, { limit: number; shards: number }> = {
  default: { limit: 600, shards: 10 },
  search: { limit: 60, shards: 2 },
};

export type RateLimitResult = {
  allowed: boolean;
  // The limit of the most constrained bucket, for the RateLimit-* headers
  limit: number;
  remaining: number;
  resetAt: number;
};

function pickShards(shards: number): number[] {
  const first = Math.floor(Math.random() * shards);
  if (shards === 1) {
    return [first];
  }
  const second = (first + 1 + Math.floor(Math.random() * (shards - 1))) % shards;
  return [first, second];
}

async function consumeBucket(
  ctx: MutationCtx,
  // Absent for a counter of the anonymous OAuth endpoints (#270)
  workspaceId: Id<"workspaces"> | undefined,
  bucket: string,
  { limit, shards }: { limit: number; shards: number },
  windowStart: number
): Promise<{ allowed: boolean; remaining: number; limit: number }> {
  const perShard = Math.ceil(limit / shards);
  const candidates = await Promise.all(
    pickShards(shards).map(async (shard) => ({
      shard,
      doc: await ctx.db
        .query("apiRateLimits")
        .withIndex("by_workspace_and_bucket_and_window_start_and_shard", (q) =>
          q
            .eq("workspaceId", workspaceId)
            .eq("bucket", bucket)
            .eq("windowStart", windowStart)
            .eq("shard", shard)
        )
        .unique(),
    }))
  );
  candidates.sort((left, right) => (left.doc?.count ?? 0) - (right.doc?.count ?? 0));
  const chosen = candidates[0];
  const used = candidates.reduce((sum, candidate) => sum + (candidate.doc?.count ?? 0), 0);
  // Estimate of the whole window from the shards read
  const estimatedUsed = Math.round((used * shards) / candidates.length);
  const count = chosen.doc?.count ?? 0;
  if (count >= perShard) {
    return { allowed: false, remaining: 0, limit };
  }
  if (chosen.doc) {
    await ctx.db.patch(chosen.doc._id, { count: count + 1 });
  } else {
    await ctx.db.insert("apiRateLimits", {
      workspaceId,
      bucket,
      windowStart,
      shard: chosen.shard,
      count: 1,
    });
  }
  return { allowed: true, remaining: Math.max(0, limit - estimatedUsed - 1), limit };
}

/** Counts one request against each bucket, or refuses it when one of them is full. */
export async function consumeRateLimit(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  buckets: RateLimitBucket[],
  now: number = Date.now()
): Promise<RateLimitResult> {
  const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
  const resetAt = windowStart + RATE_LIMIT_WINDOW_MS;
  let reported = { limit: RATE_LIMITS.default.limit, remaining: RATE_LIMITS.default.limit };
  for (const bucket of buckets) {
    const result = await consumeBucket(ctx, workspaceId, bucket, RATE_LIMITS[bucket], windowStart);
    if (!result.allowed) {
      // The buckets after this one are not counted: search is checked before the general one
      return { allowed: false, limit: result.limit, remaining: 0, resetAt };
    }
    if (result.remaining / result.limit <= reported.remaining / reported.limit) {
      reported = { limit: result.limit, remaining: result.remaining };
    }
  }
  return { allowed: true, ...reported, resetAt };
}

/**
 * Counts one request of an anonymous OAuth endpoint (#270) against `bucket`, a counter of no
 * workspace, or refuses it when the window's limit is reached.
 */
export async function consumeAnonymousRateLimit(
  ctx: MutationCtx,
  bucket: string,
  limits: { limit: number; shards: number },
  now: number = Date.now()
): Promise<boolean> {
  const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
  const result = await consumeBucket(ctx, undefined, bucket, limits, windowStart);
  return result.allowed;
}

export const consume = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    buckets: v.array(v.union(v.literal("default"), v.literal("search"))),
  },
  handler: async (ctx, args): Promise<RateLimitResult> => {
    return await consumeRateLimit(ctx, args.workspaceId, args.buckets);
  },
});

const PURGE_BATCH = 500;

const PURGE_EXPIRED_REF = makeFunctionReference<"mutation", Record<string, never>, null>(
  "publicApi/rateLimit:purgeExpired"
) as unknown as FunctionReference<"mutation", "internal", Record<string, never>, null>;

/** Deletes the counters of past windows, a batch at a time. Run by a cron. */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const before = Date.now() - 2 * RATE_LIMIT_WINDOW_MS;
    const expired = await ctx.db
      .query("apiRateLimits")
      .withIndex("by_window_start", (q) => q.lt("windowStart", before))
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
