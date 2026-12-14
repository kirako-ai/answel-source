import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { normalizeSearchQuery } from "../convex/articleStats";

/** Help center statistics (#192): views, votes and searches from the widget and the help center. */

const modules = import.meta.glob("../convex/**/*.ts");
const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 11, 12, 0, 0);
const KEY_A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const KEY_B = "bbbbbbbbbbbbbbbbbbbbbbbb";

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addMember(
  workspaceId: Id<"workspaces">,
  email: string,
  role: "admin" | "agent"
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { email, workspaceId, role, createdAt: now });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 365 * DAY_MS,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    const article = (title: string, extra: Record<string, unknown> = {}) =>
      ctx.db.insert("articles", {
        workspaceId,
        title,
        slug: title.toLowerCase().replace(/\s+/g, "-"),
        content: `${title} body`,
        status: "published",
        visibility: "public",
        order: 0,
        createdAt: now,
        updatedAt: now,
        ...extra,
      });
    const articleId = await article("Reset password");
    const secondArticleId = await article("Billing");
    const draftArticleId = await article("Draft", { status: "draft" });
    const internalArticleId = await article("Internal", { visibility: "internal" });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      createdAt: now,
    });
    const sessionToken = "wst_test_token_1";
    await ctx.db.insert("widgetSessions", {
      token: sessionToken,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 365 * DAY_MS,
      createdAt: now,
    });
    return {
      workspaceId,
      otherWorkspaceId,
      articleId,
      secondArticleId,
      draftArticleId,
      internalArticleId,
      visitorId,
      sessionToken,
    };
  });
  const admin = await addMember(ids.workspaceId, "admin@example.com", "admin");
  const outsider = await addMember(ids.otherWorkspaceId, "outsider@example.com", "admin");
  return { ...ids, admin, outsider };
}

async function articleStats(
  member: Member,
  workspaceId: Id<"workspaces">,
  articleId: Id<"articles">,
  days: 7 | 30 | 90 = 7
) {
  return await as(member).query(api.articleStats.getArticleStats, { workspaceId, articleId, days });
}

describe("article views", () => {
  it("counts a view once per viewer, article and day, from the widget and the help center", async () => {
    const s = await seed();
    const widgetView = {
      workspaceId: s.workspaceId,
      articleId: s.articleId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    };
    expect(await t.mutation(api.articleStats.recordView, widgetView)).toEqual({ recorded: true });
    expect(await t.mutation(api.articleStats.recordView, widgetView)).toEqual({ recorded: false });

    const helpView = { workspaceId: s.workspaceId, articleId: s.articleId, viewerKey: KEY_A };
    expect(await t.mutation(api.articleStats.recordView, helpView)).toEqual({ recorded: true });
    expect(await t.mutation(api.articleStats.recordView, helpView)).toEqual({ recorded: false });
    await t.mutation(api.articleStats.recordView, { ...helpView, viewerKey: KEY_B });

    // Next day, the same viewer counts again
    vi.setSystemTime(START + DAY_MS);
    expect(await t.mutation(api.articleStats.recordView, helpView)).toEqual({ recorded: true });

    const stats = await articleStats(s.admin, s.workspaceId, s.articleId);
    expect(stats.views).toBe(4);
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily.slice(-2).map((point) => point.views)).toEqual([3, 1]);
  });

  it("does not count team members and refuses invalid callers and articles", async () => {
    const s = await seed();
    expect(
      await as(s.admin).mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        viewerKey: KEY_A,
      })
    ).toEqual({ recorded: false });

    // No viewer, a malformed key, a wrong session or a session of another visitor
    await expect(
      t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
      })
    ).rejects.toThrow();
    await expect(
      t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        viewerKey: "short",
      })
    ).rejects.toThrow();
    await expect(
      t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        sessionToken: "wst_unknown",
      })
    ).rejects.toThrow();
    const otherVisitorId = await t.run((ctx) =>
      ctx.db.insert("visitors", { sessionId: "s2", workspaceId: s.workspaceId, createdAt: 1 })
    );
    await expect(
      t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        visitorId: otherVisitorId,
        sessionToken: s.sessionToken,
      })
    ).rejects.toThrow();

    // Drafts, internal articles and articles of another workspace are not visible to visitors
    for (const [workspaceId, articleId] of [
      [s.workspaceId, s.draftArticleId],
      [s.workspaceId, s.internalArticleId],
      [s.otherWorkspaceId, s.articleId],
    ] as const) {
      await expect(
        t.mutation(api.articleStats.recordView, { workspaceId, articleId, viewerKey: KEY_A })
      ).rejects.toThrow(/not found/i);
    }

    // A restricted help center records nothing from anonymous browsers
    await t.run((ctx) => ctx.db.patch(s.workspaceId, { helpCenterAccessPolicy: "restricted" }));
    await expect(
      t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        viewerKey: KEY_A,
      })
    ).rejects.toThrow(/not public/);

    expect((await articleStats(s.admin, s.workspaceId, s.articleId)).views).toBe(0);
  });
});

