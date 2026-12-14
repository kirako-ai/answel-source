import { v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { authQuery } from "./lib/authWrappers";
import { isPublicArticle } from "./lib/unifiedArticles";
import { getWorkspaceMembership } from "./permissions";
import { resolveVisitorFromSession } from "./widgetSessions";
import { createError } from "./utils/errors";

/**
 * Help center statistics (#192): article views, helpful votes and searches, recorded from the
 * widget and the public help center, read by the admin app over 7, 30 or 90 days.
 *
 * Writes go to daily aggregate rows, so reads never scan events. A view counts once per viewer,
 * article and UTC day. A viewer is the widget visitor (checked by its session token) or, on the
 * public help center, a random key kept by the browser. Team members are never counted.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const VIEWER_KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const MAX_RAW_QUERY_LENGTH = 500;
export const MAX_QUERY_LENGTH = 100;
const MAX_RESULT_COUNT = 1000;
const VIEW_MARK_RETENTION_DAYS = 2;
export const SEARCH_RETENTION_DAYS = 90;
const PURGE_BATCH = 500;
// Upper bound of aggregate rows read by one admin query (rows exist only for active days)
const MAX_STATS_ROWS = 5000;
const TOP_LIMIT = 10;
const SEARCH_LIMIT = 20;

type Ctx = QueryCtx | MutationCtx;

type Viewer = { viewerKey: string; visitorId?: Id<"visitors"> };

const viewerArgs = {
  workspaceId: v.id("workspaces"),
  // Widget: the visitor and its session
  visitorId: v.optional(v.id("visitors")),
  sessionToken: v.optional(v.string()),
  // Public help center: a random key kept by the browser
  viewerKey: v.optional(v.string()),
};

type ViewerArgs = {
  workspaceId: Id<"workspaces">;
  visitorId?: Id<"visitors">;
  sessionToken?: string;
  viewerKey?: string;
};

const periodValidator = v.union(v.literal(7), v.literal(30), v.literal(90));
type Period = 7 | 30 | 90;

/** UTC day key, "YYYY-MM-DD". */
export function dayKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** Days of the period ending today, oldest first. */
export function periodDays(now: number, days: number): string[] {
  const result: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    result.push(dayKey(now - offset * DAY_MS));
  }
  return result;
}

/**
 * Normalizes a search for aggregation: lower case, no accents, single spaces, no punctuation
 * around it, at most 100 characters. Returns null for a query shorter than 2 characters.
 */
export function normalizeSearchQuery(raw: string): string | null {
  const normalized = raw
    .slice(0, MAX_RAW_QUERY_LENGTH)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, "")
    .slice(0, MAX_QUERY_LENGTH)
    .trim();
  return normalized.length >= 2 ? normalized : null;
}

function helpfulRatio(helpful: number, notHelpful: number): number | null {
  const votes = helpful + notHelpful;
  return votes > 0 ? helpful / votes : null;
}

async function isWorkspaceMember(ctx: Ctx, workspaceId: Id<"workspaces">): Promise<boolean> {
  const user = await getAuthenticatedUserFromSession(ctx);
  if (!user) {
    return false;
  }
  return (await getWorkspaceMembership(ctx, user._id, workspaceId)) !== null;
}

/**
 * The viewer behind a public call, or null for a team member (not counted). Throws on a bad
 * session, a malformed key or a help center that is not public.
 */
async function resolveViewer(ctx: Ctx, args: ViewerArgs): Promise<Viewer | null> {
  if (args.sessionToken) {
    const resolved = await resolveVisitorFromSession(ctx, {
      sessionToken: args.sessionToken,
      workspaceId: args.workspaceId,
    });
    if (args.visitorId && args.visitorId !== resolved.visitorId) {
      throw createError("PERMISSION_DENIED", "Session does not match this visitor");
    }
    return { viewerKey: `v:${resolved.visitorId}`, visitorId: resolved.visitorId };
  }

  if (!args.viewerKey || !VIEWER_KEY_PATTERN.test(args.viewerKey)) {
    throw createError("INVALID_INPUT", "A session token or a valid viewer key is required");
  }
  if (await isWorkspaceMember(ctx, args.workspaceId)) {
    return null;
  }
  const workspace = await ctx.db.get(args.workspaceId);
  if (!workspace || (workspace.helpCenterAccessPolicy ?? "public") !== "public") {
    throw createError("PERMISSION_DENIED", "This help center is not public");
  }
  return { viewerKey: `h:${args.viewerKey}` };
}

