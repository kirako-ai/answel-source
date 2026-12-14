// Dispatcher of the webhook deliveries (#34). A delivery waits in the database (status
// "pending", due at `nextAttemptAt`); a passage of the dispatcher starts the attempts that are
// due, at most MAX_CONCURRENT_ATTEMPTS at once for the whole backend and
// MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE for one workspace, so that the webhooks never hold the
// places of the other scheduled functions (AI agent, translations, notifications, e-mails).
//
// A passage runs when an event is emitted, when an attempt ends, when the next attempt is due,
// and every minute (cron) in case one was missed. It always starts again from the database: an
// attempt whose action failed without reporting back is found when its lease ends, recorded as
// a failed attempt, and the delivery goes on with its next attempt.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { logAudit } from "../auditLogs";
import {
  ATTEMPT_LEASE_MS,
  BACKLOG_CHECK_INTERVAL_MS,
  DISABLE_AFTER_FAILING_MS,
  DISPATCH_LANE_SCAN,
  DISPATCH_LANES,
  MAX_ATTEMPTS,
  MAX_CONCURRENT_ATTEMPTS,
  MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE,
  MAX_ERROR_BYTES,
  MAX_PENDING_DELIVERIES_PER_ENDPOINT,
  MAX_RESPONSE_BODY_BYTES,
  RETRY_DELAYS_MS,
  STUCK_AFTER_MS,
} from "./catalog";
import { isSuccessfulAttempt, truncateUtf8, type AttemptOutcome } from "./send";

export type DispatchClaim = { deliveryId: Id<"webhookDeliveries">; startedAt: number };

type EmptyArgs = Record<string, never>;
type AttemptArgs = DispatchClaim;
type EndpointArgs = { endpointId: Id<"webhookEndpoints"> };

const DISPATCH_REF = makeFunctionReference<"mutation", EmptyArgs, DispatchClaim[]>(
  "webhooks/dispatcher:dispatch"
) as unknown as FunctionReference<"mutation", "internal", EmptyArgs, DispatchClaim[]>;

const ATTEMPT_REF = makeFunctionReference<"action", AttemptArgs, null>(
  "webhooks/delivery:attempt"
) as unknown as FunctionReference<"action", "internal", AttemptArgs, null>;

const CHECK_BACKLOG_REF = makeFunctionReference<"mutation", EndpointArgs, null>(
  "webhooks/dispatcher:checkBacklog"
) as unknown as FunctionReference<"mutation", "internal", EndpointArgs, null>;

const NOTIFY_DISABLED_REF = makeFunctionReference<"action", EndpointArgs, null>(
  "webhooks/delivery:notifyDisabled"
) as unknown as FunctionReference<"action", "internal", EndpointArgs, null>;