describe("helpful votes", () => {
  it("keeps one vote per viewer and article, which can be changed", async () => {
    const s = await seed();
    const help = { workspaceId: s.workspaceId, articleId: s.articleId, viewerKey: KEY_A };
    const widget = {
      workspaceId: s.workspaceId,
      articleId: s.articleId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    };

    await t.mutation(api.articleStats.submitFeedback, { ...help, helpful: true });
    expect(await t.mutation(api.articleStats.submitFeedback, { ...help, helpful: true })).toEqual({
      recorded: false,
    });
    await t.mutation(api.articleStats.submitFeedback, { ...widget, helpful: true });
    await t.mutation(api.articleStats.submitFeedback, {
      ...help,
      viewerKey: KEY_B,
      helpful: false,
    });

    expect(await t.query(api.articleStats.getFeedbackSummary, help)).toEqual({
      helpful: 2,
      notHelpful: 1,
      total: 3,
      myVote: true,
    });

    // The help center viewer changes their mind
    await t.mutation(api.articleStats.submitFeedback, { ...help, helpful: false });
    expect(await t.query(api.articleStats.getFeedbackSummary, help)).toMatchObject({
      helpful: 1,
      notHelpful: 2,
      myVote: false,
    });
    expect(await t.query(api.articleStats.getFeedbackSummary, widget)).toMatchObject({
      myVote: true,
    });
    expect(
      await t.query(api.articleStats.getFeedbackSummary, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
      })
    ).toMatchObject({ total: 3, myVote: null });

    const rows = await t.run((ctx) => ctx.db.query("articleFeedback").collect());
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.voterKey === `v:${s.visitorId}`)?.visitorId).toBe(s.visitorId);

    const stats = await articleStats(s.admin, s.workspaceId, s.articleId);
    expect(stats).toMatchObject({ helpful: 1, notHelpful: 2 });
    expect(stats.helpfulRatio).toBeCloseTo(1 / 3);
  });

  it("moves a changed vote out of the day it was first cast", async () => {
    const s = await seed();
    const help = { workspaceId: s.workspaceId, articleId: s.articleId, viewerKey: KEY_A };
    await t.mutation(api.articleStats.submitFeedback, { ...help, helpful: true });
    vi.setSystemTime(START + 10 * DAY_MS);
    await t.mutation(api.articleStats.submitFeedback, { ...help, helpful: false });

    const week = await articleStats(s.admin, s.workspaceId, s.articleId, 7);
    expect(week).toMatchObject({ helpful: 0, notHelpful: 1 });
    const month = await articleStats(s.admin, s.workspaceId, s.articleId, 30);
    expect(month).toMatchObject({ helpful: 0, notHelpful: 1 });
  });
});

describe("searches", () => {
  it("aggregates normalized queries and lists searches without results", async () => {
    const s = await seed();
    const help = { workspaceId: s.workspaceId, viewerKey: KEY_A };
    const widget = {
      workspaceId: s.workspaceId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    };
    await t.mutation(api.articleStats.recordSearch, { ...help, query: "Refund?", resultCount: 0 });
    await t.mutation(api.articleStats.recordSearch, {
      ...widget,
      query: "  refund ",
      resultCount: 0,
    });
    await t.mutation(api.articleStats.recordSearch, {
      ...help,
      query: "Réinitialiser",
      resultCount: 0,
    });
    await t.mutation(api.articleStats.recordSearch, { ...help, query: "password", resultCount: 2 });
    await t.mutation(api.articleStats.recordSearch, { ...help, query: "password", resultCount: 1 });
    // Too short after normalization: ignored
    expect(
      await t.mutation(api.articleStats.recordSearch, { ...help, query: " ? ", resultCount: 0 })
    ).toEqual({ recorded: false });

    const stats = await as(s.admin).query(api.articleStats.getHelpCenterStats, {
      workspaceId: s.workspaceId,
      days: 7,
    });
    expect(stats.searches).toBe(5);
    expect(stats.zeroResultSearches).toBe(3);
    expect(stats.searchesWithoutResults).toEqual([
      { query: "refund", searches: 2, zeroResultSearches: 2 },
      { query: "reinitialiser", searches: 1, zeroResultSearches: 1 },
    ]);
    expect(stats.topSearches[0]).toEqual({ query: "password", searches: 2, zeroResultSearches: 0 });
  });

  it("validates the query and the result count", async () => {
    const s = await seed();
    const help = { workspaceId: s.workspaceId, viewerKey: KEY_A };
    await expect(
      t.mutation(api.articleStats.recordSearch, { ...help, query: "x".repeat(501), resultCount: 0 })
    ).rejects.toThrow(/too long/);
    await expect(
      t.mutation(api.articleStats.recordSearch, { ...help, query: "refund", resultCount: -1 })
    ).rejects.toThrow();
    await expect(
      t.mutation(api.articleStats.recordSearch, { ...help, query: "refund", resultCount: 1.5 })
    ).rejects.toThrow();
    expect(normalizeSearchQuery(`  ${"Long ".repeat(40)}`)?.length).toBeLessThanOrEqual(100);
    expect(normalizeSearchQuery("Ça   Marche !")).toBe("ca marche");
  });
});