/** A published public article of the workspace, or a NOT_FOUND error. */
async function requireVisitorArticle(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  articleId: Id<"articles">
): Promise<Doc<"articles">> {
  const article = await ctx.db.get(articleId);
  if (
    !article ||
    article.workspaceId !== workspaceId ||
    article.status !== "published" ||
    !isPublicArticle(article)
  ) {
    throw createError("NOT_FOUND", "Article not found");
  }
  return article;
}

type CounterDelta = { views?: number; helpful?: number; notHelpful?: number };

function applyDelta<T extends { views: number; helpful: number; notHelpful: number }>(
  row: T,
  delta: CounterDelta
) {
  return {
    views: Math.max(0, row.views + (delta.views ?? 0)),
    helpful: Math.max(0, row.helpful + (delta.helpful ?? 0)),
    notHelpful: Math.max(0, row.notHelpful + (delta.notHelpful ?? 0)),
  };
}

async function bumpArticleCounters(
  ctx: MutationCtx,
  article: Doc<"articles">,
  day: string,
  delta: CounterDelta
) {
  const zero = { views: 0, helpful: 0, notHelpful: 0 };
  const daily = await ctx.db
    .query("articleDailyStats")
    .withIndex("by_article_and_day", (q) => q.eq("articleId", article._id).eq("day", day))
    .unique();
  if (daily) {
    await ctx.db.patch(daily._id, applyDelta(daily, delta));
  } else {
    await ctx.db.insert("articleDailyStats", {
      workspaceId: article.workspaceId,
      articleId: article._id,
      day,
      ...applyDelta(zero, delta),
    });
  }

  const totals = await ctx.db
    .query("articleStatsTotals")
    .withIndex("by_article", (q) => q.eq("articleId", article._id))
    .unique();
  if (totals) {
    await ctx.db.patch(totals._id, applyDelta(totals, delta));
  } else {
    await ctx.db.insert("articleStatsTotals", {
      workspaceId: article.workspaceId,
      articleId: article._id,
      ...applyDelta(zero, delta),
    });
  }
}

/** Counts a view of an article, once per viewer, article and UTC day. */
export const recordView = mutation({
  args: { ...viewerArgs, articleId: v.id("articles") },
  handler: async (ctx, args): Promise<{ recorded: boolean }> => {
    const article = await requireVisitorArticle(ctx, args.workspaceId, args.articleId);
    const viewer = await resolveViewer(ctx, args);
    if (!viewer) {
      return { recorded: false };
    }

    const day = dayKey(Date.now());
    const mark = await ctx.db
      .query("articleViewMarks")
      .withIndex("by_article_and_viewer_key_and_day", (q) =>
        q.eq("articleId", article._id).eq("viewerKey", viewer.viewerKey).eq("day", day)
      )
      .unique();
    if (mark) {
      return { recorded: false };
    }

    await ctx.db.insert("articleViewMarks", {
      workspaceId: article.workspaceId,
      articleId: article._id,
      viewerKey: viewer.viewerKey,
      visitorId: viewer.visitorId,
      day,
    });
    await bumpArticleCounters(ctx, article, day, { views: 1 });
    return { recorded: true };
  },
});

