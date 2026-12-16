"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Badge, Button, DataTableShell, EmptyState, Input, SkeletonRows } from "@answel/ui";
import {
  ACTION_LABELS,
  SubscriptionBadge,
  formatAgo,
  formatCount,
  formatDate,
  formatDetails,
  formatPercent,
} from "./format";
import {
  usePlatformAlerts,
  usePlatformAuditLog,
  usePlatformSignups,
  usePlatformWorkspaces,
  type PlatformAuditEntry,
  type PlatformWorkspaceRow,
} from "./hooks/usePlatformAdminConvex";

export function workspaceHref(workspaceId: string): string {
  return `/platform?workspace=${encodeURIComponent(workspaceId)}`;
}

function UsageCell({ used, limit, alert }: { used: number; limit: number; alert: boolean }) {
  return (
    <span className={alert ? "font-mono text-xs text-destructive" : "font-mono text-xs"}>
      {formatCount(used)}
      <span className="text-muted-foreground">/{formatCount(limit)}</span>
    </span>
  );
}

function matches(row: PlatformWorkspaceRow, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [row.name, row.ownerEmail ?? "", row._id].some((value) =>
    value.toLowerCase().includes(needle)
  );
}

export function WorkspacesTab(): React.JSX.Element {
  const { results, status, loadMore } = usePlatformWorkspaces(true);
  const [search, setSearch] = useState("");
  const rows = useMemo(() => results.filter((row) => matches(row, search)), [results, search]);

  if (status === "LoadingFirstPage") {
    return <SkeletonRows rows={6} />;
  }

  return (
    <DataTableShell
      toolbar={
        <Input
          aria-label="Filter workspaces"
          placeholder="Filter by name, owner or ID"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-9 max-w-sm"
        />
      }
      footer={
        <>
          <span>
            {formatCount(rows.length)} of {formatCount(results.length)} loaded
          </span>
          {status === "CanLoadMore" || status === "LoadingMore" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={status === "LoadingMore"}
              onClick={() => loadMore(50)}
            >
              Load more
            </Button>
          ) : null}
        </>
      }
    >
      <table data-testid="platform-workspaces-table">
        <thead>
          <tr>
            <th>Workspace</th>
            <th>Status</th>
            <th className="hidden xl:table-cell">Created</th>
            <th className="text-right">Seats</th>
            <th className="text-right">AI</th>
            <th className="hidden lg:table-cell text-right">E-mails</th>
            <th className="hidden lg:table-cell">Last activity</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="py-8 text-center text-muted-foreground">
                No workspace matches.
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row._id}>
                <td className="max-w-[18rem]">
                  <Link
                    href={workspaceHref(row._id)}
                    className="block truncate font-medium text-foreground hover:underline"
                  >
                    {row.name}
                  </Link>
                  <span className="block truncate text-xs text-muted-foreground">
                    {row.ownerEmail ?? "no owner"}
                  </span>
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SubscriptionBadge status={row.status} suspended={row.suspended} />
                    {row.founder ? <Badge variant="outline">FOUNDER</Badge> : null}
                  </div>
                  {row.status === "trialing" && row.trialEndsAt ? (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      ends {formatDate(row.trialEndsAt)}
                    </span>
                  ) : null}
                </td>
                <td className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">
                  {formatDate(row.createdAt)}
                </td>
                <td className="text-right font-mono text-xs">{row.members}</td>
                <td className="text-right">
                  <UsageCell
                    used={row.ai.responses}
                    limit={row.ai.included}
                    alert={row.ai.quotaReached}
                  />
                </td>
                <td className="hidden text-right lg:table-cell">
                  <UsageCell
                    used={row.email.used}
                    limit={row.email.included}
                    alert={row.email.used > 0 && row.email.remaining === 0}
                  />
                </td>
                <td
                  className="hidden whitespace-nowrap text-muted-foreground lg:table-cell"
                  title={
                    row.lastActivityAt ? new Date(row.lastActivityAt).toISOString() : undefined
                  }
                >
                  {formatAgo(row.lastActivityAt)}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </DataTableShell>
  );
}

function AlertSection({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="terminal-card rounded-2xl border border-border p-4">
      <h2 className="label-mono mb-3 flex items-center justify-between text-muted-foreground">
        <span>{title}</span>
        <span className={count > 0 ? "text-status-snoozed" : undefined}>{count}</span>
      </h2>
      {count === 0 ? <p className="text-sm text-muted-foreground">Nothing to report.</p> : children}
    </section>
  );
}

