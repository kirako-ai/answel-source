"use client";

import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Card,
  PageHeader,
  buttonVariants,
  cn,
  toast,
  type BadgeDotColor,
} from "@answel/ui";
import { ArrowLeft, Copy } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { formatMediumDate } from "@/lib/formatDate";
import { getPersonInitials } from "@/lib/personIdentity";
import { formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import {
  useVisitorDetailConvex,
  useVisitorDuplicatesConvex,
  type ContactEmailSuppression,
} from "../hooks/useVisitorsConvex";
import { DuplicateContactsNotice } from "../DuplicateContactsNotice";
import {
  formatVisitorLocation,
  resolveVisitorOnline,
  useLiveClock,
} from "../contactPresence";
import { VisitorDataActions } from "./VisitorDataActions";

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

function RelativeTime({
  timestamp,
  now,
}: {
  timestamp: number;
  now: number | null;
}): React.JSX.Element {
  const full = fullDateTime.format(timestamp);
  return (
    <time dateTime={new Date(timestamp).toISOString()} title={full} suppressHydrationWarning>
      {now === null ? full : formatContactTimestamp(timestamp, now)}
    </time>
  );
}

function unknown(value?: string): string {
  const normalized = value?.trim();
  if (!normalized) {
    return "Unknown";
  }
  return normalized;
}

const EMAIL_SUPPRESSION_META: Record<
  ContactEmailSuppression["reason"],
  { label: string; dotColor: BadgeDotColor }
> = {
  bounced: { label: "Bounced", dotColor: "error" },
  complained: { label: "Complained", dotColor: "error" },
  unsubscribed: { label: "Unsubscribed", dotColor: "snoozed" },
};

function statusDot(status?: string): "open" | "snoozed" | "neutral" {
  if (status === "open") {
    return "open";
  }
  if (status === "snoozed" || status === "pending") {
    return "snoozed";
  }
  return "neutral";
}

function MetaList({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode; testId?: string; mono?: boolean }>;
}): React.JSX.Element {
  return (
    <dl className="grid gap-3">
      {items.map((item) => (
        <div key={item.label} className="grid gap-0.5">
          <dt className="label-mono text-muted-foreground">{item.label}</dt>
          <dd
            className={cn("break-all text-sm", item.mono && "font-mono text-xs")}
            data-testid={item.testId}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function VisitorDetailContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const params = useParams();
  const visitorId = params.id as Id<"visitors">;
  const { detail } = useVisitorDetailConvex(activeWorkspace?._id, visitorId);
  const { duplicates, mergeVisitors } = useVisitorDuplicatesConvex(activeWorkspace?._id, visitorId);
  const now = useLiveClock();

  if (!user || !activeWorkspace) {
    return null;
  }

  if (detail === undefined) {
    return (
      <AppPageShell>
        <p className="text-sm text-muted-foreground" data-testid="visitor-detail-loading-state">
          Loading contact...
        </p>
      </AppPageShell>
    );
  }

  if (detail.status !== "ok" || !detail.visitor) {
    let title = "Contact not found";
    let message = "This contact could not be loaded.";
    if (detail.status === "unauthenticated") {
      title = "Sign in required";
      message = "Authenticate to view contact details.";
    } else if (detail.status === "forbidden") {
      title = "Permission denied";
      message = "Your account cannot access this contact.";
    }

    return (
      <AppPageShell data-testid="visitor-detail-error-state">
        <Link
          href="/contacts"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Back to contacts
        </Link>
        <Alert variant="destructive">
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      </AppPageShell>
    );
  }

  const visitor = detail.visitor;
  const emailSuppression = detail.emailSuppression;
  const isOnline = resolveVisitorOnline(visitor, now);
  const locationLabel = formatVisitorLocation(visitor.location);
  // "data.export" and "data.delete" belong to owners and admins; the server checks them again
  const canManageData = activeWorkspace.role === "owner" || activeWorkspace.role === "admin";
  const customAttributes = Object.entries(visitor.customAttributes ?? {});
  const contactLabel = formatVisitorIdentityLabel({
    visitorId: visitor._id,
    readableId: visitor.readableId,
    name: visitor.name,
    email: visitor.email,
  });
  const copyContactId = () => {
    void navigator.clipboard.writeText(visitor._id).then(() => {
      toast.success("Contact ID copied");
    });
  };
  const handleMergeDuplicate = async (sourceVisitorId: Id<"visitors">) => {
    await mergeVisitors({
      workspaceId: activeWorkspace._id,
      sourceVisitorId,
      targetVisitorId: visitor._id,
    });
  };

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <Link
        href="/contacts"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2 w-fit")}
      >
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
        Back
      </Link>

      <PageHeader
        eyebrow="CONTACT"
        title={
          <span className="inline-flex items-center gap-3">
            <span
              aria-hidden="true"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold uppercase text-primary ring-1 ring-primary/30"
            >
              {getPersonInitials({ name: visitor.name, email: visitor.email })}
              {isOnline ? (
                <span className="glow-dot-open absolute -bottom-px -right-px ring-2 ring-background" />
              ) : null}
            </span>
            <span data-testid="visitor-detail-heading">{contactLabel}</span>
          </span>
        }
        description="Contact profile and linked activity"
        badge={
          <Badge
            variant="status"
            dotColor={isOnline ? "open" : "neutral"}
            data-testid="visitor-detail-presence"
          >
            {isOnline ? "Online" : "Offline"}
          </Badge>
        }
        actions={
          <button
            type="button"
            onClick={copyContactId}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Copy contact ID"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            Copy ID
          </button>
        }
      />

      <DuplicateContactsNotice
        duplicates={duplicates ?? []}
        targetLabel={contactLabel}
        canMerge={canManageData}
        onMerge={handleMergeDuplicate}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="terminal-card space-y-4 p-5" data-testid="visitor-profile-panel">
          <h2 className="text-base font-medium">Profile</h2>
          <MetaList
            items={[
              {
                label: "Email",
                value: unknown(visitor.email),
                testId: "visitor-profile-email",
              },
              ...(emailSuppression
                ? [
                    {
                      label: "Email status",
                      testId: "visitor-profile-email-status",
                      value: (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="status"
                            dotColor={EMAIL_SUPPRESSION_META[emailSuppression.reason].dotColor}
                            data-testid="visitor-email-suppression-badge"
                          >
                            {EMAIL_SUPPRESSION_META[emailSuppression.reason].label}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            Excluded from campaign and series emails since{" "}
                            <time
                              dateTime={new Date(emailSuppression.createdAt).toISOString()}
                              title={fullDateTime.format(emailSuppression.createdAt)}
                            >
                              {formatMediumDate(emailSuppression.createdAt)}
                            </time>
                          </span>
                        </div>
                      ),
                    },
                  ]
                : []),
              {
                label: "External user ID",
                value: unknown(visitor.externalUserId),
                testId: "visitor-profile-external-id",
                mono: true,
              },
              { label: "Session", value: unknown(visitor.sessionId), mono: true },
              {
                label: "Last active",
                value: visitor.lastActiveAt ? (
                  <RelativeTime timestamp={visitor.lastActiveAt} now={now} />
                ) : (
                  "Unknown"
                ),
              },
            ]}
          />
        </Card>

        <Card className="terminal-card space-y-4 p-5" data-testid="visitor-context-panel">
          <h2 className="text-base font-medium">Context</h2>
          <MetaList
            items={[
              ...(locationLabel
                ? [
                    {
                      label: "Location",
                      value: locationLabel,
                      testId: "visitor-context-location",
                    },
                  ]
                : []),
              {
                label: "Device",
                value: `${unknown(visitor.device?.deviceType)} / ${unknown(visitor.device?.os)} / ${unknown(visitor.device?.browser)}`,
              },
              { label: "Referrer", value: unknown(visitor.referrer) },
              { label: "Current URL", value: unknown(visitor.currentUrl) },
            ]}
          />
        </Card>
      </div>

      <Card className="terminal-card p-5" data-testid="visitor-custom-attributes-panel">
        <h2 className="mb-3 text-base font-medium">Custom attributes</h2>
        {customAttributes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No custom attributes</p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {customAttributes.map(([key, value]) => (
              <div key={key} className="rounded-lg border border-border p-2.5">
                <p className="label-mono text-muted-foreground">{key}</p>
                <p
                  className="break-all text-sm font-medium"
                  data-testid={`visitor-custom-attribute-${key}`}
                >
                  {typeof value === "string" ? value : JSON.stringify(value)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="terminal-card p-5" data-testid="visitor-linked-conversations-panel">
          <h2 className="mb-3 text-base font-medium">Linked conversations</h2>
          {!detail.resourceAccess.conversations ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="visitor-linked-conversations-denied"
            >
              You do not have permission to view conversations.
            </p>
          ) : detail.linkedConversations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No linked conversations</p>
          ) : (
            <div className="space-y-2">
              {detail.linkedConversations.map((conversation) => (
                <Link
                  key={conversation._id}
                  href={`/inbox?conversationId=${conversation._id}`}
                  className="block rounded-lg border border-border p-3 transition-colors hover:bg-surface"
                  data-testid={`visitor-linked-conversation-${conversation._id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">
                      {conversation.subject || "Conversation"}
                    </p>
                    <Badge variant="status" dotColor={statusDot(conversation.status)}>
                      {conversation.status ?? "unknown"}
                    </Badge>
                  </div>
                  <p className="label-mono mt-1 text-muted-foreground">
                    {conversation.channel || "chat"}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {conversation.lastMessagePreview || "No messages yet"}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="terminal-card p-5" data-testid="visitor-linked-tickets-panel">
          <h2 className="mb-3 text-base font-medium">Linked tickets</h2>
          {!detail.resourceAccess.tickets ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="visitor-linked-tickets-denied"
            >
              You do not have permission to view tickets.
            </p>
          ) : detail.linkedTickets.length === 0 ? (
            <p className="text-sm text-muted-foreground">No linked tickets</p>
          ) : (
            <div className="space-y-2">
              {detail.linkedTickets.map((ticket) => (
                <Link
                  key={ticket._id}
                  href={`/tickets/${ticket._id}`}
                  className="block rounded-lg border border-border p-3 transition-colors hover:bg-surface"
                  data-testid={`visitor-linked-ticket-${ticket._id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{ticket.subject}</p>
                    <Badge variant="status" dotColor={statusDot(ticket.status)}>
                      {ticket.status}
                    </Badge>
                  </div>
                  <p className="label-mono mt-1 text-muted-foreground">
                    Priority: {ticket.priority}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <VisitorDataActions
        visitorId={visitor._id}
        canExport={canManageData}
        canDelete={canManageData}
      />

      <p className="text-xs text-muted-foreground">
        Missing metadata fields are shown as Unknown so operators can distinguish absent data from
        loading issues.
      </p>
    </AppPageShell>
  );
}

export default function VisitorDetailPage(): React.JSX.Element {
  return (
    <AppLayout>
      <VisitorDetailContent />
    </AppLayout>
  );
}
