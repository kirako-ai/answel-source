import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalMutation, mutation, query, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { resolveVisitorFromSession } from "./widgetSessions";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission, requirePermission } from "./permissions";
import { eventPropertiesValidator } from "./validators";
import {
  scheduleSeriesEvaluateEnrollment,
  scheduleSeriesResumeWaitingForEvent,
} from "./series/scheduler";
import { createError } from "./utils/errors";

const AUTO_EVENT_TYPES = ["page_view", "screen_view", "session_start", "session_end"] as const;
type AutoEventType = (typeof AUTO_EVENT_TYPES)[number];

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_EVENTS = 100;

type InternalMutationRef<
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"mutation", "internal", Args, Return>;

type CheckAutoCompletionArgs = {
  visitorId: Id<"visitors">;
  workspaceId: Id<"workspaces">;
  eventName: string;
};

const CHECK_AUTO_COMPLETION_REF = makeFunctionReference<
  "mutation",
  CheckAutoCompletionArgs,
  unknown
>("checklists:checkAutoCompletion") as unknown as InternalMutationRef<CheckAutoCompletionArgs>;

function getShallowRunAfter(ctx: MutationCtx) {
  return ctx.scheduler.runAfter as <Args extends Record<string, unknown>, Return = unknown>(
    delayMs: number,
    functionRef: InternalMutationRef<Args, Return>,
    runArgs: Args
  ) => Promise<unknown>;
}

async function scheduleSeriesEventRuntime(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    source: "event" | "auto_event";
    eventName: string;
  }
): Promise<void> {
  await scheduleSeriesEvaluateEnrollment(ctx, {
    workspaceId: args.workspaceId,
    visitorId: args.visitorId,
    triggerContext: {
      source: args.source,
      eventName: args.eventName,
    },
  });

  await scheduleSeriesResumeWaitingForEvent(ctx, {
    workspaceId: args.workspaceId,
    visitorId: args.visitorId,
    eventName: args.eventName,
  });
}

export const track = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    name: v.string(),
    properties: v.optional(eventPropertiesValidator),
    url: v.optional(v.string()),
    sessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let resolvedVisitorId = args.visitorId;

    if (args.sessionToken) {
      const resolved = await resolveVisitorFromSession(ctx, {
        sessionToken: args.sessionToken,
        workspaceId: args.workspaceId,
      });
      resolvedVisitorId = resolved.visitorId;
    }

    if (!resolvedVisitorId) {
      throw createError("INVALID_INPUT", "Visitor ID required");
    }

    return await recordVisitorEvent(ctx, {
      workspaceId: args.workspaceId,
      visitorId: resolvedVisitorId,
      name: args.name,
      properties: args.properties,
      url: args.url,
      sessionId: args.sessionId,
    });
  },
});

/**
 * Records an event sent for a visitor (`manual`): it can complete checklist tasks and trigger
 * or resume series. Shared by `track` and the public API (#33).
 */
export async function recordVisitorEvent(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    name: string;
    properties?: Doc<"events">["properties"];
    url?: string;
    sessionId?: string;
  }
): Promise<Id<"events">> {
  const resolvedVisitorId = args.visitorId;
  const eventId = await ctx.db.insert("events", {
    workspaceId: args.workspaceId,
    visitorId: resolvedVisitorId,
    name: args.name,
    properties: args.properties,
    timestamp: Date.now(),
    url: args.url,
    sessionId: args.sessionId,
    eventType: "manual",
  });

  // Trigger checklist auto-completion check
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, CHECK_AUTO_COMPLETION_REF, {
    visitorId: resolvedVisitorId,
    workspaceId: args.workspaceId,
    eventName: args.name,
  });

  await scheduleSeriesEventRuntime(ctx, {
    workspaceId: args.workspaceId,
    visitorId: resolvedVisitorId,
    source: "event",
    eventName: args.name,
  });

  return eventId;
}

// Batched events from the widget (#148): one call carries the page views and events
// of a session, sent every few seconds and on page exit. Same checks as track and
// trackAutoEvent: a valid widget session token, and the auto-event rate limit.
export const MAX_EVENT_BATCH_ITEMS = 50;
const MAX_EVENT_AGE_MS = 5 * 60 * 1000;

const eventBatchItemValidator = v.object({
  type: v.union(
    v.literal("event"),
    v.literal("page_view"),
    v.literal("screen_view"),
    v.literal("session_start"),
    v.literal("session_end")
  ),
  name: v.optional(v.string()),
  url: v.optional(v.string()),
  properties: v.optional(eventPropertiesValidator),
  // How long ago the event happened on the client, to keep its order and time.
  ageMs: v.optional(v.number()),
});