/** The dispatcher lane of a workspace: the same for all its deliveries. */
export function laneOf(workspaceId: string): number {
  // FNV-1a, 32 bits
  let hash = 0x811c9dc5;
  for (let index = 0; index < workspaceId.length; index += 1) {
    hash ^= workspaceId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % DISPATCH_LANES;
}

/** Plans a passage of the dispatcher at once. */
export async function scheduleDispatch(ctx: Pick<MutationCtx, "scheduler">): Promise<void> {
  await ctx.scheduler.runAfter(0, DISPATCH_REF, {});
}

/** A pending delivery overdue by 10 minutes or more: "Resend" may replace it. */
export function isStuckDelivery(delivery: Doc<"webhookDeliveries">, now: number): boolean {
  return (
    delivery.status === "pending" &&
    delivery.nextAttemptAt !== undefined &&
    now - delivery.nextAttemptAt >= STUCK_AFTER_MS
  );
}

function toAttemptRecord(outcome: AttemptOutcome): Doc<"webhookDeliveries">["attempts"][number] {
  return {
    attemptedAt: outcome.attemptedAt,
    durationMs: outcome.durationMs,
    ...(outcome.statusCode !== undefined ? { statusCode: outcome.statusCode } : {}),
    ...(outcome.error !== undefined ? { error: truncateUtf8(outcome.error, MAX_ERROR_BYTES) } : {}),
    ...(outcome.responseBody !== undefined
      ? { responseBody: truncateUtf8(outcome.responseBody, MAX_RESPONSE_BODY_BYTES) }
      : {}),
  };
}

async function disableFailingEndpoint(
  ctx: MutationCtx,
  endpoint: Doc<"webhookEndpoints">,
  now: number
): Promise<void> {
  await ctx.db.patch(endpoint._id, {
    status: "disabled",
    disabledReason: "failing",
    disabledAt: now,
    updatedAt: now,
  });
  await logAudit(ctx, {
    workspaceId: endpoint.workspaceId,
    actorType: "system",
    action: "integration.disabled",
    resourceType: "webhook_endpoint",
    resourceId: endpoint._id,
    metadata: { url: endpoint.url, reason: "failing" },
  });
  await ctx.scheduler.runAfter(0, NOTIFY_DISABLED_REF, { endpointId: endpoint._id });
}

/**
 * Counts the pending deliveries of an endpoint again, at most once a minute. Once its queue is
 * full, `checkBacklog` counts again every minute by itself until it is not.
 */
async function planBacklogCheck(
  ctx: MutationCtx,
  endpoint: Doc<"webhookEndpoints">,
  now: number
): Promise<Partial<Doc<"webhookEndpoints">>> {
  if (
    endpoint.queueFullSince !== undefined ||
    (endpoint.backlogCheckedAt !== undefined &&
      now - endpoint.backlogCheckedAt < BACKLOG_CHECK_INTERVAL_MS)
  ) {
    return {};
  }
  await ctx.scheduler.runAfter(0, CHECK_BACKLOG_REF, { endpointId: endpoint._id });
  return { backlogCheckedAt: now };
}

/**
 * Writes the outcome of an attempt: success, a next attempt later (8 over about 45 hours), or
 * the end. An endpoint whose every attempt has failed for 3 days is disabled. An attempt lost
 * on our side (`interrupted`) counts for the delivery, not against the endpoint.
 */
export async function applyAttemptOutcome(
  ctx: MutationCtx,
  delivery: Doc<"webhookDeliveries">,
  outcome: AttemptOutcome,
  options: { interrupted?: boolean } = {}
): Promise<void> {
  const now = Date.now();
  const attempts = [...delivery.attempts, toAttemptRecord(outcome)];
  const endpoint = await ctx.db.get(delivery.endpointId);

  if (isSuccessfulAttempt(outcome)) {
    await ctx.db.patch(delivery._id, {
      status: "succeeded",
      attempts,
      nextAttemptAt: undefined,
      attemptStartedAt: undefined,
      updatedAt: now,
    });
    if (endpoint?.failingSince !== undefined) {
      await ctx.db.patch(endpoint._id, { failingSince: undefined });
    }
    return;
  }

  // A 410 Gone ends this delivery; a delivery sent again by hand has a single attempt
  const last =
    delivery.manual === true || outcome.statusCode === 410 || attempts.length >= MAX_ATTEMPTS;
  await ctx.db.patch(delivery._id, {
    ...(last ? { status: "failed" as const } : {}),
    attempts,
    nextAttemptAt: last ? undefined : now + RETRY_DELAYS_MS[attempts.length - 1],
    attemptStartedAt: undefined,
    updatedAt: now,
  });

  if (!endpoint) {
    return;
  }
  if (!options.interrupted && endpoint.status === "enabled") {
    if (endpoint.failingSince !== undefined && now - endpoint.failingSince >= DISABLE_AFTER_FAILING_MS) {
      await disableFailingEndpoint(ctx, endpoint, now);
      return;
    }
  }
  const patch: Partial<Doc<"webhookEndpoints">> = {
    ...(!options.interrupted && endpoint.status === "enabled" && endpoint.failingSince === undefined
      ? { failingSince: outcome.attemptedAt }
      : {}),
    // A failing endpoint is where pending deliveries pile up
    ...(await planBacklogCheck(ctx, endpoint, now)),
  };
  if (Object.keys(patch).length > 0) {
    await ctx.db.patch(endpoint._id, patch);
  }
}

/** Plans the next passage for the earliest delivery due later, once. */
async function planNextPassage(ctx: MutationCtx, now: number): Promise<void> {
  let next: number | undefined;
  for (let lane = 0; lane < DISPATCH_LANES; lane += 1) {
    // Earliest first: a retry, or the end of the lease of an attempt running now
    const head = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_status_and_lane_and_next_attempt_at", (q) =>
        q.eq("status", "pending").eq("lane", lane)
      )
      .first();
    if (head?.nextAttemptAt !== undefined) {
      next = next === undefined ? head.nextAttemptAt : Math.min(next, head.nextAttemptAt);
    }
  }
  // Due now but not started: the end of an attempt running now plans the passage that takes it
  if (next === undefined || next <= now) {
    return;
  }
  const state = await ctx.db.query("webhookDispatchState").first();
  if (state?.wakeAt !== undefined && state.wakeAt > now && state.wakeAt <= next) {
    return;
  }
  await ctx.scheduler.runAt(next, DISPATCH_REF, {});
  if (state) {
    await ctx.db.patch(state._id, { wakeAt: next });
  } else {
    await ctx.db.insert("webhookDispatchState", { wakeAt: next });
  }
}

