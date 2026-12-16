"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Copy, Search, UserRound } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  Skeleton,
  SkeletonRows,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  toast,
} from "@answel/ui";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { getPersonInitials } from "@/lib/personIdentity";
import { formatVisitorEmailLabel, formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import { SegmentsWorkspace } from "@/app/segments/SegmentsWorkspace";
import { useSegmentsListConvex } from "@/app/segments/hooks/useSegmentsPageConvex";
import { useVisitorsPageConvex } from "./hooks/useVisitorsConvex";
import { resolveVisitorOnline, useLiveClock } from "./contactPresence";

function CountPill({ count }: { count: number | undefined }): React.JSX.Element | null {
  if (count === undefined) return null;
  return (
    <span
      aria-hidden="true"
      className="rounded bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-muted-foreground"
    >
      {count}
    </span>
  );
}

const PAGE_SIZE = 20;

type PresenceFilter = "all" | "online" | "offline";
type ContactsTab = "people" | "segments";

const PRESENCE_FILTERS: Array<{ value: PresenceFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
];

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const shortDateWithYear = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const fullDateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" });

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** "Just now", "5m ago", "2h ago", "Yesterday", "Dec 12", or "Jun 3, 2025". */
function formatContactTimestamp(timestamp: number, now: number): string {
  const elapsed = now - timestamp;
  if (elapsed < MINUTE_MS) return "Just now";
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m ago`;
  const today = startOfDay(now);
  if (timestamp >= today) return `${Math.floor(elapsed / HOUR_MS)}h ago`;
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (timestamp >= yesterday.getTime()) return "Yesterday";
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return (sameYear ? shortDate : shortDateWithYear).format(timestamp);
}

function formatContactFullTimestamp(timestamp: number): string {
  return fullDateTime.format(timestamp);
}

function RelativeTime({
  timestamp,
  now,
}: {
  timestamp: number;
  now: number | null;
}): React.JSX.Element {
  const full = formatContactFullTimestamp(timestamp);
  return (
    <time dateTime={new Date(timestamp).toISOString()} title={full} suppressHydrationWarning>
      {now === null ? full : formatContactTimestamp(timestamp, now)}
    </time>
  );
}

function ContactMonogram({
  name,
  email,
  online,
}: {
  name?: string;
  email?: string;
  online: boolean;
}): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[10px] font-semibold uppercase text-primary ring-1 ring-primary/30"
    >
      {getPersonInitials({ name, email })}
      {online ? (
        <span className="glow-dot-open absolute -bottom-px -right-px ring-2 ring-background" />
      ) : null}
    </span>
  );
}

function CopyEmailButton({ email }: { email: string }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label="Copy email"
      title="Copy email"
      className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-surface-2 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover:opacity-100 group-focus-within:opacity-100"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void navigator.clipboard.writeText(email).then(() => {
          toast.success("Email copied");
        });
      }}
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

function PeopleTab(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [presenceFilter, setPresenceFilter] = useState<PresenceFilter>("all");
  const [offset, setOffset] = useState(0);
  const now = useLiveClock();

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    setOffset(0);
  }, [debouncedSearch, presenceFilter, activeWorkspace?._id]);

  const { directoryResult } = useVisitorsPageConvex(
    activeWorkspace?._id,
    debouncedSearch,
    presenceFilter,
    offset,
    PAGE_SIZE
  );

  const pageMeta = useMemo(() => {
    if (!directoryResult || directoryResult.status !== "ok") {
      return { from: 0, to: 0, total: 0 };
    }
    const from = directoryResult.totalCount === 0 ? 0 : offset + 1;
    const to = Math.min(offset + directoryResult.visitors.length, directoryResult.totalCount);
    return { from, to, total: directoryResult.totalCount };
  }, [directoryResult, offset]);

  const isLoading = directoryResult === undefined;
  const isPermissionDenied = directoryResult?.status === "forbidden";
  const isUnauthenticated = directoryResult?.status === "unauthenticated";
  const visitors = directoryResult?.status === "ok" ? directoryResult.visitors : [];
  const canGoPrev = offset > 0;
  const canGoNext = directoryResult?.status === "ok" ? directoryResult.hasMore : false;

  const toolbar = (
    <>
      <div className="relative w-full max-w-xl flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Search by name, email, external user ID, contact ID, or readable ID"
          aria-label="Search contacts"
          className="pl-9"
          data-testid="visitors-search-input"
        />
      </div>
      <div
        className="inline-flex items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/0.28)]"
        role="group"
        aria-label="Filter by presence"
        data-testid="visitors-presence-filter"
      >
        {PRESENCE_FILTERS.map((option) => {
          const active = presenceFilter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setPresenceFilter(option.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                active
                  ? "border-primary/50 bg-background text-foreground shadow-[0_0_16px_-6px_rgb(92_225_230/0.75),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-primary/40"
                  : "border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"
              )}
            >
              {active ? <span aria-hidden="true" className="glow-dot-ai" /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </>
  );

  const footer = (
    <>
      {isLoading ? (
        <Skeleton className="h-3 w-24" data-testid="visitors-results-meta" />
      ) : (
        <span className="font-mono tabular-nums" data-testid="visitors-results-meta">
          {`${pageMeta.from}-${pageMeta.to} of ${pageMeta.total}`}
        </span>
      )}
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!canGoPrev || isLoading}
          onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
          data-testid="visitors-prev-page"
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!canGoNext || isLoading}
          onClick={() =>
            setOffset((current) =>
              directoryResult?.status === "ok" && directoryResult.nextOffset !== null
                ? directoryResult.nextOffset
                : current
            )
          }
          data-testid="visitors-next-page"
        >
          Next
        </Button>
      </div>
    </>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground" data-testid="visitors-search-help">
        Search supports name, email, external user ID, internal contact ID, and readable contact ID.
      </p>

      {isUnauthenticated ? (
        <Alert variant="warning" data-testid="visitors-error-state">
          <AlertTitle>Sign in required</AlertTitle>
          <AlertDescription>Authenticate to access contact data.</AlertDescription>
        </Alert>
      ) : isPermissionDenied ? (
        <Alert variant="destructive" data-testid="visitors-error-state">
          <AlertTitle>Permission denied</AlertTitle>
          <AlertDescription>
            Your account does not have permission to read contacts.
          </AlertDescription>
        </Alert>
      ) : (
        <DataTableShell toolbar={toolbar} footer={footer}>
          {isLoading ? (
            <div data-testid="visitors-loading-state">
              <SkeletonRows rows={6} className="rounded-none border-transparent shadow-none" />
            </div>
          ) : visitors.length === 0 ? (
            <div className="p-4" data-testid="visitors-empty-state">
              <EmptyState
                icon={<UserRound />}
                title="No contacts found"
                description="Adjust your search or wait for new contact activity."
              />
            </div>
          ) : (
            <table data-testid="visitors-list">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>External ID</th>
                  <th>Presence</th>
                  <th className="text-right">Last active</th>
                </tr>
              </thead>
              <tbody>
                {visitors.map((visitor) => {
                  const isOnline = resolveVisitorOnline(visitor, now);
                  return (
                    <tr
                      key={visitor._id}
                      data-testid={`visitors-row-${visitor._id}`}
                      className="group terminal-card-interactive"
                    >
                      <td className="max-w-[22rem]">
                        <div className="flex items-center gap-2.5">
                          <ContactMonogram
                            name={visitor.name}
                            email={visitor.email}
                            online={isOnline}
                          />
                          <Link href={`/contacts/${visitor._id}`} className="min-w-0 flex-1">
                            <span
                              className="block truncate font-medium hover:underline"
                              data-testid={`visitors-name-${visitor._id}`}
                            >
                              {formatVisitorIdentityLabel({
                                visitorId: visitor._id,
                                readableId: visitor.readableId,
                                name: visitor.name,
                                email: visitor.email,
                              })}
                            </span>
                            <span
                              className="block truncate text-xs text-muted-foreground"
                              data-testid={`visitors-email-${visitor._id}`}
                            >
                              {formatVisitorEmailLabel({
                                visitorId: visitor._id,
                                readableId: visitor.readableId,
                                email: visitor.email,
                              })}
                            </span>
                          </Link>
                          {visitor.email?.trim() ? (
                            <CopyEmailButton email={visitor.email.trim()} />
                          ) : null}
                        </div>
                      </td>
                      <td className="font-mono text-xs text-muted-foreground">
                        {visitor.externalUserId || "Unknown"}
                      </td>
                      <td>
                        <Badge
                          variant="status"
                          dotColor={isOnline ? "open" : "neutral"}
                          data-testid={`visitors-presence-${visitor._id}`}
                        >
                          {isOnline ? "Online" : "Offline"}
                        </Badge>
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {visitor.lastActiveAt ? (
                          <RelativeTime timestamp={visitor.lastActiveAt} now={now} />
                        ) : (
                          "Unknown"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </DataTableShell>
      )}
    </div>
  );
}

function ContactsContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { directoryResult } = useVisitorsPageConvex(activeWorkspace?._id);
  const { segments } = useSegmentsListConvex(activeWorkspace?._id);
  const peopleCount = directoryResult?.status === "ok" ? directoryResult.totalCount : undefined;
  const segmentCount = segments?.length;

  if (!user || !activeWorkspace) {
    return null;
  }

  const tab: ContactsTab = searchParams.get("tab") === "segments" ? "segments" : "people";

  const handleTabChange = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <AppPageShell className="h-full overflow-y-auto" data-testid="visitors-responsive-shell">
      <PageHeader
        ambient
        icon={<UserRound />}
        eyebrow="CONTACTS"
        title={<span data-testid="visitors-page-heading">Contacts</span>}
        description="Browse and inspect contacts in your active workspace, and group them into reusable segments."
      />

      <Tabs value={tab} onValueChange={handleTabChange} className="space-y-5">
        <TabsList variant="underline">
          <TabsTrigger value="people">
            People
            <CountPill count={peopleCount} />
          </TabsTrigger>
          <TabsTrigger value="segments">
            Segments
            <CountPill count={segmentCount} />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="people">
          <PeopleTab />
        </TabsContent>
        <TabsContent value="segments">
          <SegmentsWorkspace />
        </TabsContent>
      </Tabs>
    </AppPageShell>
  );
}

export default function VisitorsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <Suspense fallback={null}>
        <ContactsContent />
      </Suspense>
    </AppLayout>
  );
}
