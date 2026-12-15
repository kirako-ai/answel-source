"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  SettingGroup,
  cn,
  toast,
} from "@answel/ui";
import { Download, RefreshCw, ScrollText } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { useAuditLogViewerConvex } from "./hooks/useSettingsSectionsConvex";

type AuditCategory = "Security" | "Team" | "API" | "Billing" | "Workspace";
type CategoryFilter = "All" | AuditCategory;

const CATEGORY_FILTERS: CategoryFilter[] = [
  "All",
  "Security",
  "Team",
  "API",
  "Billing",
  "Workspace",
];

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.session.created": "Session created",
  "user.invited": "Member invited",
  "member.invited": "Member invited",
  "user.role.changed": "Role changed",
  "user.removed": "Member removed",
  "user.ownership.transferred": "Ownership transferred",
  "workspace.settings.changed": "Workspace settings changed",
  "workspace.security.changed": "Security settings changed",
  "api_key.created": "API key created",
  "api_key.revoked": "API key revoked",
  "api.write": "API write",
  "billing.subscription.updated": "Subscription updated",
  "data.exported": "Data exported",
  "data.deleted": "Data deleted",
  "integration.created": "Integration created",
  "integration.updated": "Integration updated",
  "integration.revoked": "Integration revoked",
  "integration.disabled": "Integration disabled",
  "widget.identity.enabled": "Identity verification enabled",
  "widget.identity.disabled": "Identity verification disabled",
  "widget.identity.secret.rotated": "Identity secret rotated",
  "conversation.accessed": "Conversation opened",
  "conversation.exported": "Conversation exported",
  "visitor.merged": "Contacts merged",
};

function humanizeAction(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) return known;
  return action.replace(/[._]/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function auditCategory(action: string): AuditCategory {
  const code = action.toLowerCase();
  if (
    code.startsWith("security.") ||
    code.startsWith("auth.") ||
    code.startsWith("widget.identity") ||
    code === "workspace.security.changed"
  ) {
    return "Security";
  }
  if (
    code.startsWith("member.") ||
    code.startsWith("user.") ||
    code.startsWith("invitation.") ||
    code.startsWith("team.")
  ) {
    return "Team";
  }
  if (
    code.startsWith("api") ||
    code.startsWith("webhook") ||
    code.startsWith("integration") ||
    code.startsWith("oauth")
  ) {
    return "API";
  }
  if (code.startsWith("billing.")) return "Billing";
  return "Workspace";
}

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString("en-US");
}

function relativeTimestamp(timestamp: number, now = Date.now()): string {
  const delta = Math.max(0, now - timestamp);
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const date = new Date(timestamp);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}