/** Records a helpful / not helpful vote. One vote per viewer and article; a new vote replaces it. */
export const submitFeedback = mutation({
  args: { ...viewerArgs, articleId: v.id("articles"), helpful: v.boolean() },
  handler: async (ctx, args): Promise<{ recorded: boolean }> => {
    const article = await requireVisitorArticle(ctx, args.workspaceId, args.articleId);
    const viewer = await resolveViewer(ctx, args);
    if (!viewer) {
      return { recorded: false };
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("articleFeedback")
      .withIndex("by_article_and_voter_key", (q) =>
        q.eq("articleId", article._id).eq("voterKey", viewer.viewerKey)
      )
      .unique();

    if (existing) {
      if (existing.helpful === args.helpful) {
        return { recorded: false };
      }
      // Take the previous vote back from the day it was cast
      await bumpArticleCounters(
        ctx,
        article,
        dayKey(existing.updatedAt ?? existing.createdAt),
        existing.helpful ? { helpful: -1 } : { notHelpful: -1 }
      );
      await ctx.db.patch(existing._id, { helpful: args.helpful, updatedAt: now });
    } else {
      await ctx.db.insert("articleFeedback", {
        articleId: article._id,
        helpful: args.helpful,
        visitorId: viewer.visitorId,
        voterKey: viewer.viewerKey,
        createdAt: now,
        updatedAt: now,
      });
    }

    await bumpArticleCounters(
      ctx,
      article,
      dayKey(now),
      args.helpful ? { helpful: 1 } : { notHelpful: 1 }
    );
    return { recorded: true };
  },
});

/**
 * Public vote summary of an article and the caller's own vote. Viewer arguments are optional:
 * without them, or when they are not valid, `myVote` is null.
 */
export const getFeedbackSummary = query({
  args: {
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    viewerKey: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    helpful: number;
    notHelpful: number;
    total: number;
    myVote: boolean | null;
  } | null> => {
    const article = await ctx.db.get(args.articleId);
    if (
      !article ||
      article.workspaceId !== args.workspaceId ||
      article.status !== "published" ||
      !isPublicArticle(article)
    ) {
      return null;
    }
    const workspace = await ctx.db.get(args.workspaceId);
    const isPublic = (workspace?.helpCenterAccessPolicy ?? "public") === "public";
    if (!args.sessionToken && !isPublic && !(await isWorkspaceMember(ctx, args.workspaceId))) {
      return null;
    }

    let myVote: boolean | null = null;
    if (args.sessionToken || args.viewerKey) {
      let viewer: Viewer | null = null;
      try {
        viewer = await resolveViewer(ctx, args);
      } catch {
        viewer = null;
      }
      if (viewer) {
        const vote = await ctx.db
          .query("articleFeedback")
          .withIndex("by_article_and_voter_key", (q) =>
            q.eq("articleId", article._id).eq("voterKey", viewer.viewerKey)
          )
          .unique();
        myVote = vote ? vote.helpful : null;
      }
    }

    const totals = await ctx.db
      .query("articleStatsTotals")
      .withIndex("by_article", (q) => q.eq("articleId", article._id))
      .unique();
    const helpful = totals?.helpful ?? 0;
    const notHelpful = totals?.notHelpful ?? 0;
    return { helpful, notHelpful, total: helpful + notHelpful, myVote };
  },
});

/** Records a search with its number of results, aggregated per normalized query and day. */
export const recordSearch = mutation({
  args: { ...viewerArgs, query: v.string(), resultCount: v.number() },
  handler: async (ctx, args): Promise<{ recorded: boolean }> => {
    if (args.query.length > MAX_RAW_QUERY_LENGTH) {
      throw createError("INVALID_INPUT", "Search query is too long");
    }
    if (!Number.isInteger(args.resultCount) || args.resultCount < 0) {
      throw createError("INVALID_INPUT", "Invalid result count");
    }
    const viewer = await resolveViewer(ctx, args);
    const normalized = normalizeSearchQuery(args.query);
    if (!viewer || !normalized) {
      return { recorded: false };
    }

    const day = dayKey(Date.now());
    const isZero = Math.min(args.resultCount, MAX_RESULT_COUNT) === 0 ? 1 : 0;
    const row = await ctx.db
      .query("helpCenterSearchDaily")
      .withIndex("by_workspace_and_day_and_query", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("day", day).eq("query", normalized)
      )
      .unique();
    if (row) {
      await ctx.db.patch(row._id, {
        searches: row.searches + 1,
        zeroResultSearches: row.zeroResultSearches + isZero,
      });
    } else {
      await ctx.db.insert("helpCenterSearchDaily", {
        workspaceId: args.workspaceId,
        day,
        query: normalized,
        searches: 1,
        zeroResultSearches: isZero,
      });
    }
    return { recorded: true };
  },
});

type DailyPoint = { day: string; views: number; helpful: number; notHelpful: number };

export type ArticleStatsResult = {
  views: number;
  helpful: number;
  notHelpful: number;
  helpfulRatio: number | null;
  daily: DailyPoint[];
};

/** Views and votes of one article over the last 7, 30 or 90 days, with one point per day. */
export const getArticleStats = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    days: periodValidator,
  },
  permission: "articles.read",
  handler: async (ctx, args): Promise<ArticleStatsResult> => {
    const article = await ctx.db.get(args.articleId);
    if (!article || article.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Article not found");
    }
    return await computeArticleStats(ctx, args.articleId, args.days as Period);
  },
});