const eventBatchArgs = {
  workspaceId: v.id("workspaces"),
  sessionToken: v.string(),
  sessionId: v.optional(v.string()),
  items: v.array(eventBatchItemValidator),
};

type EventBatchArgs = {
  workspaceId: Id<"workspaces">;
  sessionToken: string;
  sessionId?: string;
  items: Array<{
    type: "event" | AutoEventType;
    name?: string;
    url?: string;
    properties?: Record<string, string | number | boolean | null | Array<string | number>>;
    ageMs?: number;
  }>;
};

async function trackEventBatch(ctx: MutationCtx, args: EventBatchArgs) {
  if (args.items.length > MAX_EVENT_BATCH_ITEMS) {
    throw createError("INVALID_INPUT", `At most ${MAX_EVENT_BATCH_ITEMS} events per batch`);
  }
  const { visitorId } = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: args.workspaceId,
  });

  const now = Date.now();
  const recentEvents = await ctx.db
    .query("events")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .filter((q) => q.gte(q.field("timestamp"), now - RATE_LIMIT_WINDOW_MS))
    .collect();
  let autoEventCount = recentEvents.filter(
    (e) => e.eventType && AUTO_EVENT_TYPES.includes(e.eventType as AutoEventType)
  ).length;

  const runAfter = getShallowRunAfter(ctx);
  let accepted = 0;
  for (const item of args.items) {
    const ageMs = Math.min(Math.max(item.ageMs ?? 0, 0), MAX_EVENT_AGE_MS);
    const timestamp = now - ageMs;

    if (item.type === "event") {
      const name = item.name?.trim();
      if (!name) continue;
      await ctx.db.insert("events", {
        workspaceId: args.workspaceId,
        visitorId,
        name,
        properties: item.properties,
        timestamp,
        url: item.url,
        sessionId: args.sessionId,
        eventType: "manual",
      });
      await runAfter(0, CHECK_AUTO_COMPLETION_REF, {
        visitorId,
        workspaceId: args.workspaceId,
        eventName: name,
      });
      await scheduleSeriesEventRuntime(ctx, {
        workspaceId: args.workspaceId,
        visitorId,
        source: "event",
        eventName: name,
      });
    } else {
      if (autoEventCount >= RATE_LIMIT_MAX_EVENTS) continue;
      autoEventCount += 1;
      await ctx.db.insert("events", {
        workspaceId: args.workspaceId,
        visitorId,
        name: item.type,
        properties: item.properties,
        timestamp,
        url: item.url,
        sessionId: args.sessionId,
        eventType: item.type,
      });
      await scheduleSeriesEventRuntime(ctx, {
        workspaceId: args.workspaceId,
        visitorId,
        source: "auto_event",
        eventName: item.type,
      });
    }
    accepted += 1;
  }

  return { accepted };
}

export const trackBatch = mutation({
  args: eventBatchArgs,
  handler: async (ctx, args) => trackEventBatch(ctx, args),
});

// Called by the POST /api/widget/events route, which navigator.sendBeacon can reach.
export const trackBatchFromHttp = internalMutation({
  args: eventBatchArgs,
  handler: async (ctx, args) => trackEventBatch(ctx, args),
});

export const trackAutoEvent = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    eventType: v.union(
      v.literal("page_view"),
      v.literal("screen_view"),
      v.literal("session_start"),
      v.literal("session_end")
    ),
    properties: v.optional(eventPropertiesValidator),
    url: v.optional(v.string()),
    sessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let resolvedVisitorId = args.visitorId;

    if (args.sessionToken) {
      const resolved = await resolveVisitorFromSession(ctx, {
        sessionToken: args.sessionToken,
        workspaceId: args.workspaceId,
      });
      resolvedVisitorId = resolved.visitorId;
    }

    if (!resolvedVisitorId) {
      return null;
    }

    const now = Date.now();
    const windowStart = now - RATE_LIMIT_WINDOW_MS;

    const recentEvents = await ctx.db
      .query("events")
      .withIndex("by_visitor", (q) => q.eq("visitorId", resolvedVisitorId!))
      .filter((q) => q.gte(q.field("timestamp"), windowStart))
      .collect();

    const autoEventCount = recentEvents.filter(
      (e) => e.eventType && AUTO_EVENT_TYPES.includes(e.eventType as AutoEventType)
    ).length;

    if (autoEventCount >= RATE_LIMIT_MAX_EVENTS) {
      return null;
    }

    const eventId = await ctx.db.insert("events", {
      workspaceId: args.workspaceId,
      visitorId: resolvedVisitorId!,
      name: args.eventType,
      properties: args.properties,
      timestamp: now,
      url: args.url,
      sessionId: args.sessionId,
      eventType: args.eventType,
    });

    await scheduleSeriesEventRuntime(ctx, {
      workspaceId: args.workspaceId,
      visitorId: resolvedVisitorId!,
      source: "auto_event",
      eventName: args.eventType,
    });

    return eventId;
  },
});

