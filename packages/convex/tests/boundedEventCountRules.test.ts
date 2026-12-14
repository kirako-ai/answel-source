import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { QueryCtx } from "../convex/_generated/server";
import schema from "../convex/schema";
import {
  countMatchingVisitors,
  evaluateRule,
  prepareAudience,
  type AudienceCondition,
  type AudienceRule,
  type PropertyReference,
} from "../convex/audienceRules";

// #325: event-count audience rules read via a bounded index scan instead of collecting every
// event of a visitor, while preserving the exact result of every count operator and time window.

const modules = import.meta.glob("../convex/**/*.ts");
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

type EventFilter = NonNullable<PropertyReference["eventFilter"]>;

function eventRule(eventFilter: EventFilter): AudienceCondition {
  return {
    type: "condition",
    property: { source: "event", key: "event", eventFilter },
    operator: "is_set",
  };
}

/** Exact behavior of the previous full-scan implementation for parity checks. */
function legacyEvaluateEventFilter(
  timestamps: number[],
  eventFilter: EventFilter,
  now: number
): boolean {
  let matching = timestamps;
  if (eventFilter.withinDays !== undefined) {
    const cutoff = now - eventFilter.withinDays * DAY_MS;
    matching = matching.filter((ts) => ts >= cutoff);
  }
  const eventCount = matching.length;
  const targetCount = eventFilter.count ?? 1;
  switch (eventFilter.countOperator) {
    case "at_least":
      return eventCount >= targetCount;
    case "at_most":
      return eventCount <= targetCount;
    case "exactly":
      return eventCount === targetCount;
    default:
      return eventCount >= targetCount;
  }
}

type EventReadStats = {
  queryCount: number;
  collectCalls: number;
  docsRead: number;
  takeLimits: number[];
  indexesUsed: string[];
};

/**
 * Wraps `ctx.db.query` for `"events"` to count how many event documents each rule actually reads
 * and verify that `.collect()` is never invoked on `"events"`.
 */
