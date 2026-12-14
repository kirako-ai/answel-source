"use client";

import Link from "next/link";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTableShell,
  EmptyState,
  MetricCard,
  SkeletonCard,
  SkeletonRows,
} from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  formatHelpfulRatio,
  useHelpCenterStatsConvex,
  type ArticleSummary,
} from "../../articles/hooks/useArticleStatsConvex";
import { downloadCsv, type ReportPeriod } from "../reportFormat";
import { TerminalBarList } from "../TerminalCharts";
import { ExportCsvButton, ReportPageHeader, WorkspaceRequired } from "../reportChrome";

function articleItems(articles: ArticleSummary[], metric: "views" | "ratio") {
  return articles.map((article) => {
    const ratio = article.helpfulRatio ?? 0;
    return {
      key: String(article.articleId),
      label: (
        <Link
          href={`/articles/${article.articleId}`}
          className="hover:underline"
          title={article.title}
        >
          {article.title}
        </Link>
      ),
      value: metric === "views" ? article.views : Math.round(ratio * 100),
      display:
        metric === "views"
          ? `${article.views} views`
          : `${formatHelpfulRatio(article.helpfulRatio)} (${article.helpful}/${
              article.helpful + article.notHelpful
            })`,
      tone:
        metric === "views"
          ? ("accent" as const)
          : ratio >= 0.7
            ? ("positive" as const)
            : ratio >= 0.4
              ? ("warning" as const)
              : ("negative" as const),
    };
  });
}

export function HelpCenterPanel({
  period,
  onPeriodChange,
  variant = "embedded",
}: {
  period: ReportPeriod;
  onPeriodChange?: (period: ReportPeriod) => void;
  variant?: "embedded" | "page";
}) {
  const { activeWorkspace } = useAuth();
  const days: 7 | 30 | 90 = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const stats = useHelpCenterStatsConvex(activeWorkspace?._id, days);

  const exportCsv = () => {
    if (!stats) return;
    downloadCsv(
      `help-center-searches-without-results-${period}.csv`,
      ["Search", "Without results", "Total searches"],
      stats.searchesWithoutResults.map((search) => [
        search.query,
        search.zeroResultSearches,
        search.searches,
      ])
    );
  };

  if (!activeWorkspace) return <WorkspaceRequired />;

  const searches = stats?.searchesWithoutResults ?? [];
  const topItems = articleItems(stats?.topArticles ?? [], "views");
  const lowestItems = articleItems(stats?.lowestRatedArticles ?? [], "ratio");
  const toolbar =
    variant === "page" && onPeriodChange ? (
      <ReportPageHeader
        title="Help Center"
        description="Article views, helpful votes, and searches without results"
        period={period}
        onPeriodChange={onPeriodChange}
        actions={<ExportCsvButton onClick={exportCsv} />}
      />
    ) : (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ExportCsvButton onClick={exportCsv} />
      </div>
    );

  if (stats === undefined) {
    return (
      <div className="space-y-6" aria-busy="true">
        {toolbar}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
        </div>
        <SkeletonRows rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Article Views"
          value={<span data-testid="help-center-report-views">{stats?.views ?? 0}</span>}
          hint="Once per reader, article and day"
          glowTone="ai"
        />
        <MetricCard
          label="Helpful Ratio"
          value={
            <span data-testid="help-center-report-ratio">
              {stats ? formatHelpfulRatio(stats.helpfulRatio) : "-"}
            </span>
          }
          hint={`${stats?.helpful ?? 0} helpful, ${stats?.notHelpful ?? 0} not helpful`}
          glowTone="open"
        />
        <MetricCard
          label="Searches"
          value={stats?.searches ?? 0}
          hint="Widget and help center"
          glowTone="amber"
        />
        <MetricCard
          label="Searches Without Results"
          value={
            <span data-testid="help-center-report-zero-results">
              {stats?.zeroResultSearches ?? 0}
            </span>
          }
          hint="Topics your articles may be missing"
          glowTone="amber"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Most viewed articles</CardTitle>
            <CardDescription>Top articles by views</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6" data-testid="help-center-report-top-articles">
            {topItems.length > 0 ? (
              <TerminalBarList ariaLabel="Most viewed articles" items={topItems} />
            ) : (
              <EmptyState
                title="No article views in this period"
                description="Views appear once readers open published help center articles."
              />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Lowest rated articles</CardTitle>
            <CardDescription>Lowest share of helpful votes</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6" data-testid="help-center-report-lowest-rated">
            {lowestItems.length > 0 ? (
              <TerminalBarList ariaLabel="Lowest rated articles" items={lowestItems} />
            ) : (
              <EmptyState
                title="No votes in this period"
                description="Reader feedback votes will surface articles that need improvement."
              />
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Searches without results</CardTitle>
          <CardDescription>
            What readers looked for and did not find. Search texts are kept 90 days.
          </CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          {searches.length > 0 ? (
            <DataTableShell>
              <table data-testid="help-center-report-zero-result-table">
                <thead>
                  <tr>
                    <th>Search</th>
                    <th className="text-right">Without results</th>
                    <th className="text-right">Total searches</th>
                  </tr>
                </thead>
                <tbody>
                  {searches.map((search) => (
                    <tr key={search.query} className="terminal-card-interactive">
                      <td>{search.query}</td>
                      <td className="text-right font-mono tabular-nums">
                        {search.zeroResultSearches}
                      </td>
                      <td className="text-right font-mono tabular-nums text-muted-foreground">
                        {search.searches}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          ) : (
            <EmptyState
              title="No searches without results in this period"
              description="Every recorded search matched at least one article."
            />
          )}
        </div>
      </Card>

      {stats?.truncated ? (
        <p className="text-xs text-muted-foreground">
          Very active period: the figures cover the most recent part of it only.
        </p>
      ) : null}
    </div>
  );
}