export const list = query({
  args: {
    visitorId: v.id("visitors"),
    limit: v.optional(v.number()),
    sessionToken: v.optional(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;

    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      return [];
    }

    // Visitor path: require a valid session token for this workspace and visitor.
    if (args.sessionToken && args.workspaceId) {
      try {
        const resolved = await resolveVisitorFromSession(ctx, {
          sessionToken: args.sessionToken,
          workspaceId: args.workspaceId,
        });
        if (resolved.visitorId === args.visitorId && visitor.workspaceId === args.workspaceId) {
          return await ctx.db
            .query("events")
            .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
            .order("desc")
            .take(limit);
        }
      } catch {
        // Fall through to agent auth path.
      }
    }

    // Agent path: require workspace membership with read permission.
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }
    const canRead = await hasPermission(ctx, user._id, visitor.workspaceId, "conversations.read");
    if (!canRead) {
      return [];
    }

    const events = await ctx.db
      .query("events")
      .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
      .order("desc")
      .take(limit);

    return events;
  },
});

export const count = query({
  args: {
    visitorId: v.id("visitors"),
    name: v.string(),
    withinDays: v.optional(v.number()),
    sessionToken: v.optional(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
  },
  handler: async (ctx, args) => {
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      return 0;
    }

    let visitorAuthorized = false;

    // Visitor path: require a valid session token for this workspace and visitor.
    if (args.sessionToken && args.workspaceId) {
      try {
        const resolved = await resolveVisitorFromSession(ctx, {
          sessionToken: args.sessionToken,
          workspaceId: args.workspaceId,
        });
        if (resolved.visitorId === args.visitorId && visitor.workspaceId === args.workspaceId) {
          visitorAuthorized = true;
        }
      } catch {
        visitorAuthorized = false;
      }
    }

    if (!visitorAuthorized) {
      // Agent path: require workspace membership with read permission.
      const user = await getAuthenticatedUserFromSession(ctx);
      if (!user) {
        return 0;
      }
      const canRead = await hasPermission(ctx, user._id, visitor.workspaceId, "conversations.read");
      if (!canRead) {
        return 0;
      }
    }

    if (args.withinDays !== undefined) {
      if (Number.isNaN(args.withinDays) || args.withinDays === -Infinity) {
        return 0;
      }
      if (Number.isFinite(args.withinDays)) {
        const cutoff = Date.now() - args.withinDays * 24 * 60 * 60 * 1000;
        const events = await ctx.db
          .query("events")
          .withIndex("by_visitor_name_timestamp", (q) =>
            q.eq("visitorId", args.visitorId).eq("name", args.name).gte("timestamp", cutoff)
          )
          .collect();
        return events.length;
      }
    }

    const events = await ctx.db
      .query("events")
      .withIndex("by_visitor_name_timestamp", (q) =>
        q.eq("visitorId", args.visitorId).eq("name", args.name)
      )
      .collect();

    return events.length;
  },
});

export const getDistinctNames = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }

    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "conversations.read");
    if (!canRead) {
      return [];
    }

    const events = await ctx.db
      .query("events")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const names = new Set(events.map((e) => e.name));
    return Array.from(names).sort();
  },
});

const DEFAULT_AUTO_EVENT_TTL_DAYS = 30;

export const cleanupOldAutoEvents = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ttlDays: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    await requirePermission(ctx, user._id, args.workspaceId, "data.delete");

    const ttlDays = args.ttlDays ?? DEFAULT_AUTO_EVENT_TTL_DAYS;
    const cutoff = Date.now() - ttlDays * 24 * 60 * 60 * 1000;

    const oldAutoEvents = await ctx.db
      .query("events")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .filter((q) =>
        q.and(
          q.lt(q.field("timestamp"), cutoff),
          q.or(
            q.eq(q.field("eventType"), "page_view"),
            q.eq(q.field("eventType"), "screen_view"),
            q.eq(q.field("eventType"), "session_start"),
            q.eq(q.field("eventType"), "session_end")
          )
        )
      )
      .take(1000);

    let deleted = 0;
    for (const event of oldAutoEvents) {
      await ctx.db.delete(event._id);
      deleted++;
    }

    return { deleted, hasMore: oldAutoEvents.length === 1000 };
  },
});
