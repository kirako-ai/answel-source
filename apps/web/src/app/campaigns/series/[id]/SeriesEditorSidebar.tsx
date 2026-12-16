"use client";

import { Button } from "@answel/ui";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Link2,
  Plus,
  X,
} from "lucide-react";
import { getSeriesBlockColor, getSeriesBlockIcon, SERIES_BLOCK_TYPES } from "./seriesBlockUi";
import type {
  BlockType,
  ConnectionCondition,
  ReadinessIssue,
  ReadinessResult,
  SeriesBlock,
  SeriesConnection,
  SeriesStats,
} from "./seriesEditorTypes";

interface SeriesEditorSidebarProps {
  blocks: SeriesBlock[];
  connections: SeriesConnection[];
  blockMap: Map<string, SeriesBlock>;
  selectedConnectionId: string | null;
  connectionFromId: string;
  connectionToId: string;
  connectionCondition: ConnectionCondition;
  readinessResult: ReadinessResult | null;
  readinessBlockers: ReadinessIssue[];
  readinessWarnings: ReadinessIssue[];
  stats: SeriesStats | undefined;
  onAddBlock: (type: BlockType) => void;
  onConnectionFromIdChange: (value: string) => void;
  onConnectionToIdChange: (value: string) => void;
  onConnectionConditionChange: (value: ConnectionCondition) => void;
  onCreateConnection: () => void;
  onSelectConnection: (connectionId: string) => void;
  onDeleteConnection: (connectionId: string) => void;
  onFocusIssue: (issue: ReadinessIssue) => void;
}

