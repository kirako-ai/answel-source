"use client";

interface OutboundStats {
  shown: number;
  clicked: number;
  dismissed: number;
  clickRate: number;
}

interface OutboundStatisticsPanelProps {
  stats?: OutboundStats | null;
}

export function OutboundStatisticsPanel({ stats }: OutboundStatisticsPanelProps) {
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-6">
      <h2 className="mb-4 text-lg font-medium text-foreground">Statistics</h2>
      {stats ? (
        <div className="space-y-3">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Shown</span>
            <span className="font-medium">{stats.shown}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Clicked</span>
            <span className="font-medium">{stats.clicked}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Dismissed</span>
            <span className="font-medium">{stats.dismissed}</span>
          </div>
          <hr className="border-border" />
          <div className="flex justify-between">
            <span className="text-muted-foreground">Click Rate</span>
            <span className="font-medium">{stats.clickRate.toFixed(1)}%</span>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No data yet</p>
      )}
    </div>
  );
}
