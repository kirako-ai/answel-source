"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import {
  STATS_PERIODS,
  formatHelpfulRatio,
  useArticleStatsConvex,
  type StatsPeriod,
} from "./hooks/useArticleStatsConvex";

/** Views and helpful votes of one article over 7, 30 or 90 days (#192). */
export function ArticleStatsPanel({
  workspaceId,
  articleId,
}: {
  workspaceId: Id<"workspaces"> | undefined;
  articleId: Id<"articles">;
}) {
  const [days, setDays] = useState<StatsPeriod>(30);
  const stats = useArticleStatsConvex(workspaceId, articleId, days);
  const maxViews = Math.max(1, ...(stats?.daily.map((point) => point.views) ?? [0]));

  return (
    <div className="bg-background rounded-lg border p-6 mt-6" data-testid="article-stats-panel">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-gray-600" />
          <h3 className="font-medium text-gray-900">Statistics</h3>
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

      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        <Stat
          label="Views"
          value={stats ? String(stats.views) : "-"}
          testId="article-stats-views"
        />
        <Stat label="Helpful" value={stats ? String(stats.helpful) : "-"} />
        <Stat label="Not helpful" value={stats ? String(stats.notHelpful) : "-"} />
        <Stat
          label="Helpful ratio"
          value={stats ? formatHelpfulRatio(stats.helpfulRatio) : "-"}
          testId="article-stats-ratio"
        />
      </div>

      {stats && stats.views > 0 ? (
        <div className="mt-4 flex items-end gap-px h-16" aria-label="Views per day">
          {stats.daily.map((point) => (
            <div
              key={point.day}
              title={`${point.day}: ${point.views} views`}
              className="flex-1 bg-primary/70 rounded-t-sm"
              style={{ height: `${(point.views / maxViews) * 100}%` }}
            />
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-500">No views in this period.</p>
      )}

      <p className="mt-4 text-xs text-gray-500">
        Views are counted once per reader and day, from the widget and the help center.{" "}
        <Link href="/reports/help-center" className="text-primary hover:underline">
          Help center statistics
        </Link>
      </p>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="rounded-md border border-gray-200 p-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-semibold text-gray-900" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}
