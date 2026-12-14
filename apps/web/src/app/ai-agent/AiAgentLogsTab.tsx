"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FilePlus2, FlaskConical, ScrollText } from "lucide-react";
import {
  Button,
  EmptyState,
  InteractiveLogsTable,
  PeriodSegmentedControl,
  SkeletonRows,
  type LogEntry,
  type PeriodOption,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import {
  useRecentAiResponses,
  type AiResponseLogFilter,
  type AiResponseLogItem,
} from "./hooks/useAiAgentHubConvex";
import { formatAiModelLabel, formatPercent, truncate } from "./format";

const LOG_LIMIT = 100;

const FILTER_OPTIONS: PeriodOption<AiResponseLogFilter>[] = [
  { value: "all", label: "All" },
  { value: "answered", label: "Answered" },
  { value: "handoff", label: "Handoff" },
  { value: "negative", label: "Negative" },
];

function toLogEntry(item: AiResponseLogItem): LogEntry {
  const level: LogEntry["level"] =
    item.feedback === "not_helpful"
      ? "error"
      : item.handoffTriggered
        ? "warning"
        : item.feedback === "helpful"
          ? "success"
          : "info";
  return {
    id: item._id,
    timestamp: item.createdAt,
    level,
    source: formatAiModelLabel(item.model),
    message: truncate(item.response || item.query, 160),
    statusCode: item.handoffTriggered ? "HANDOFF" : formatPercent(item.confidence),
    latencyMs: item.latencyMs ?? undefined,
    details: {
      query: item.query,
      response: item.response,
      confidence: item.confidence,
      handoffReason: item.handoffReason,
      feedback: item.feedback,
      sources: item.sources.map((source) => ({
        title: source.title,
        type: source.type,
        relevanceScore: source.relevanceScore,
        ...(source.url ? { url: source.url } : {}),
      })),
      conversationId: item.conversationId,
      openInInbox: `/inbox?conversation=${item.conversationId}`,
    },
  };
}

interface AiAgentLogsTabProps {
  workspaceId: Id<"workspaces">;
  onOpenPlayground: () => void;
  onReplayInPlayground?: (query: string) => void;
}

export function AiAgentLogsTab({
  workspaceId,
  onOpenPlayground,
  onReplayInPlayground,
}: AiAgentLogsTabProps): React.JSX.Element {
  const [filter, setFilter] = useState<AiResponseLogFilter>("all");
  const responses = useRecentAiResponses(workspaceId, filter, LOG_LIMIT);
  const logs = useMemo(() => (responses ?? []).map(toLogEntry), [responses]);

  const renderDetailsActions = useCallback(
    (entry: LogEntry) => {
      const item = (responses ?? []).find((candidate) => candidate._id === entry.id);
      if (!item) return null;
      return (
        <>
          {onReplayInPlayground && (
            <Button size="sm" variant="outline" onClick={() => onReplayInPlayground(item.query)}>
              <FlaskConical className="h-4 w-4" />
              Replay in Playground
            </Button>
          )}
          {item.conversationId && (
            <Button size="sm" variant="outline" asChild>
              <Link href={`/inbox?conversationId=${item.conversationId}`}>
                <ArrowUpRight className="h-4 w-4" />
                Open conversation
              </Link>
            </Button>
          )}
          <Button size="sm" variant="outline" asChild>
            <Link href={`/articles?create=article&title=${encodeURIComponent(item.query)}`}>
              <FilePlus2 className="h-4 w-4" />
              Create article
            </Link>
          </Button>
        </>
      );
    },
    [responses, onReplayInPlayground]
  );

  const filterControl = (
    <PeriodSegmentedControl
      options={FILTER_OPTIONS}
      value={filter}
      onValueChange={setFilter}
      ariaLabel="Filter AI replies"
    />
  );

  if (responses === undefined) {
    return (
      <div role="status" aria-label="Loading AI replies" data-testid="ai-agent-logs-loading">
        <SkeletonRows rows={6} />
      </div>
    );
  }

  if (responses.length === 0 && filter === "all") {
    return (
      <EmptyState
        icon={<ScrollText className="h-5 w-5" />}
        title="No AI replies yet"
        description="Every answer the agent sends to a customer shows up here, with its confidence, sources and feedback."
        action={
          <Button onClick={onOpenPlayground}>
            <FlaskConical className="h-4 w-4" />
            Try the Playground
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <InteractiveLogsTable
        data-testid="ai-agent-logs-table"
        logs={logs}
        levels={["info", "success", "warning", "error"]}
        searchPlaceholder="Search replies, queries, sources…"
        emptyMessage="No AI replies match this filter."
        toolbar={filterControl}
        renderDetailsActions={renderDetailsActions}
      />
    </div>
  );
}
