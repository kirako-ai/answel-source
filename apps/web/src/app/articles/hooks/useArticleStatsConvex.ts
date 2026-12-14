"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

/** Help center statistics in the admin app (#192). */

export type StatsPeriod = 7 | 30 | 90;

export const STATS_PERIODS: StatsPeriod[] = [7, 30, 90];

export type ArticleStats = {
  views: number;
  helpful: number;
  notHelpful: number;
  helpfulRatio: number | null;
  daily: Array<{ day: string; views: number; helpful: number; notHelpful: number }>;
};

export type ArticleSummary = {
  articleId: Id<"articles">;
  title: string;
  views: number;
  helpful: number;
  notHelpful: number;
  helpfulRatio: number | null;
};

export type SearchSummary = { query: string; searches: number; zeroResultSearches: number };

export type HelpCenterStats = {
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

const ARTICLE_STATS_QUERY_REF = webQueryRef<
  { workspaceId: Id<"workspaces">; articleId: Id<"articles">; days: StatsPeriod },
  ArticleStats
>("articleStats:getArticleStats");

const HELP_CENTER_STATS_QUERY_REF = webQueryRef<
  { workspaceId: Id<"workspaces">; days: StatsPeriod },
  HelpCenterStats
>("articleStats:getHelpCenterStats");

export function useArticleStatsConvex(
  workspaceId: Id<"workspaces"> | undefined,
  articleId: Id<"articles"> | undefined,
  days: StatsPeriod
) {
  return useWebQuery(
    ARTICLE_STATS_QUERY_REF,
    workspaceId && articleId ? { workspaceId, articleId, days } : "skip"
  );
}

export function useHelpCenterStatsConvex(
  workspaceId: Id<"workspaces"> | undefined,
  days: StatsPeriod
) {
  return useWebQuery(HELP_CENTER_STATS_QUERY_REF, workspaceId ? { workspaceId, days } : "skip");
}

/** "75%", or "-" when nobody voted. */
export function formatHelpfulRatio(ratio: number | null): string {
  return ratio === null ? "-" : `${Math.round(ratio * 100)}%`;
}
