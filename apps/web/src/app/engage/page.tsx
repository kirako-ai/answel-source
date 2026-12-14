"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Megaphone, Plus, Search } from "lucide-react";
import {
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  SkeletonRows,
  cn,
  type BadgeDotColor,
} from "@answel/ui";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { useAuth } from "@/contexts/AuthContext";
import { useEngageItemsConvex } from "./hooks/useEngageItemsConvex";
import { EngageCreateModal } from "./EngageCreateModal";

type EngageKind =
  | "in-app"
  | "email"
  | "push"
  | "tour"
  | "tooltip"
  | "checklist"
  | "survey"
  | "carousel"
  | "series";

type EngageFilter = "all" | EngageKind;

type EngageItem = {
  id: string;
  kind: EngageKind;
  name: string;
  status: string;
  href: string;
  updatedAt: number;
};

const KIND_LABELS: Record<EngageKind, string> = {
  "in-app": "In-app",
  email: "Email",
  push: "Push",
  tour: "Tour",
  tooltip: "Tooltip",
  checklist: "Checklist",
  survey: "Survey",
  carousel: "Carousel",
  series: "Series",
};

const FILTERS: Array<{ value: EngageFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "in-app", label: "In-app" },
  { value: "email", label: "Email" },
  { value: "push", label: "Push" },
  { value: "tour", label: "Tours" },
  { value: "tooltip", label: "Tooltips" },
  { value: "checklist", label: "Checklists" },
  { value: "survey", label: "Surveys" },
  { value: "carousel", label: "Carousels" },
  { value: "series", label: "Series" },
];

function statusDot(status: string): BadgeDotColor {
  switch (status) {
    case "active":
    case "published":
    case "sent":
      return "open";
    case "paused":
    case "scheduled":
    case "sending":
      return "snoozed";
    default:
      return "neutral";
  }
}

function formatDate(timestamp: number): string {
  if (!timestamp) {
    return "-";
  }
  return new Date(timestamp).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function NewButton({ onClick }: { onClick: () => void }): React.JSX.Element {
  return (
    <Button variant="default" data-testid="engage-new-menu" onClick={onClick}>
      <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
      New
    </Button>
  );
}

function EngageContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<EngageFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const lists = useEngageItemsConvex(activeWorkspace?._id);

  const isLoading = Object.values(lists).some((list) => list === undefined);

  const items = useMemo<EngageItem[]>(() => {
    const build = (
      kind: EngageKind,
      list: Array<{ _id: string; name: string; status?: string; createdAt?: number }> | undefined,
      href: (id: string) => string,
      fallbackStatus = "draft"
    ): EngageItem[] =>
      (list ?? []).map((item) => ({
        id: `${kind}:${item._id}`,
        kind,
        name: item.name,
        // Tooltips saved before statuses existed are active.
        status: item.status ?? fallbackStatus,
        href: href(item._id),
        updatedAt: item.createdAt ?? 0,
      }));

    return [
      ...build("in-app", lists.outbound, (id) => `/outbound/${id}`),
      ...build("email", lists.emailCampaigns, (id) => `/campaigns/email/${id}`),
      ...build("push", lists.pushCampaigns, (id) => `/campaigns/push/${id}`),
      ...build("carousel", lists.carousels, (id) => `/campaigns/carousels/${id}`),
      ...build("series", lists.series, (id) => `/campaigns/series/${id}`),
      ...build("tour", lists.tours, (id) => `/tours/${id}`),
      ...build("tooltip", lists.tooltips, () => "/tooltips", "active"),
      ...build("checklist", lists.checklists, (id) => `/checklists/${id}`),
      ...build("survey", lists.surveys, (id) => `/surveys/${id}`),
    ].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [lists]);

  const counts = useMemo(() => {
    const result: Record<EngageFilter, number> = {
      all: items.length,
      "in-app": 0,
      email: 0,
      push: 0,
      tour: 0,
      tooltip: 0,
      checklist: 0,
      survey: 0,
      carousel: 0,
      series: 0,
    };
    for (const item of items) {
      result[item.kind] += 1;
    }
    return result;
  }, [items]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        (filter === "all" || item.kind === filter) &&
        (query === "" || item.name.toLowerCase().includes(query))
    );
  }, [items, filter, search]);

  if (!user || !activeWorkspace) {
    return null;
  }

  const toolbar = (
    <>
      <div className="relative w-full max-w-xs">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name"
          aria-label="Search engagement items"
          className="pl-9"
          data-testid="engage-search-input"
        />
      </div>
      <div
        className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/0.28)]"
        role="group"
        aria-label="Filter by type"
      >
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                active
                  ? "border-primary/50 bg-background text-foreground shadow-[0_0_16px_-6px_rgb(92_225_230/0.75),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-primary/40"
                  : "border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"
              )}
            >
              {active ? <span aria-hidden="true" className="glow-dot-ai" /> : null}
              {option.label}
              <span
                className={cn(
                  "font-mono text-[10px] tabular-nums",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                {counts[option.value]}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    <AppPageShell className="h-full overflow-y-auto" data-testid="engage-page">
      <PageHeader
        ambient
        icon={<Megaphone />}
        eyebrow="ENGAGE"
        title="Engage"
        description="Reach users with in-app messages, email & push campaigns, product tours, tooltips, checklists, and surveys."
        actions={<NewButton onClick={() => setCreateOpen(true)} />}
      />

      {isLoading ? (
        <div data-testid="engage-loading">
          <SkeletonRows rows={8} />
        </div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<Megaphone />}
          title={items.length === 0 ? "Nothing to engage with yet" : "No items match"}
          description={
            items.length === 0
              ? "Create your first campaign, tour or survey to start reaching your users."
              : "Adjust your search or the type filter."
          }
          action={
            items.length === 0 ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Create your first one
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTableShell toolbar={toolbar} data-testid="engage-table">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Status</th>
                <th className="text-right">Updated</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr key={item.id} className="terminal-card-interactive">
                  <td className="max-w-[28rem] truncate">
                    <Link href={item.href} className="font-medium hover:underline">
                      {item.name}
                    </Link>
                  </td>
                  <td>
                    <Badge variant="outline" className="label-mono">
                      {KIND_LABELS[item.kind]}
                    </Badge>
                  </td>
                  <td>
                    <Badge variant="status" dotColor={statusDot(item.status)}>
                      {item.status}
                    </Badge>
                  </td>
                  <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {formatDate(item.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
      <EngageCreateModal open={createOpen} onOpenChange={setCreateOpen} />
    </AppPageShell>
  );
}

export default function EngagePage(): React.JSX.Element {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="engage">
        <EngageContent />
      </PermissionGate>
    </AppLayout>
  );
}
