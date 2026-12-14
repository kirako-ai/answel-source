"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  EmptyState,
  InteractiveLogsTable,
  PageHeader,
  PeriodSegmentedControl,
  type LogEntry,
  type LogLevel,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useAuditLogViewerConvex } from "../settings/hooks/useSettingsSectionsConvex";

const RANGES = [
  { value: "1", label: "24h" },
  { value: "7", label: "7d" },
  { value: "30", label: "30d" },
  { value: "90", label: "90d" },
] as const;

function logLevel(action: string): LogLevel {
  const value = action.toLowerCase();
  if (/(delete|remove|revoke|fail|error|denied)/.test(value)) return "error";
  if (/(export|rotate|secret|permission|security)/.test(value)) return "warning";
  if (/(create|invite|enable|login|verify)/.test(value)) return "success";
  return "info";
}

function formatAction(action: string) {
  return action
    .split(".")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" → ");
}

function AuditLogsContent(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const [timeRangeDays, setTimeRangeDays] = useState<"1" | "7" | "30" | "90">("30");
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const { startTime, endTime } = useMemo(() => {
    const now = Date.now();
    return {
      startTime: now - Number(timeRangeDays) * 24 * 60 * 60 * 1000,
      endTime: now,
    };
  }, [timeRangeDays]);

  if (!activeWorkspace?._id) {
    return (
      <AppPageShell>
        <PageHeader eyebrow="SECURITY" title="Audit logs" />
        <EmptyState
          title="Select a workspace"
          description="Security history is kept per workspace."
        />
      </AppPageShell>
    );
  }

  return (
    <AuditLogsTable
      workspaceId={activeWorkspace._id}
      startTime={startTime}
      endTime={endTime}
      timeRangeDays={timeRangeDays}
      onTimeRangeChange={setTimeRangeDays}
      isExporting={isExporting}
      setIsExporting={setIsExporting}
      exportNotice={exportNotice}
      setExportNotice={setExportNotice}
    />
  );
}

function AuditLogsTable({
  workspaceId,
  startTime,
  endTime,
  timeRangeDays,
  onTimeRangeChange,
  isExporting,
  setIsExporting,
  exportNotice,
  setExportNotice,
}: {
  workspaceId: Id<"workspaces">;
  startTime: number;
  endTime: number;
  timeRangeDays: "1" | "7" | "30" | "90";
  onTimeRangeChange: (value: "1" | "7" | "30" | "90") => void;
  isExporting: boolean;
  setIsExporting: (value: boolean) => void;
  exportNotice: string | null;
  setExportNotice: (value: string | null) => void;
}) {
  const {
    auditAccess,
    auditLogs,
    canExportAuditLogs,
    canReadAuditLogs,
    exportLogs,
    logExportMutation,
  } = useAuditLogViewerConvex(workspaceId, true, { startTime, endTime }, isExporting);
  const isAuditUnauthenticated = auditAccess?.status === "unauthenticated";

  useEffect(() => {
    if (!exportLogs || !isExporting) return;
    const blob = new Blob([JSON.stringify(exportLogs.data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `audit-logs-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    void logExportMutation({
      workspaceId,
      exportType: "auditLogs",
      recordCount: exportLogs.count,
    });
    setExportNotice(`Exported ${exportLogs.count} matching audit entries.`);
    setIsExporting(false);
  }, [exportLogs, isExporting, logExportMutation, setExportNotice, setIsExporting, workspaceId]);

  const handleExport = () => {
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
    setIsExporting(true);
  };

  const logs: LogEntry[] = (auditLogs ?? []).map((log) => ({
    id: log._id,
    timestamp: log.timestamp,
    level: logLevel(log.action),
    source: log.resourceType ?? log.actorType ?? "workspace",
    message: `${formatAction(log.action)}${log.actorName ? ` · ${log.actorName}` : ""}`,
    statusCode: log.resourceId ? log.resourceId.slice(0, 8) : undefined,
    details: {
      action: log.action,
      actor: log.actorName ?? log.actorId ?? log.actorType ?? "unknown",
      actorEmail: log.actorEmail,
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      metadata: log.metadata ?? log.details ?? {},
    },
  }));

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        eyebrow="SECURITY"
        title="Audit logs"
        description="Search, filter, and expand security events for this workspace."
        actions={
          <PeriodSegmentedControl
            ariaLabel="Time range"
            value={timeRangeDays}
            onValueChange={onTimeRangeChange}
            options={RANGES.map((range) => ({ value: range.value, label: range.label }))}
          />
        }
      />
      {auditAccess === undefined ? (
        <p className="text-sm text-muted-foreground">Loading audit permissions...</p>
      ) : isAuditUnauthenticated ? (
        <EmptyState
          title="Sign in required"
          description="Authenticate to access audit logs."
          data-testid="audit-logs-read-unauthenticated"
        />
      ) : !canReadAuditLogs ? (
        <EmptyState
          title="Permission denied"
          description="Your account does not have permission to read audit logs."
          data-testid="audit-logs-read-denied"
        />
      ) : (
        <div className="space-y-3">
          <InteractiveLogsTable
            logs={logs}
            searchPlaceholder="Search audit logs"
            emptyMessage="No audit logs found"
            formatTimestamp={(timestamp) =>
              new Date(timestamp).toLocaleString(undefined, {
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              })
            }
            toolbar={
              <Button variant="outline" size="sm" onClick={handleExport} disabled={isExporting}>
                {isExporting ? "Exporting..." : "Export JSON"}
              </Button>
            }
          />
          <p className="text-xs text-muted-foreground">
            {exportNotice ??
              (canExportAuditLogs
                ? "Export requires data.export permission."
                : "You can view logs but cannot export without data.export permission.")}
          </p>
          {auditLogs && auditLogs.length >= 100 ? (
            <p className="text-center text-xs text-muted-foreground">
              Showing most recent 100 matching logs. Export for complete filtered history.
            </p>
          ) : null}
        </div>
      )}
    </AppPageShell>
  );
}

export default function AuditLogsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <AuditLogsContent />
    </AppLayout>
  );
}
