"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Button } from "@answel/ui";
import { ArrowLeft, Eye, Search, SearchX, ThumbsUp } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import {
  STATS_PERIODS,
  formatHelpfulRatio,
  useHelpCenterStatsConvex,
  type ArticleSummary,
  type StatsPeriod,
} from "../../articles/hooks/useArticleStatsConvex";

function SummaryCard({
  title,
  value,
  description,
  icon: Icon,
  testId,
}: {
  title: string;
  value: string | number;
  description: string;
  icon: React.ElementType;
  testId?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold" data-testid={testId}>
          {value}
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function ArticleRows({
  articles,
  metric,
  emptyText,
  testId,
}: {
  articles: ArticleSummary[];
  metric: "views" | "ratio";
  emptyText: string;
  testId: string;
}) {
  if (articles.length === 0) {
    return <p className="text-muted-foreground text-center py-8">{emptyText}</p>;
  }
  const maxViews = Math.max(1, ...articles.map((article) => article.views));
  return (
    <div className="space-y-3" data-testid={testId}>
      {articles.map((article) => {
        const width =
          metric === "views" ? (article.views / maxViews) * 100 : (article.helpfulRatio ?? 0) * 100;
        return (
          <div key={article.articleId} className="flex items-center gap-4">
            <Link
              href={`/articles/${article.articleId}`}
              className="w-48 truncate text-sm hover:underline"
              title={article.title}
            >
              {article.title}
            </Link>
            <div className="flex-1 h-6 bg-muted rounded overflow-hidden">
              <div
                className={`h-full transition-all ${
                  metric === "views"
                    ? "bg-primary"
                    : (article.helpfulRatio ?? 0) >= 0.7
                      ? "bg-green-500"
                      : (article.helpfulRatio ?? 0) >= 0.4
                        ? "bg-yellow-500"
                        : "bg-red-500"
                }`}
                style={{ width: `${width}%` }}
              />
            </div>
            <span className="w-32 text-sm text-right">
              {metric === "views"
                ? `${article.views} views`
                : `${formatHelpfulRatio(article.helpfulRatio)} (${article.helpful}/${
                    article.helpful + article.notHelpful
                  })`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function HelpCenterReportContent() {
  const { activeWorkspace } = useAuth();
  const [days, setDays] = useState<StatsPeriod>(30);
  const stats = useHelpCenterStatsConvex(activeWorkspace?._id, days);

  if (!activeWorkspace) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">Select a workspace to view reports</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <Link href="/reports">
            <Button variant="ghost" size="icon" aria-label="Back to reports">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Help Center</h1>
            <p className="text-muted-foreground">
              Article views, helpful votes and searches from the widget and the help center
            </p>
          </div>
        </div>
        <div className="flex items-center border rounded-lg">
          {STATS_PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              onClick={() => setDays(period)}
              aria-pressed={days === period}
              className={`px-3 py-1.5 text-sm ${
                days === period ? "bg-primary text-primary-foreground" : "hover:bg-muted"
              } ${period === 7 ? "rounded-l-lg" : period === 90 ? "rounded-r-lg" : ""}`}
            >
              {period} Days
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          title="Article Views"
          value={stats?.views ?? 0}
          description="Once per reader, article and day"
          icon={Eye}
          testId="help-center-report-views"
        />
        <SummaryCard
          title="Helpful Ratio"
          value={stats ? formatHelpfulRatio(stats.helpfulRatio) : "-"}
          description={`${stats?.helpful ?? 0} helpful, ${stats?.notHelpful ?? 0} not helpful`}
          icon={ThumbsUp}
          testId="help-center-report-ratio"
        />
        <SummaryCard
          title="Searches"
          value={stats?.searches ?? 0}
          description="Widget and help center"
          icon={Search}
        />
        <SummaryCard
          title="Searches Without Results"
          value={stats?.zeroResultSearches ?? 0}
          description="Topics your articles may be missing"
          icon={SearchX}
          testId="help-center-report-zero-results"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Most Viewed Articles</CardTitle>
            <CardDescription>Top articles by views over the period</CardDescription>
          </CardHeader>
          <CardContent>
            <ArticleRows
              articles={stats?.topArticles ?? []}
              metric="views"
              emptyText="No article views in this period"
              testId="help-center-report-top-articles"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lowest Rated Articles</CardTitle>
            <CardDescription>Articles with the lowest share of helpful votes</CardDescription>
          </CardHeader>
          <CardContent>
            <ArticleRows
              articles={stats?.lowestRatedArticles ?? []}
              metric="ratio"
              emptyText="No votes in this period"
              testId="help-center-report-lowest-rated"
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Searches Without Results</CardTitle>
          <CardDescription>
            What readers looked for and did not find. Search texts are kept 90 days.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {stats && stats.searchesWithoutResults.length > 0 ? (
            <table className="w-full" data-testid="help-center-report-zero-result-table">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-2 font-medium">Search</th>
                  <th className="text-right py-3 px-2 font-medium">Without results</th>
                  <th className="text-right py-3 px-2 font-medium">Total searches</th>
                </tr>
              </thead>
              <tbody>
                {stats.searchesWithoutResults.map((search) => (
                  <tr key={search.query} className="border-b hover:bg-muted/50">
                    <td className="py-3 px-2">{search.query}</td>
                    <td className="text-right py-3 px-2 font-medium">
                      {search.zeroResultSearches}
                    </td>
                    <td className="text-right py-3 px-2">{search.searches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted-foreground text-center py-8">
              No searches without results in this period
            </p>
          )}
        </CardContent>
      </Card>

      {stats?.truncated && (
        <p className="text-xs text-muted-foreground">
          Very active period: the figures cover the most recent part of it only.
        </p>
      )}
    </div>
  );
}

export default function HelpCenterReportPage() {
  return (
    <AppLayout>
      <HelpCenterReportContent />
    </AppLayout>
  );
}