function instrumentEventReads(ctx: QueryCtx): { ctx: QueryCtx; stats: EventReadStats } {
  const stats: EventReadStats = {
    queryCount: 0,
    collectCalls: 0,
    docsRead: 0,
    takeLimits: [],
    indexesUsed: [],
  };

  function wrapQueryObject(target: object): object {
    return new Proxy(target, {
      get(obj, prop, receiver) {
        const value = Reflect.get(obj, prop, receiver);
        if (typeof value !== "function") {
          return value;
        }
        if (prop === "withIndex") {
          return (indexName: string, ...rest: unknown[]) => {
            stats.indexesUsed.push(indexName);
            return wrapQueryObject(value.call(obj, indexName, ...rest));
          };
        }
        if (prop === "collect") {
          return async (...args: unknown[]) => {
            stats.collectCalls += 1;
            const docs = (await value.apply(obj, args)) as unknown[];
            stats.docsRead += docs.length;
            return docs;
          };
        }
        if (prop === "take") {
          return async (n: number, ...rest: unknown[]) => {
            stats.takeLimits.push(n);
            const docs = (await value.call(obj, n, ...rest)) as unknown[];
            stats.docsRead += docs.length;
            return docs;
          };
        }
        if (prop === "first") {
          return async (...args: unknown[]) => {
            stats.takeLimits.push(1);
            const doc = await value.apply(obj, args);
            if (doc !== null) stats.docsRead += 1;
            return doc;
          };
        }
        return (...args: unknown[]) => {
          const result = value.apply(obj, args);
          return result && typeof result === "object" ? wrapQueryObject(result) : result;
        };
      },
    });
  }

  const dbProxy = new Proxy(ctx.db, {
    get(target, prop, receiver) {
      if (prop === "query") {
        return (tableName: string) => {
          const query = target.query(tableName as never);
          if (tableName !== "events") {
            return query;
          }
          stats.queryCount += 1;
          return wrapQueryObject(query);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return {
    ctx: { ...ctx, db: dbProxy } as QueryCtx,
    stats,
  };
}

async function seedWorkspaceWithVisitor(options?: {
  customAttributes?: Record<string, string | number | boolean>;
  events?: Array<{ name: string; timestamp: number }>;
}) {
  return await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: `s-${Math.random().toString(36).slice(2)}`,
      workspaceId,
      customAttributes: options?.customAttributes,
      createdAt: NOW,
    });
    for (const event of options?.events ?? []) {
      await ctx.db.insert("events", {
        workspaceId,
        visitorId,
        name: event.name,
        timestamp: event.timestamp,
        eventType: "manual",
      });
    }
    return { workspaceId, visitorId };
  });
}

describe("event count rule parity with legacy evaluation", () => {
  it("matches legacy results across all operators, counts, and edge thresholds", async () => {
    const counts = [0, 1, 2, 3, 5, 10];
    const operators: Array<EventFilter["countOperator"]> = [
      "at_least",
      "at_most",
      "exactly",
      undefined,
    ];
    const targets: Array<number | undefined> = [
      undefined,
      0,
      1,
      2,
      3,
      5,
      10,
      -1,
      -0.5,
      0.5,
      2.5,
      Number.NaN,
      Infinity,
      -Infinity,
    ];

    await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const visitors: Array<{ visitorId: Id<"visitors">; timestamps: number[] }> = [];

      for (const actual of counts) {
        const visitorId = await ctx.db.insert("visitors", {
          sessionId: `s-${actual}`,
          workspaceId,
          createdAt: NOW,
        });
        const timestamps: number[] = [];
        for (let i = 0; i < actual; i += 1) {
          const ts = NOW - i * 1000;
          timestamps.push(ts);
          await ctx.db.insert("events", {
            workspaceId,
            visitorId,
            name: "purchase",
            timestamp: ts,
            eventType: "manual",
          });
        }
        // Unrelated event name must never be counted.
        await ctx.db.insert("events", {
          workspaceId,
          visitorId,
          name: "other_event",
          timestamp: NOW,
          eventType: "manual",
        });
        visitors.push({ visitorId, timestamps });
      }

      const visitorDocs = await Promise.all(
        visitors.map(async ({ visitorId, timestamps }) => {
          const doc = await ctx.db.get(visitorId);
          if (!doc) throw new Error("missing visitor");
          return { doc, timestamps };
        })
      );

      for (const countOperator of operators) {
        for (const count of targets) {
          const filter: EventFilter = { name: "purchase", countOperator, count };
          const rule = eventRule(filter);
          const matchesPrepared = await prepareAudience(ctx, rule, workspaceId);

          for (const { doc, timestamps } of visitorDocs) {
            const expected = legacyEvaluateEventFilter(timestamps, filter, NOW);
            expect(await evaluateRule(ctx, rule, doc)).toBe(expected);
            expect(await matchesPrepared(doc)).toBe(expected);
          }
        }
      }
    });
  });

  it("matches legacy withinDays boundaries, including exact cutoff and non-finite windows", async () => {
    const timestamps = [
      NOW - 10 * DAY_MS, // outside 7d
      NOW - 7 * DAY_MS - 1, // 1ms outside 7d
      NOW - 7 * DAY_MS, // exact 7d boundary (included)
      NOW - 3 * DAY_MS, // inside 7d
      NOW, // exact 0d boundary (included)
      NOW + DAY_MS, // future (included by withinDays: -1)
    ];

    const { workspaceId, visitorId } = await seedWorkspaceWithVisitor({
      events: timestamps.map((timestamp) => ({ name: "login", timestamp })),
    });

    const windows: Array<number | undefined> = [
      undefined,
      7,
      0,
      -1,
      Number.NaN,
      Infinity,
      -Infinity,
    ];
    const operators: Array<EventFilter["countOperator"]> = [
      "at_least",
      "at_most",
      "exactly",
      undefined,
    ];
    const targets = [0, 1, 2, 3, 4, 5, 6];

    await t.run(async (ctx) => {
      const visitor = await ctx.db.get(visitorId);
      if (!visitor) throw new Error("missing visitor");

      for (const withinDays of windows) {
        for (const countOperator of operators) {
          for (const count of targets) {
            const filter: EventFilter = { name: "login", countOperator, count, withinDays };
            const rule = eventRule(filter);
            const expected = legacyEvaluateEventFilter(timestamps, filter, NOW);
            const prepared = await prepareAudience(ctx, rule, workspaceId);
            expect(await evaluateRule(ctx, rule, visitor)).toBe(expected);
            expect(await prepared(visitor)).toBe(expected);
          }
        }
      }
    });
  });
});