/** Views and votes of one article per day over a period. Shared with the public API (#33). */
export async function computeArticleStats(
  ctx: Pick<QueryCtx, "db">,
  articleId: Id<"articles">,
  period: 7 | 30 | 90
): Promise<ArticleStatsResult> {
  const days = periodDays(Date.now(), period);
  const rows = await ctx.db
    .query("articleDailyStats")
    .withIndex("by_article_and_day", (q) =>
      q
        .eq("articleId", articleId)
        .gte("day", days[0])
        .lte("day", days[days.length - 1])
    )
    .take(days.length);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const daily = days.map((day) => {
    const row = byDay.get(day);
    return {
      day,
      views: row?.views ?? 0,
      helpful: row?.helpful ?? 0,
      notHelpful: row?.notHelpful ?? 0,
    };
  });
  const views = daily.reduce((sum, point) => sum + point.views, 0);
  const helpful = daily.reduce((sum, point) => sum + point.helpful, 0);
  const notHelpful = daily.reduce((sum, point) => sum + point.notHelpful, 0);
  return { views, helpful, notHelpful, helpfulRatio: helpfulRatio(helpful, notHelpful), daily };
}

type ArticleSummary = {
  articleId: Id<"articles">;
  title: string;
  views: number;
  helpful: number;
  notHelpful: number;
  helpfulRatio: number | null;
};

type SearchSummary = { query: string; searches: number; zeroResultSearches: number };

export type HelpCenterStatsResult = {
  views: number;
  helpful: number;
  notHelpful: number;
  helpfulRatio: number | null;
  searches: number;
  zeroResultSearches: number;
  topArticles: ArticleSummary[];
  lowestRatedArticles: ArticleSummary[];
  searchesWithoutResults: SearchSummary[];
  topSearches: SearchSummary[];
  truncated: boolean;
};

/**
 * Help center over the last 7, 30 or 90 days: totals, most viewed and lowest rated articles,
 * searches without results. Reads at most MAX_STATS_ROWS aggregate rows per table, most recent
 * days first.
 */