export function SeriesEditorSidebar({
  blocks,
  connections,
  blockMap,
  selectedConnectionId,
  connectionFromId,
  connectionToId,
  connectionCondition,
  readinessResult,
  readinessBlockers,
  readinessWarnings,
  stats,
  onAddBlock,
  onConnectionFromIdChange,
  onConnectionToIdChange,
  onConnectionConditionChange,
  onCreateConnection,
  onSelectConnection,
  onDeleteConnection,
  onFocusIssue,
}: SeriesEditorSidebarProps): React.JSX.Element {
  return (
    <div className="w-80 space-y-6 overflow-auto border-r border-border bg-surface p-4">
      <h3 className="mb-4 font-medium text-foreground">Add Block</h3>
      <div className="grid grid-cols-2 gap-2">
        {SERIES_BLOCK_TYPES.map((type) => (
          <button
            key={type}
            onClick={() => onAddBlock(type)}
            className={`rounded-lg border p-3 text-left transition-shadow hover:border-border-strong ${getSeriesBlockColor(type)}`}
          >
            <div className="flex items-center gap-2 mb-1">{getSeriesBlockIcon(type)}</div>
            <div className="text-xs font-medium capitalize">{type}</div>
          </button>
        ))}
      </div>

      <div className="terminal-card space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h4 className="flex items-center gap-2 font-medium text-foreground">
          <Link2 className="h-4 w-4" />
          Connections
        </h4>
        <div className="space-y-2">
          <label className="block text-xs uppercase text-muted-foreground">From</label>
          <select
            value={connectionFromId}
            onChange={(event) => onConnectionFromIdChange(event.target.value)}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {blocks.map((block) => (
              <option key={`from-${block._id}`} value={block._id}>
                {block.type} ({block._id.slice(-5)})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="block text-xs uppercase text-muted-foreground">To</label>
          <select
            value={connectionToId}
            onChange={(event) => onConnectionToIdChange(event.target.value)}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {blocks.map((block) => (
              <option key={`to-${block._id}`} value={block._id}>
                {block.type} ({block._id.slice(-5)})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="block text-xs uppercase text-muted-foreground">Condition</label>
          <select
            value={connectionCondition}
            onChange={(event) => onConnectionConditionChange(event.target.value as ConnectionCondition)}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="default">default</option>
            <option value="yes">yes</option>
            <option value="no">no</option>
          </select>
        </div>
        <Button className="w-full" variant="outline" onClick={onCreateConnection}>
          <Plus className="h-4 w-4 mr-2" />
          Add Connection
        </Button>

        <div className="space-y-2">
          {connections.length === 0 && <p className="text-xs text-muted-foreground">No connections yet.</p>}
          {connections.map((connection) => {
            const from = blockMap.get(connection.fromBlockId);
            const to = blockMap.get(connection.toBlockId);
            return (
              <div
                key={connection._id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectConnection(connection._id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectConnection(connection._id);
                  }
                }}
                className={`w-full cursor-pointer text-left rounded-md border px-2 py-2 text-xs transition-colors ${
                  selectedConnectionId === connection._id
                    ? "border-primary bg-primary/10"
                    : "border-border hover:bg-surface-2"
                }`}
              >
                <div className="font-medium">{(from?.type ?? "?") + " -> " + (to?.type ?? "?")}</div>
                <div className="mt-1 flex items-center justify-between text-muted-foreground">
                  <span>branch: {connection.condition ?? "default"}</span>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteConnection(connection._id);
                    }}
                    className="rounded p-1 text-status-error hover:bg-status-error/10"
                    aria-label="Delete connection"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="terminal-card space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h4 className="font-medium text-foreground">Readiness</h4>
        {readinessResult ? (
          <>
            <div className="flex items-center gap-2 text-sm">
              {readinessResult.isReady ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-status-open" />
                  <span className="text-status-open">Ready for activation</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-status-error" />
                  <span className="text-status-error">Blocked ({readinessBlockers.length})</span>
                </>
              )}
            </div>

            {readinessBlockers.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs uppercase text-status-error">Blockers</p>
                {readinessBlockers.map((issue, index) => (
                  <button
                    key={`blocker-${issue.code}-${index}`}
                    className="w-full rounded-lg border border-status-error/40 bg-status-error/5 px-2 py-2 text-left text-xs"
                    onClick={() => onFocusIssue(issue)}
                  >
                    <p className="font-medium text-foreground">{issue.message}</p>
                    <p className="text-muted-foreground">{issue.remediation}</p>
                  </button>
                ))}
              </div>
            )}

            {readinessWarnings.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs uppercase text-status-snoozed">Warnings</p>
                {readinessWarnings.map((issue, index) => (
                  <button
                    key={`warning-${issue.code}-${index}`}
                    className="w-full rounded-lg border border-status-snoozed/40 bg-status-snoozed/5 px-2 py-2 text-left text-xs"
                    onClick={() => onFocusIssue(issue)}
                  >
                    <p className="font-medium text-foreground">{issue.message}</p>
                    <p className="text-muted-foreground">{issue.remediation}</p>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Computing readiness…</p>
        )}
      </div>

      {stats && (
        <div className="terminal-card mt-6 rounded-2xl border border-border bg-surface p-4">
          <h4 className="mb-3 flex items-center gap-2 font-medium text-foreground">
            <BarChart3 className="h-4 w-4" />
            Analytics
          </h4>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Entered</span>
              <span className="font-medium text-foreground">{stats.total}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Active</span>
              <span className="font-medium text-foreground">{stats.active}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Waiting</span>
              <span className="font-medium text-foreground">{stats.waiting}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Completed</span>
              <span className="font-medium text-foreground">{stats.completed}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Exited</span>
              <span className="font-medium text-foreground">{stats.exited}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Goal Reached</span>
              <span className="font-medium text-foreground">{stats.goalReached}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Failed</span>
              <span className="font-medium text-foreground">{stats.failed}</span>
            </div>
            {stats.failureReasons && stats.failureReasons.length > 0 && (
              <div
                className="mt-2 space-y-1 border-t border-border pt-2 text-xs"
                data-testid="series-failure-reasons"
              >
                <p className="font-medium text-status-error">Failure reasons</p>
                {stats.failureReasons.map((entry) => (
                  <div key={entry.reason} className="flex justify-between gap-2 text-muted-foreground">
                    <span>{entry.reason}</span>
                    <span className="shrink-0 font-medium text-foreground">{entry.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