function actorMonogram(name: string): string {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?").concat(parts[1]?.[0] ?? "").toUpperCase();
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function downloadBlob(filename: string, contents: string, type: string): void {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

type ExportRow = {
  timestamp?: unknown;
  action?: unknown;
  actorName?: unknown;
  actorEmail?: unknown;
  actorType?: unknown;
  actorId?: unknown;
  resourceType?: unknown;
  resourceId?: unknown;
};

function rowsFromExport(data: unknown): ExportRow[] {
  if (!Array.isArray(data)) return [];
  return data.filter((row): row is ExportRow => Boolean(row) && typeof row === "object");
}

function logsToCsv(rows: ExportRow[]): string {
  const headers = [
    "timestamp",
    "action",
    "label",
    "category",
    "actor",
    "actorEmail",
    "resourceType",
    "resourceId",
  ];
  const lines = rows.map((row) => {
    const action = typeof row.action === "string" ? row.action : "";
    return [
      row.timestamp,
      action,
      action ? humanizeAction(action) : "",
      action ? auditCategory(action) : "",
      row.actorName ?? row.actorId ?? row.actorType ?? "",
      row.actorEmail ?? "",
      row.resourceType ?? "",
      row.resourceId ?? "",
    ]
      .map(csvEscape)
      .join(",");
  });
  return [headers.join(","), ...lines].join("\n");
}

export function AuditLogViewer({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const [actionFilter, setActionFilter] = useState<string>("");
  const [actorFilter, setActorFilter] = useState<string>("");
  const [resourceTypeFilter, setResourceTypeFilter] = useState<string>("");
  const [resourceIdFilter, setResourceIdFilter] = useState<string>("");
  const [timeRangeDays, setTimeRangeDays] = useState<number>(30);
  const [asOf, setAsOf] = useState(() => Date.now());
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("All");
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportKind, setExportKind] = useState<"json" | "csv" | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [showViewer, setShowViewer] = useState(true);

  const { startTime, endTime } = useMemo(
    () => ({
      startTime: asOf - timeRangeDays * 24 * 60 * 60 * 1000,
      endTime: asOf,
    }),
    [asOf, timeRangeDays]
  );
  const {
    auditAccess,
    auditLogs,
    availableActions,
    canExportAuditLogs,
    canReadAuditLogs,
    exportLogs,
    logExportMutation,
  } = useAuditLogViewerConvex(
    workspaceId,
    showViewer,
    {
      action: actionFilter || undefined,
      actorId: (actorFilter.trim() as Id<"users">) || undefined,
      resourceType: resourceTypeFilter.trim() || undefined,
      resourceId: resourceIdFilter.trim() || undefined,
      startTime,
      endTime,
    },
    isExporting
  );
  const isAuditUnauthenticated = auditAccess?.status === "unauthenticated";

  const visibleLogs = useMemo(() => {
    if (!auditLogs) return auditLogs;
    if (categoryFilter === "All") return auditLogs;
    return auditLogs.filter((log) => auditCategory(log.action) === categoryFilter);
  }, [auditLogs, categoryFilter]);

  const beginExport = (kind: "json" | "csv") => {
    if (isAuditUnauthenticated) {
      setExportNotice("Export unavailable: sign in required.");
      return;
    }
    if (!canReadAuditLogs) {
      setExportNotice("Export unavailable: missing audit.read permission.");
      return;
    }
    if (!canExportAuditLogs) {
      setExportNotice("Export unavailable: missing data.export permission.");
      return;
    }
    setExportNotice(null);
    setExportKind(kind);
    setIsExporting(true);
  };

  useEffect(() => {
    if (!exportLogs || !isExporting || !exportKind) return;
    const stamp = new Date().toISOString().split("T")[0];
    if (exportKind === "json") {
      downloadBlob(
        `audit-logs-${stamp}.json`,
        JSON.stringify(exportLogs.data, null, 2),
        "application/json"
      );
      setExportNotice(`Exported ${exportLogs.count} matching audit entries.`);
    } else {
      const rows = rowsFromExport(exportLogs.data).filter((row) => {
        if (categoryFilter === "All") return true;
        return typeof row.action === "string" && auditCategory(row.action) === categoryFilter;
      });
      downloadBlob(`audit-logs-${stamp}.csv`, logsToCsv(rows), "text/csv");
      toast.success("Audit logs CSV downloaded");
      setExportNotice(`Exported ${rows.length} matching audit entries.`);
    }

    void logExportMutation({
      workspaceId,
      exportType: "auditLogs",
      recordCount: exportLogs.count,
    });
    setIsExporting(false);
    setExportKind(null);
  }, [categoryFilter, exportKind, exportLogs, isExporting, logExportMutation, workspaceId]);

  const selectedLog =
    selectedLogId && auditLogs
      ? (auditLogs.find((log) => log._id === selectedLogId) ?? null)
      : null;

  return (
    <SettingGroup
      headingLevel={3}
      icon={<ScrollText />}
      title="Audit Logs"
      description="View security-relevant activity in your workspace"
      headerAction={
        <div className="flex items-center gap-2">
          {showViewer ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAsOf(Date.now())}
              aria-label="Refresh audit logs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => setShowViewer((current) => !current)}>
            {showViewer ? "Hide" : "Show logs"}
          </Button>
        </div>
      }
    >
      {showViewer && (
        <div className="space-y-4 px-5 py-4">
          {auditAccess === undefined ? (
            <p className="text-sm text-muted-foreground">Loading audit permissions...</p>
          ) : isAuditUnauthenticated ? (
            <Alert data-testid="audit-logs-read-unauthenticated">
              <AlertTitle>Sign in required</AlertTitle>
              <AlertDescription>Authenticate to access audit logs.</AlertDescription>
            </Alert>
          ) : !canReadAuditLogs ? (
            <Alert variant="warning" role="status" data-testid="audit-logs-read-denied">
              <AlertTitle>Permission denied</AlertTitle>
              <AlertDescription>
                Your account does not have permission to read audit logs.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <NativeSelect
                  aria-label="Filter by action"
                  value={actionFilter}
                  onChange={(event) => setActionFilter(event.target.value)}
                >
                  <option value="">All Actions</option>
                  {availableActions?.map((action) => (
                    <option key={action} value={action}>
                      {humanizeAction(action)}
                    </option>
                  ))}
                </NativeSelect>

                <NativeSelect
                  aria-label="Time range"
                  value={timeRangeDays}
                  onChange={(event) => setTimeRangeDays(Number(event.target.value))}
                >
                  <option value={1}>Last 24 hours</option>
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={90}>Last 90 days</option>
                </NativeSelect>

                <Input
                  aria-label="Actor ID"
                  value={actorFilter}
                  onChange={(event) => setActorFilter(event.target.value)}
                  placeholder="Actor ID (optional)"
                  className="h-9 font-mono text-[13px]"
                />

                <div className="grid grid-cols-2 gap-2">
                  <Input
                    aria-label="Resource type"
                    value={resourceTypeFilter}
                    onChange={(event) => setResourceTypeFilter(event.target.value)}
                    placeholder="Resource type"
                    className="h-9"
                  />
                  <Input
                    aria-label="Resource ID"
                    value={resourceIdFilter}
                    onChange={(event) => setResourceIdFilter(event.target.value)}
                    placeholder="Resource ID"
                    className="h-9 font-mono text-[13px]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-border/70 bg-canvas/60 p-0.5"
                  role="tablist"
                  aria-label="Audit categories"
                >
                  {CATEGORY_FILTERS.map((category) => {
                    const active = categoryFilter === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setCategoryFilter(category)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-border-strong/70 bg-surface-2 text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => beginExport("json")}
                    disabled={isExporting}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {isExporting && exportKind === "json" ? "Exporting..." : "Export JSON"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => beginExport("csv")}
                    disabled={isExporting}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {isExporting && exportKind === "csv" ? "Exporting..." : "Download CSV"}
                  </Button>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                {canExportAuditLogs
                  ? (exportNotice ?? "Export requires data.export permission.")
                  : "You can view logs but cannot export without data.export permission."}
              </p>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr,1fr]">
                <div className="overflow-hidden rounded-xl border border-border">
                  <div className="max-h-96 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 border-b border-border bg-surface-2/95 backdrop-blur">
                        <tr>
                          <th className="label-mono p-3 text-left font-normal text-muted-foreground">
                            Time
                          </th>
                          <th className="label-mono p-3 text-left font-normal text-muted-foreground">
                            Action
                          </th>
                          <th className="label-mono p-3 text-left font-normal text-muted-foreground">
                            Actor
                          </th>
                          <th className="label-mono p-3 text-left font-normal text-muted-foreground">
                            Resource
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {visibleLogs?.length === 0 && (
                          <tr>
                            <td colSpan={4} className="p-6 text-center text-muted-foreground">
                              No audit logs found
                            </td>
                          </tr>
                        )}
                        {visibleLogs?.map((log) => {
                          const category = auditCategory(log.action);
                          const actorLabel =
                            log.actorType === "system"
                              ? "System"
                              : (log.actorName ?? log.actorEmail ?? "Unknown");
                          return (
                            <tr
                              key={log._id}
                              aria-selected={selectedLogId === log._id}
                              className={cn(
                                "cursor-pointer transition-colors hover:bg-foreground/[0.03]",
                                selectedLogId === log._id && "bg-primary/[0.06]"
                              )}
                              onClick={() => setSelectedLogId(log._id)}
                            >
                              <td className="whitespace-nowrap p-3 text-xs text-muted-foreground">
                                <time
                                  dateTime={new Date(log.timestamp).toISOString()}
                                  title={formatTimestamp(log.timestamp)}
                                >
                                  {relativeTimestamp(log.timestamp)}
                                </time>
                              </td>
                              <td className="p-3">
                                <div className="flex flex-col items-start gap-1">
                                  <span className="text-sm text-foreground">
                                    {humanizeAction(log.action)}
                                  </span>
                                  <Badge variant="secondary">{category}</Badge>
                                </div>
                              </td>
                              <td className="p-3">
                                <span className="flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[10px] font-semibold uppercase text-primary ring-1 ring-primary/30"
                                  >
                                    {actorMonogram(actorLabel)}
                                  </span>
                                  {log.actorType === "system" ? (
                                    <span className="italic text-muted-foreground">System</span>
                                  ) : log.actorName ? (
                                    <span className="truncate" title={log.actorEmail ?? undefined}>
                                      {log.actorName}
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">Unknown</span>
                                  )}
                                </span>
                              </td>
                              <td className="p-3 text-muted-foreground">
                                {log.resourceType}
                                {log.resourceId && (
                                  <span className="ml-1 font-mono text-xs">
                                    ({log.resourceId.slice(0, 8)}...)
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface-2/40 p-3">
                  <h4 className="label-mono mb-2 text-muted-foreground">Event details</h4>
                  {!selectedLog ? (
                    <p className="text-xs text-muted-foreground">
                      Select an event to inspect full metadata.
                    </p>
                  ) : (
                    <dl className="space-y-2 text-xs">
                      <div>
                        <dt className="inline font-medium text-foreground">Time: </dt>
                        <dd
                          className="inline text-muted-foreground"
                          title={formatTimestamp(selectedLog.timestamp)}
                        >
                          {relativeTimestamp(selectedLog.timestamp)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-foreground">Action: </dt>
                        <dd className="inline text-muted-foreground">
                          {humanizeAction(selectedLog.action)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-foreground">Category: </dt>
                        <dd className="inline text-muted-foreground">
                          {auditCategory(selectedLog.action)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-foreground">Actor: </dt>
                        <dd className="inline text-muted-foreground">
                          {selectedLog.actorName ?? selectedLog.actorId ?? selectedLog.actorType}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-foreground">Resource: </dt>
                        <dd className="inline font-mono text-muted-foreground">
                          {selectedLog.resourceType}
                          {selectedLog.resourceId ? `:${selectedLog.resourceId}` : ""}
                        </dd>
                      </div>
                      <pre className="max-h-56 overflow-x-auto rounded-lg border border-border bg-surface p-2 font-mono text-foreground">
                        {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
                      </pre>
                    </dl>
                  )}
                </div>
              </div>

              {auditLogs && auditLogs.length >= 100 && (
                <p className="text-center text-xs text-muted-foreground">
                  Showing most recent 100 matching logs. Export for complete filtered history.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </SettingGroup>
  );
}