export function AlertsTab(): React.JSX.Element {
  const alerts = usePlatformAlerts(true);
  if (alerts === undefined) {
    return <SkeletonRows rows={4} />;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="platform-alerts">
      <AlertSection title="QUOTA USED UP" count={alerts.quota.length}>
        <ul className="space-y-2 text-sm">
          {alerts.quota.map((alert) => (
            <li key={`${alert.workspaceId}-${alert.kind}`} className="flex justify-between gap-2">
              <Link href={workspaceHref(alert.workspaceId)} className="truncate hover:underline">
                {alert.workspaceName}
              </Link>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {alert.kind === "ai" ? "AI" : "E-MAIL"} · until {formatDate(alert.periodEnd)}
              </span>
            </li>
          ))}
        </ul>
      </AlertSection>
      <AlertSection title="FAILED PAYMENTS" count={alerts.failedPayments.length}>
        <ul className="space-y-2 text-sm">
          {alerts.failedPayments.map((alert) => (
            <li key={alert.workspaceId} className="flex justify-between gap-2">
              <Link href={workspaceHref(alert.workspaceId)} className="truncate hover:underline">
                {alert.workspaceName}
              </Link>
              <span className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground">
                read-only {formatDate(alert.readOnlySince)}
                {alert.subscriptionUrl ? (
                  <a
                    href={alert.subscriptionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${alert.workspaceName} in Stripe`}
                    className="hover:text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </AlertSection>
      <AlertSection title="BOUNCES & COMPLAINTS · 30 D" count={alerts.deliverability.length}>
        <ul className="space-y-2 text-sm">
          {alerts.deliverability.map((alert) => (
            <li key={alert.workspaceId} className="flex justify-between gap-2">
              <Link href={workspaceHref(alert.workspaceId)} className="truncate hover:underline">
                {alert.workspaceName}
              </Link>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {formatPercent(alert.bounceRate)} bounced · {formatPercent(alert.complaintRate)}{" "}
                complaints · {formatCount(alert.sent)} sent
              </span>
            </li>
          ))}
        </ul>
      </AlertSection>
    </div>
  );
}

export function SignupsTab(): React.JSX.Element {
  const signups = usePlatformSignups(true);
  if (signups === undefined) {
    return <SkeletonRows rows={6} />;
  }
  if (signups.length === 0) {
    return <EmptyState title="No sign-up yet" description="New accounts show up here." />;
  }
  return (
    <DataTableShell>
      <table>
        <thead>
          <tr>
            <th>Account</th>
            <th>Workspace</th>
            <th>Signed up</th>
            <th className="hidden md:table-cell">E-mail</th>
          </tr>
        </thead>
        <tbody>
          {signups.map((signup) => (
            <tr key={signup.userId}>
              <td className="max-w-[18rem]">
                <span className="block truncate">{signup.email}</span>
                {signup.name ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {signup.name}
                  </span>
                ) : null}
              </td>
              <td className="max-w-[14rem] truncate">
                {signup.workspaceId ? (
                  <Link href={workspaceHref(signup.workspaceId)} className="hover:underline">
                    {signup.workspaceName}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">none</span>
                )}
              </td>
              <td className="whitespace-nowrap text-muted-foreground">
                {formatAgo(signup.createdAt)}
              </td>
              <td className="hidden md:table-cell">
                <Badge variant="status" dotColor={signup.emailVerified ? "open" : "snoozed"}>
                  {signup.emailVerified ? "VERIFIED" : "PENDING"}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableShell>
  );
}

export function AuditEntries({
  entries,
  showWorkspace,
}: {
  entries: PlatformAuditEntry[];
  showWorkspace: boolean;
}): React.JSX.Element {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No platform action yet.</p>;
  }
  return (
    <ol className="space-y-3" data-testid="platform-audit-log">
      {entries.map((entry) => (
        <li key={entry._id} className="border-b border-border/70 pb-3 text-sm last:border-b-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium">
              {ACTION_LABELS[entry.action]}
              {showWorkspace ? (
                <>
                  {" · "}
                  <Link href={workspaceHref(entry.workspaceId)} className="hover:underline">
                    {entry.workspaceName ?? "deleted workspace"}
                  </Link>
                </>
              ) : null}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              {new Date(entry.createdAt).toISOString().replace("T", " ").slice(0, 16)} UTC ·{" "}
              {entry.actorEmail}
            </span>
          </div>
          <p className="mt-1 text-muted-foreground">{entry.reason}</p>
          {entry.details ? (
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {formatDetails(entry.details)}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function AuditLogTab(): React.JSX.Element {
  const entries = usePlatformAuditLog(true);
  if (entries === undefined) {
    return <SkeletonRows rows={4} />;
  }
  return (
    <section className="terminal-card rounded-2xl border border-border p-4">
      <AuditEntries entries={entries} showWorkspace />
    </section>
  );
}