describe("bounded reads for high-volume visitors", () => {
  it("caps reads at the rule threshold instead of scanning thousands of events", async () => {
    const recentCount = 2000;
    const oldCount = 2000;

    const { workspaceId, activeVisitorId, dormantVisitorId } = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const activeVisitorId = await ctx.db.insert("visitors", {
        sessionId: "s-active",
        workspaceId,
        createdAt: NOW,
      });
      const dormantVisitorId = await ctx.db.insert("visitors", {
        sessionId: "s-dormant",
        workspaceId,
        createdAt: NOW,
      });

      for (let i = 0; i < oldCount; i += 1) {
        const ts = NOW - 30 * DAY_MS - i;
        await ctx.db.insert("events", {
          workspaceId,
          visitorId: activeVisitorId,
          name: "page_view",
          timestamp: ts,
          eventType: "page_view",
        });
        await ctx.db.insert("events", {
          workspaceId,
          visitorId: dormantVisitorId,
          name: "page_view",
          timestamp: ts,
          eventType: "page_view",
        });
      }
      for (let i = 0; i < recentCount; i += 1) {
        await ctx.db.insert("events", {
          workspaceId,
          visitorId: activeVisitorId,
          name: "page_view",
          timestamp: NOW - i * 1000,
          eventType: "page_view",
        });
      }
      return { workspaceId, activeVisitorId, dormantVisitorId };
    });

    await t.run(async (rawCtx) => {
      const activeVisitor = await rawCtx.db.get(activeVisitorId);
      const dormantVisitor = await rawCtx.db.get(dormantVisitorId);
      if (!activeVisitor || !dormantVisitor) throw new Error("missing visitors");

      const runMeasured = async (rule: AudienceRule, visitor: typeof activeVisitor) => {
        const { ctx, stats } = instrumentEventReads(rawCtx);
        const matches = await evaluateRule(ctx, rule, visitor);
        return { matches, stats };
      };

      // at_least N reads at most N events out of 4,000.
      const atLeast1 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_least", count: 1 }),
        activeVisitor
      );
      expect(atLeast1.matches).toBe(true);
      expect(atLeast1.stats.collectCalls).toBe(0);
      expect(atLeast1.stats.docsRead).toBe(1);
      expect(atLeast1.stats.takeLimits).toEqual([1]);
      expect(atLeast1.stats.indexesUsed).toEqual(["by_visitor_name_timestamp"]);

      const atLeast3 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_least", count: 3 }),
        activeVisitor
      );
      expect(atLeast3.matches).toBe(true);
      expect(atLeast3.stats.collectCalls).toBe(0);
      expect(atLeast3.stats.docsRead).toBe(3);
      expect(atLeast3.stats.takeLimits).toEqual([3]);

      // at_least 0 is always true without touching the database.
      const atLeast0 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_least", count: 0 }),
        activeVisitor
      );
      expect(atLeast0.matches).toBe(true);
      expect(atLeast0.stats.queryCount).toBe(0);
      expect(atLeast0.stats.docsRead).toBe(0);

      // at_most N reads at most N + 1 events out of 4,000.
      const atMost0 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_most", count: 0 }),
        activeVisitor
      );
      expect(atMost0.matches).toBe(false);
      expect(atMost0.stats.collectCalls).toBe(0);
      expect(atMost0.stats.docsRead).toBe(1);
      expect(atMost0.stats.takeLimits).toEqual([1]);

      const atMost3 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_most", count: 3 }),
        activeVisitor
      );
      expect(atMost3.matches).toBe(false);
      expect(atMost3.stats.collectCalls).toBe(0);
      expect(atMost3.stats.docsRead).toBe(4);
      expect(atMost3.stats.takeLimits).toEqual([4]);

      // exactly N reads at most N + 1 events out of 4,000.
      const exactly3 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "exactly", count: 3 }),
        activeVisitor
      );
      expect(exactly3.matches).toBe(false);
      expect(exactly3.stats.collectCalls).toBe(0);
      expect(exactly3.stats.docsRead).toBe(4);
      expect(exactly3.stats.takeLimits).toEqual([4]);

      const exactlyFractional = await runMeasured(
        eventRule({ name: "page_view", countOperator: "exactly", count: 2.5 }),
        activeVisitor
      );
      expect(exactlyFractional.matches).toBe(false);
      expect(exactlyFractional.stats.queryCount).toBe(0);

      // withinDays uses the timestamp index range: 2,000 old events and 0 recent reads 0 docs.
      const dormantRecent = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_least", count: 1, withinDays: 7 }),
        dormantVisitor
      );
      expect(dormantRecent.matches).toBe(false);
      expect(dormantRecent.stats.collectCalls).toBe(0);
      expect(dormantRecent.stats.docsRead).toBe(0);
      expect(dormantRecent.stats.takeLimits).toEqual([1]);

      const dormantAtMost0 = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_most", count: 0, withinDays: 7 }),
        dormantVisitor
      );
      expect(dormantAtMost0.matches).toBe(true);
      expect(dormantAtMost0.stats.docsRead).toBe(0);

      // withinDays with 2,000 old + 2,000 recent reads only the threshold (5 / 6 docs).
      const activeRecentAtLeast = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_least", count: 5, withinDays: 7 }),
        activeVisitor
      );
      expect(activeRecentAtLeast.matches).toBe(true);
      expect(activeRecentAtLeast.stats.docsRead).toBe(5);

      const activeRecentAtMost = await runMeasured(
        eventRule({ name: "page_view", countOperator: "at_most", count: 5, withinDays: 7 }),
        activeVisitor
      );
      expect(activeRecentAtMost.matches).toBe(false);
      expect(activeRecentAtMost.stats.docsRead).toBe(6);

      // prepareAudience across both visitors stays bounded as well.
      const { ctx: pageCtx, stats: pageStats } = instrumentEventReads(rawCtx);
      const matchesPage = await prepareAudience(
        pageCtx,
        eventRule({ name: "page_view", countOperator: "at_least", count: 2, withinDays: 7 }),
        workspaceId
      );
      expect(await matchesPage(activeVisitor)).toBe(true);
      expect(await matchesPage(dormantVisitor)).toBe(false);
      expect(pageStats.collectCalls).toBe(0);
      expect(pageStats.docsRead).toBe(2);
    });
  });

  it("handles multiple conditions on the same event safely with bounded caching", async () => {
    const { workspaceId, oneId, fourId, fiveId, hundredId } = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const makeVisitor = async (count: number) => {
        const visitorId = await ctx.db.insert("visitors", {
          sessionId: `s-${count}`,
          workspaceId,
          createdAt: NOW,
        });
        for (let i = 0; i < count; i += 1) {
          await ctx.db.insert("events", {
            workspaceId,
            visitorId,
            name: "checkout",
            timestamp: NOW - i * 1000,
            eventType: "manual",
          });
        }
        return visitorId;
      };
      return {
        workspaceId,
        oneId: await makeVisitor(1),
        fourId: await makeVisitor(4),
        fiveId: await makeVisitor(5),
        hundredId: await makeVisitor(100),
      };
    });

    await t.run(async (rawCtx) => {
      const [one, four, five, hundred] = await Promise.all(
        [oneId, fourId, fiveId, hundredId].map(async (id) => {
          const doc = await rawCtx.db.get(id);
          if (!doc) throw new Error("missing visitor");
          return doc;
        })
      );

      // Range rule: at_least 2 AND at_most 5.
      const between2And5: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "checkout", countOperator: "at_least", count: 2 }),
          eventRule({ name: "checkout", countOperator: "at_most", count: 5 }),
        ],
      };

      const check = async (rule: AudienceRule, visitor: typeof one) => {
        const { ctx, stats } = instrumentEventReads(rawCtx);
        const matches = await evaluateRule(ctx, rule, visitor);
        return { matches, stats };
      };

      const r1 = await check(between2And5, one);
      expect(r1.matches).toBe(false);
      expect(r1.stats.queryCount).toBe(1);
      expect(r1.stats.docsRead).toBe(1);

      const r4 = await check(between2And5, four);
      expect(r4.matches).toBe(true);
      expect(r4.stats.takeLimits).toEqual([2, 6]);
      expect(r4.stats.docsRead).toBe(6);

      // Must NOT falsely treat the cached lower bound (2) as exact <= 5 on a 100-event visitor!
      const r100 = await check(between2And5, hundred);
      expect(r100.matches).toBe(false);
      expect(r100.stats.takeLimits).toEqual([2, 6]);
      expect(r100.stats.docsRead).toBe(8);

      // Reverse order (at_most 5 AND at_least 2) on 4 events: first query learns exact count 4,
      // so the second condition reuses the cache with 0 extra reads.
      const reverseOrder: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "checkout", countOperator: "at_most", count: 5 }),
          eventRule({ name: "checkout", countOperator: "at_least", count: 2 }),
        ],
      };
      const r4Reverse = await check(reverseOrder, four);
      expect(r4Reverse.matches).toBe(true);
      expect(r4Reverse.stats.queryCount).toBe(1);
      expect(r4Reverse.stats.docsRead).toBe(4);

      // Higher lower bound already decides a smaller upper bound with 0 extra reads:
      // at_least 10 AND at_most 3 on 100 events -> first query proves >= 10, second sees 10 > 3.
      const contradictory: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "checkout", countOperator: "at_least", count: 10 }),
          eventRule({ name: "checkout", countOperator: "at_most", count: 3 }),
        ],
      };
      const rContra = await check(contradictory, hundred);
      expect(rContra.matches).toBe(false);
      expect(rContra.stats.queryCount).toBe(1);
      expect(rContra.stats.docsRead).toBe(10);

      // Boundary refinement: at_least 5 AND exactly 5 must re-query up to 6 to distinguish 5 vs >5.
      const atLeast5AndExact5: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "checkout", countOperator: "at_least", count: 5 }),
          eventRule({ name: "checkout", countOperator: "exactly", count: 5 }),
        ],
      };
      expect((await check(atLeast5AndExact5, five)).matches).toBe(true);
      const rExactHundred = await check(atLeast5AndExact5, hundred);
      expect(rExactHundred.matches).toBe(false);
      expect(rExactHundred.stats.takeLimits).toEqual([5, 6]);

      // countMatchingVisitors matches the exact subset.
      const summary = await countMatchingVisitors(rawCtx, workspaceId, between2And5);
      expect(summary).toEqual({ total: 4, matching: 2 });
    });
  });

  it("short-circuits in-memory attributes before querying events", async () => {
    const { workspaceId, proId, freeId } = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const makeVisitor = async (plan: string) => {
        const visitorId = await ctx.db.insert("visitors", {
          sessionId: `s-${plan}`,
          workspaceId,
          customAttributes: { plan },
          createdAt: NOW,
        });
        for (let i = 0; i < 300; i += 1) {
          await ctx.db.insert("events", {
            workspaceId,
            visitorId,
            name: "page_view",
            timestamp: NOW - i * 1000,
            eventType: "page_view",
          });
        }
        return visitorId;
      };
      return {
        workspaceId,
        proId: await makeVisitor("pro"),
        freeId: await makeVisitor("free"),
      };
    });

    await t.run(async (rawCtx) => {
      const pro = await rawCtx.db.get(proId);
      const free = await rawCtx.db.get(freeId);
      if (!pro || !free) throw new Error("missing visitors");

      // Even when the event condition appears first in the rule, the in-memory check runs first.
      const andRule: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "page_view", countOperator: "at_least", count: 1 }),
          {
            type: "condition",
            property: { source: "custom", key: "plan" },
            operator: "equals",
            value: "pro",
          },
        ],
      };

      const { ctx: andCtx, stats: andStats } = instrumentEventReads(rawCtx);
      const matchesAnd = await prepareAudience(andCtx, andRule, workspaceId);
      expect(await matchesAnd(free)).toBe(false);
      expect(andStats.queryCount).toBe(0);
      expect(await matchesAnd(pro)).toBe(true);
      expect(andStats.queryCount).toBe(1);
      expect(andStats.docsRead).toBe(1);

      const orRule: AudienceRule = { ...andRule, operator: "or" };
      const { ctx: orCtx, stats: orStats } = instrumentEventReads(rawCtx);
      const matchesOr = await prepareAudience(orCtx, orRule, workspaceId);
      expect(await matchesOr(pro)).toBe(true);
      expect(orStats.queryCount).toBe(0);
      expect(await matchesOr(free)).toBe(true);
      expect(orStats.queryCount).toBe(1);
      expect(orStats.docsRead).toBe(1);
    });
  });

  it("keeps events.count accurate with the timestamp index and withinDays", async () => {
    const { workspaceId, visitorId, token } = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: "s-count",
        workspaceId,
        createdAt: NOW,
      });
      await ctx.db.insert("widgetSessions", {
        token: "wst_count",
        visitorId,
        workspaceId,
        identityVerified: false,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      });
      for (const timestamp of [NOW - 10 * DAY_MS, NOW - 7 * DAY_MS, NOW - DAY_MS, NOW]) {
        await ctx.db.insert("events", {
          workspaceId,
          visitorId,
          name: "clicked",
          timestamp,
          eventType: "manual",
        });
      }
      return { workspaceId, visitorId, token: "wst_count" };
    });

    expect(
      await t.query(api.events.count, {
        visitorId,
        workspaceId,
        sessionToken: token,
        name: "clicked",
      })
    ).toBe(4);

    expect(
      await t.query(api.events.count, {
        visitorId,
        workspaceId,
        sessionToken: token,
        name: "clicked",
        withinDays: 7,
      })
    ).toBe(3);

    expect(
      await t.query(api.events.count, {
        visitorId,
        workspaceId,
        sessionToken: token,
        name: "clicked",
        withinDays: 0,
      })
    ).toBe(1);
  });

  it("handles missing eventFilter, segments with event rules, and colon event names without cache collisions", async () => {
    const { workspaceId, visitorId, segmentId } = await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: "s-edge",
        workspaceId,
        createdAt: NOW,
      });
      await ctx.db.insert("events", {
        workspaceId,
        visitorId,
        name: "billing:7",
        timestamp: NOW - 30 * DAY_MS,
        eventType: "manual",
      });
      const segmentId = await ctx.db.insert("segments", {
        workspaceId,
        name: "Billing events",
        audienceRules: eventRule({ name: "billing:7", countOperator: "at_least", count: 1 }),
        createdAt: NOW,
        updatedAt: NOW,
      });
      return { workspaceId, visitorId, segmentId };
    });

    await t.run(async (rawCtx) => {
      const visitor = await rawCtx.db.get(visitorId);
      if (!visitor) throw new Error("missing visitor");

      const { ctx, stats } = instrumentEventReads(rawCtx);
      const missingFilter: AudienceRule = {
        type: "condition",
        property: { source: "event", key: "event" },
        operator: "is_set",
      };
      expect(await evaluateRule(ctx, missingFilter, visitor)).toBe(false);
      expect(stats.queryCount).toBe(0);

      // "billing:7" (all time) has 1 event, whereas "billing" (withinDays: 7) has 0 events.
      const distinctKeysRule: AudienceRule = {
        type: "group",
        operator: "and",
        conditions: [
          eventRule({ name: "billing:7", countOperator: "at_least", count: 1 }),
          eventRule({ name: "billing", countOperator: "exactly", count: 0, withinDays: 7 }),
        ],
      };
      expect(await evaluateRule(ctx, distinctKeysRule, visitor)).toBe(true);
      expect(stats.collectCalls).toBe(0);

      // Segment referencing an event-count rule uses bounded reads via prepareAudience.
      const matchesSegment = await prepareAudience(ctx, { segmentId }, workspaceId);
      expect(await matchesSegment(visitor)).toBe(true);
      expect(stats.collectCalls).toBe(0);
    });
  });
});