describe("help center statistics", () => {
  it("aggregates the period only, ranks articles and needs the articles.read permission", async () => {
    const s = await seed();
    // Ten days ago: outside the 7-day window, inside the 30-day one
    vi.setSystemTime(START - 10 * DAY_MS);
    await t.mutation(api.articleStats.recordView, {
      workspaceId: s.workspaceId,
      articleId: s.secondArticleId,
      viewerKey: KEY_A,
    });
    await t.mutation(api.articleStats.recordSearch, {
      workspaceId: s.workspaceId,
      viewerKey: KEY_A,
      query: "old search",
      resultCount: 0,
    });
    vi.setSystemTime(START);
    for (const viewerKey of [KEY_A, KEY_B]) {
      await t.mutation(api.articleStats.recordView, {
        workspaceId: s.workspaceId,
        articleId: s.articleId,
        viewerKey,
      });
    }
    await t.mutation(api.articleStats.submitFeedback, {
      workspaceId: s.workspaceId,
      articleId: s.secondArticleId,
      viewerKey: KEY_A,
      helpful: false,
    });
    await t.mutation(api.articleStats.submitFeedback, {
      workspaceId: s.workspaceId,
      articleId: s.articleId,
      viewerKey: KEY_A,
      helpful: true,
    });

    const week = await as(s.admin).query(api.articleStats.getHelpCenterStats, {
      workspaceId: s.workspaceId,
      days: 7,
    });
    expect(week.views).toBe(2);
    expect(week.topArticles.map((entry) => entry.title)).toEqual(["Reset password"]);
    expect(week.lowestRatedArticles.map((entry) => [entry.title, entry.helpfulRatio])).toEqual([
      ["Billing", 0],
      ["Reset password", 1],
    ]);
    expect(week.searchesWithoutResults).toEqual([]);
    expect(week.truncated).toBe(false);

    const month = await as(s.admin).query(api.articleStats.getHelpCenterStats, {
      workspaceId: s.workspaceId,
      days: 30,
    });
    expect(month.views).toBe(3);
    expect(month.topArticles.map((entry) => [entry.title, entry.views])).toEqual([
      ["Reset password", 2],
      ["Billing", 1],
    ]);
    expect(month.searchesWithoutResults.map((entry) => entry.query)).toEqual(["old search"]);

    // Anonymous callers and members of another workspace are refused
    await expect(
      t.query(api.articleStats.getHelpCenterStats, { workspaceId: s.workspaceId, days: 7 })
    ).rejects.toThrow();
    await expect(
      as(s.outsider).query(api.articleStats.getHelpCenterStats, {
        workspaceId: s.workspaceId,
        days: 7,
      })
    ).rejects.toThrow();
    await expect(articleStats(s.outsider, s.workspaceId, s.articleId)).rejects.toThrow();
    // An article of another workspace is not readable through one's own workspace
    await expect(articleStats(s.outsider, s.otherWorkspaceId, s.articleId)).rejects.toThrow(
      /not found/i
    );
  });

  it("purges expired view marks and searches", async () => {
    const s = await seed();
    await t.mutation(api.articleStats.recordView, {
      workspaceId: s.workspaceId,
      articleId: s.articleId,
      viewerKey: KEY_A,
    });
    await t.mutation(api.articleStats.recordSearch, {
      workspaceId: s.workspaceId,
      viewerKey: KEY_A,
      query: "refund",
      resultCount: 0,
    });

    vi.setSystemTime(START + 3 * DAY_MS);
    await t.mutation(internal.articleStats.purgeExpired, {});
    const afterThreeDays = await t.run(async (ctx) => ({
      marks: await ctx.db.query("articleViewMarks").collect(),
      searches: await ctx.db.query("helpCenterSearchDaily").collect(),
    }));
    expect(afterThreeDays.marks).toEqual([]);
    expect(afterThreeDays.searches).toHaveLength(1);

    vi.setSystemTime(START + 91 * DAY_MS);
    await t.mutation(internal.articleStats.purgeExpired, {});
    expect(await t.run((ctx) => ctx.db.query("helpCenterSearchDaily").collect())).toEqual([]);
    // Daily view counts stay
    expect(await t.run((ctx) => ctx.db.query("articleDailyStats").collect())).toHaveLength(1);
  });
});