/**
 * A passage: records the attempts lost (lease over), then starts the due deliveries, taking one
 * lane after the other, within the limits. Returns the attempts started.
 */
export const dispatch = internalMutation({
  args: {},
  handler: async (ctx): Promise<DispatchClaim[]> => {
    const now = Date.now();
    const running = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_status_and_attempt_started_at", (q) =>
        q.eq("status", "pending").gt("attemptStartedAt", now - ATTEMPT_LEASE_MS)
      )
      .take(MAX_CONCURRENT_ATTEMPTS);
    const perWorkspace = new Map<string, number>();
    const runningFor = (workspaceId: string) => perWorkspace.get(workspaceId) ?? 0;
    for (const delivery of running) {
      perWorkspace.set(delivery.workspaceId, runningFor(delivery.workspaceId) + 1);
    }
    let free = MAX_CONCURRENT_ATTEMPTS - running.length;

    const ready: Array<Array<Doc<"webhookDeliveries">>> = [];
    for (let lane = 0; lane < DISPATCH_LANES; lane += 1) {
      const due = await ctx.db
        .query("webhookDeliveries")
        .withIndex("by_status_and_lane_and_next_attempt_at", (q) =>
          q.eq("status", "pending").eq("lane", lane).lte("nextAttemptAt", now)
        )
        .take(DISPATCH_LANE_SCAN);
      const laneReady: Array<Doc<"webhookDeliveries">> = [];
      for (const delivery of due) {
        if (delivery.attemptStartedAt === undefined) {
          laneReady.push(delivery);
          continue;
        }
        // Lease over: the action never reported back (crashed, or lost by the platform)
        await applyAttemptOutcome(
          ctx,
          delivery,
          {
            attemptedAt: delivery.attemptStartedAt,
            durationMs: now - delivery.attemptStartedAt,
            error: "The attempt did not report back: counted as failed",
          },
          { interrupted: true }
        );
      }
      ready.push(laneReady);
    }

    // One delivery per lane in turn, from a lane that changes every second
    const claims: DispatchClaim[] = [];
    const firstLane = Math.floor(now / 1000) % DISPATCH_LANES;
    const positions = new Array<number>(DISPATCH_LANES).fill(0);
    let claimed = true;
    while (free > 0 && claimed) {
      claimed = false;
      for (let offset = 0; offset < DISPATCH_LANES && free > 0; offset += 1) {
        const lane = (firstLane + offset) % DISPATCH_LANES;
        const candidates = ready[lane];
        while (positions[lane] < candidates.length) {
          const delivery = candidates[positions[lane]];
          positions[lane] += 1;
          if (runningFor(delivery.workspaceId) >= MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE) {
            continue;
          }
          await ctx.db.patch(delivery._id, {
            attemptStartedAt: now,
            nextAttemptAt: now + ATTEMPT_LEASE_MS,
          });
          await ctx.scheduler.runAfter(0, ATTEMPT_REF, { deliveryId: delivery._id, startedAt: now });
          perWorkspace.set(delivery.workspaceId, runningFor(delivery.workspaceId) + 1);
          free -= 1;
          claims.push({ deliveryId: delivery._id, startedAt: now });
          claimed = true;
          break;
        }
      }
    }

    await planNextPassage(ctx, now);
    return claims;
  },
});

/**
 * Counts the pending deliveries of an endpoint (1,000 at most, about 10 MB at worst: 7 attempts
 * of 1.4 KB each) and marks the endpoint's queue full or not.
 */
export const checkBacklog = internalMutation({
  args: { endpointId: v.id("webhookEndpoints") },
  handler: async (ctx, args): Promise<null> => {
    const endpoint = await ctx.db.get(args.endpointId);
    if (!endpoint) {
      return null;
    }
    const now = Date.now();
    // Deliveries created before now only: the events emitted meanwhile do not conflict
    const pending = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_endpoint_id_and_status_and_created_at", (q) =>
        q.eq("endpointId", endpoint._id).eq("status", "pending").lt("createdAt", now)
      )
      .take(MAX_PENDING_DELIVERIES_PER_ENDPOINT);
    const full = pending.length >= MAX_PENDING_DELIVERIES_PER_ENDPOINT;
    if (full) {
      // Counted again in a minute, until the queue has room
      await ctx.db.patch(endpoint._id, {
        queueFullSince: endpoint.queueFullSince ?? now,
        backlogCheckedAt: now,
      });
      await ctx.scheduler.runAfter(BACKLOG_CHECK_INTERVAL_MS, CHECK_BACKLOG_REF, {
        endpointId: endpoint._id,
      });
    } else if (endpoint.queueFullSince !== undefined) {
      await ctx.db.patch(endpoint._id, { queueFullSince: undefined, backlogCheckedAt: now });
    }
    return null;
  },
});