export const getHelpCenterStats = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    days: periodValidator,
  },
  permission: "articles.read",
  handler: async (ctx, args): Promise<HelpCenterStatsResult> => {
    const days = periodDays(Date.now(), args.days as Period);
    const firstDay = days[0];
    const lastDay = days[days.length - 1];

    const articleRows = await ctx.db
      .query("articleDailyStats")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId).gte("day", firstDay).lte("day", lastDay)
      )
      .order("desc")
      .take(MAX_STATS_ROWS);
    const searchRows = await ctx.db
      .query("helpCenterSearchDaily")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId).gte("day", firstDay).lte("day", lastDay)
      )
      .order("desc")
      .take(MAX_STATS_ROWS);

    const perArticle = new Map<
      Id<"articles">,
      { views: number; helpful: number; notHelpful: number }
    >();
    for (const row of articleRows) {
      const current = perArticle.get(row.articleId) ?? { views: 0, helpful: 0, notHelpful: 0 };
      current.views += row.views;
      current.helpful += row.helpful;
      current.notHelpful += row.notHelpful;
      perArticle.set(row.articleId, current);
    }

    const perQuery = new Map<string, SearchSummary>();
    for (const row of searchRows) {
      const current = perQuery.get(row.query) ?? {
        query: row.query,
        searches: 0,
        zeroResultSearches: 0,
      };
      current.searches += row.searches;
      current.zeroResultSearches += row.zeroResultSearches;
      perQuery.set(row.query, current);
    }

    const counted = [...perArticle.entries()].map(([articleId, counts]) => ({
      articleId,
      ...counts,
      helpfulRatio: helpfulRatio(counts.helpful, counts.notHelpful),
    }));
    const topCandidates = counted
      .filter((entry) => entry.views > 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, TOP_LIMIT);
    const lowestCandidates = counted
      .filter((entry) => entry.helpfulRatio !== null)
      .sort(
        (a, b) =>
          (a.helpfulRatio ?? 0) - (b.helpfulRatio ?? 0) ||
          b.notHelpful - a.notHelpful ||
          b.views - a.views
      )
      .slice(0, TOP_LIMIT);

    // Titles of the listed articles only; deleted articles drop out of the lists
    const titles = new Map<Id<"articles">, string>();
    for (const entry of [...topCandidates, ...lowestCandidates]) {
      if (titles.has(entry.articleId)) continue;
      const article = await ctx.db.get(entry.articleId);
      if (article && article.workspaceId === args.workspaceId) {
        titles.set(entry.articleId, article.title);
      }
    }
    const withTitle = (entries: typeof counted): ArticleSummary[] =>
      entries
        .filter((entry) => titles.has(entry.articleId))
        .map((entry) => ({ ...entry, title: titles.get(entry.articleId) ?? "" }));

    const queries = [...perQuery.values()];
    const views = counted.reduce((sum, entry) => sum + entry.views, 0);
    const helpful = counted.reduce((sum, entry) => sum + entry.helpful, 0);
    const notHelpful = counted.reduce((sum, entry) => sum + entry.notHelpful, 0);

    return {
      views,
      helpful,
      notHelpful,
      helpfulRatio: helpfulRatio(helpful, notHelpful),
      searches: queries.reduce((sum, entry) => sum + entry.searches, 0),
      zeroResultSearches: queries.reduce((sum, entry) => sum + entry.zeroResultSearches, 0),
      topArticles: withTitle(topCandidates),
      lowestRatedArticles: withTitle(lowestCandidates),
      searchesWithoutResults: queries
        .filter((entry) => entry.zeroResultSearches > 0)
        .sort(
          (a, b) => b.zeroResultSearches - a.zeroResultSearches || a.query.localeCompare(b.query)
        )
        .slice(0, SEARCH_LIMIT),
      topSearches: [...queries]
        .sort((a, b) => b.searches - a.searches || a.query.localeCompare(b.query))
        .slice(0, TOP_LIMIT),
      truncated: articleRows.length >= MAX_STATS_ROWS || searchRows.length >= MAX_STATS_ROWS,
    };
  },
});

/** Deletes view marks older than two days and searches older than the reporting window. */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const now = Date.now();
    const marks = await ctx.db
      .query("articleViewMarks")
      .withIndex("by_day", (q) => q.lt("day", dayKey(now - VIEW_MARK_RETENTION_DAYS * DAY_MS)))
      .take(PURGE_BATCH);
    for (const mark of marks) {
      await ctx.db.delete(mark._id);
    }
    const searches = await ctx.db
      .query("helpCenterSearchDaily")
      .withIndex("by_day", (q) => q.lt("day", dayKey(now - SEARCH_RETENTION_DAYS * DAY_MS)))
      .take(PURGE_BATCH);
    for (const search of searches) {
      await ctx.db.delete(search._id);
    }
    if (marks.length === PURGE_BATCH || searches.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.articleStats.purgeExpired, {});
    }
    return null;
  },
});
