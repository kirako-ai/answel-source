"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SkeletonRows,
} from "@answel/ui";
import { Bot, Clock, Mail, MessageSquare, Search, ShieldAlert } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { ResponsiveSecondaryRegion } from "@/components/ResponsiveLayout";
import { useInboxConversationListPaneConvex } from "./hooks/useInboxConversationListPaneConvex";
import {
  type InboxAiWorkflowFilter,
  type InboxAssigneeView,
  type InboxConversation,
} from "./inboxRenderTypes";
import { inboxPreviewText, stripMarkdown } from "./InboxMessageText";
import { formatInboxFullTimestamp, formatInboxTimestamp } from "./inboxTime";
import { AssigneeAvatar } from "./InboxAssignee";
import { HighlightedText } from "./InboxSearchBar";
import { formatSnoozeUntil } from "./InboxSnoozeMenu";
import type { SelectAllState } from "./inboxBulkSelection";

const EMPTY_VIEW_TEXT: Record<InboxAssigneeView, string> = {
  all: "No conversations yet",
  mine: "No conversations assigned to you",
  unassigned: "No unassigned conversations",
};

function PresenceIndicator({ visitorId }: { visitorId: Id<"visitors"> }): React.JSX.Element {
  const { isOnline } = useInboxConversationListPaneConvex(visitorId);
  return (
    <span
      aria-hidden="true"
      data-online={isOnline ? "true" : "false"}
      className={
        isOnline
          ? "glow-dot-open"
          : "inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-muted-foreground/40"
      }
    />
  );
}

// Relative timestamp of a row. It reads the clock after mount, so the server render and the
// first client render agree, and it refreshes every minute.
function RowTimestamp({ timestamp }: { timestamp: number }): React.JSX.Element {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);
  return (
    <time
      dateTime={new Date(timestamp).toISOString()}
      title={formatInboxFullTimestamp(timestamp)}
      suppressHydrationWarning
      className="whitespace-nowrap font-mono text-[11px] text-muted-foreground"
    >
      {now === null ? "" : formatInboxTimestamp(timestamp, now)}
    </time>
  );
}

function ConversationAvatar({
  label,
  channel,
  visitorId,
}: {
  label: string;
  channel: string | undefined;
  visitorId: Id<"visitors"> | undefined;
}): React.JSX.Element {
  const initial = label.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-border-strong/70 bg-surface-2 font-mono text-[12px] font-medium text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]">
      {initial}
      <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-border bg-surface">
        {visitorId ? (
          <PresenceIndicator visitorId={visitorId} />
        ) : channel === "email" ? (
          <Mail className="h-2 w-2 text-muted-foreground" />
        ) : (
          <MessageSquare className="h-2 w-2 text-muted-foreground" />
        )}
      </span>
    </span>
  );
}

interface InboxConversationListPaneProps {
  assigneeView?: InboxAssigneeView;
  aiWorkflowFilter: InboxAiWorkflowFilter;
  onAiWorkflowFilterChange: (value: InboxAiWorkflowFilter) => void;
  isConversationsLoading: boolean;
  conversations: InboxConversation[] | undefined;
  selectedConversationId: Id<"conversations"> | null;
  readSyncConversationId: Id<"conversations"> | null;
  onSelectConversation: (conversationId: Id<"conversations">) => void;
  getConversationIdentityLabel: (conversation: InboxConversation) => string;
  // Search (#185): the search bar, and the results shown in place of the list
  searchBar?: ReactNode;
  isSearching?: boolean;
  searchTerms?: readonly string[];
  isSearchTruncated?: boolean;
  // Bulk selection (#186)
  bulkBar?: ReactNode;
  selection?: ReadonlySet<Id<"conversations">>;
  selectAllState?: SelectAllState;
  onToggleSelection?: (conversationId: Id<"conversations">, withRange: boolean) => void;
  onToggleSelectAll?: () => void;
  /** The member can open the setup page (`settings.workspace`): the empty inbox links to it. */
  canInstallWidget?: boolean;
}

export function InboxConversationListPane({
  assigneeView = "all",
  aiWorkflowFilter,
  onAiWorkflowFilterChange,
  isConversationsLoading,
  conversations,
  selectedConversationId,
  readSyncConversationId,
  onSelectConversation,
  getConversationIdentityLabel,
  searchBar,
  isSearching = false,
  searchTerms = [],
  isSearchTruncated = false,
  bulkBar,
  selection,
  selectAllState = "none",
  onToggleSelection,
  onToggleSelectAll,
  canInstallWidget = false,
}: InboxConversationListPaneProps): React.JSX.Element {
  const hasRows = Boolean(conversations && conversations.length > 0);
  return (
    <ResponsiveSecondaryRegion className="min-h-0" data-testid="inbox-conversation-pane">
      <Card className="h-full overflow-hidden flex flex-col rounded-none border-0 lg:border-r">
        <div className="space-y-2.5 border-b border-border/70 bg-surface/40 p-4">
          <div className="flex items-center gap-2">
            {onToggleSelectAll && hasRows && (
              <input
                type="checkbox"
                aria-label="Select all visible conversations"
                checked={selectAllState === "all"}
                ref={(element) => {
                  if (element) {
                    element.indeterminate = selectAllState === "some";
                  }
                }}
                onChange={onToggleSelectAll}
                className="h-4 w-4"
                data-testid="inbox-select-all"
              />
            )}
            <h2 className="label-mono text-muted-foreground">
              {isSearching ? "Search results" : "Conversations"}
            </h2>
          </div>
          {searchBar}
          {!isSearching && (
            <>
              <div className="flex items-center gap-2">
                <label htmlFor="inbox-ai-filter" className="label-mono text-muted-foreground">
                  AI workflow
                </label>
                <Select
                  value={aiWorkflowFilter}
                  onValueChange={(value) =>
                    onAiWorkflowFilterChange(value as InboxAiWorkflowFilter)
                  }
                >
                  <SelectTrigger
                    id="inbox-ai-filter"
                    className="h-8 w-auto min-w-[160px] rounded-full border-border/70 bg-canvas/60 px-3 py-1 text-xs"
                    data-testid="inbox-ai-filter"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All conversations</SelectItem>
                    <SelectItem value="ai_handled">AI handled</SelectItem>
                    <SelectItem value="handoff">AI handoff</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>
        {bulkBar}
        <div className="flex-1 overflow-y-auto" data-testid="inbox-conversation-list">
          {isConversationsLoading ? (
            <div
              className="p-3"
              role="status"
              aria-label={isSearching ? "Searching conversations" : "Loading conversations"}
              data-testid="inbox-conversations-loading"
            >
              <SkeletonRows rows={6} />
            </div>
          ) : isSearching && (!conversations || conversations.length === 0) ? (
            <div
              className="p-4 text-center text-muted-foreground"
              data-testid="inbox-search-empty-state"
            >
              <Search className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>No conversations match this search</p>
            </div>
          ) : (!conversations || conversations.length === 0) &&
            assigneeView === "all" &&
            aiWorkflowFilter === "all" ? (
            <div className="p-4">
              <EmptyState
                data-testid="inbox-empty-state"
                className="px-4 py-10"
                icon={<MessageSquare />}
                title={EMPTY_VIEW_TEXT.all}
                description={
                  canInstallWidget
                    ? "Install the widget, then send yourself a message from your site."
                    : null
                }
                action={
                  canInstallWidget ? (
                    <Button asChild size="sm">
                      <Link href="/onboarding">Install the widget</Link>
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : !conversations || conversations.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground" data-testid="inbox-empty-state">
              <MessageSquare className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>
                {assigneeView === "all"
                  ? "No conversations match this filter"
                  : EMPTY_VIEW_TEXT[assigneeView]}
              </p>
            </div>
          ) : (
            conversations.map((conversation) => (
              <div
                key={conversation._id}
                className={`relative flex items-stretch border-b border-border/60 transition-colors ${
                  selectedConversationId === conversation._id
                    ? "bg-surface-2/80 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary before:shadow-[0_0_8px_rgb(92_225_230/0.7)]"
                    : selection?.has(conversation._id)
                      ? "bg-primary/5"
                      : "hover:bg-surface-2/40"
                }`}
              >
                {onToggleSelection && (
                  <label className="flex items-start pl-3 pt-4">
                    <input
                      type="checkbox"
                      aria-label={`Select ${getConversationIdentityLabel(conversation)}`}
                      checked={selection?.has(conversation._id) ?? false}
                      onChange={(event) =>
                        onToggleSelection(
                          conversation._id,
                          (event.nativeEvent as MouseEvent).shiftKey === true
                        )
                      }
                      className="h-4 w-4"
                      data-testid={`conversation-select-${conversation._id}`}
                    />
                  </label>
                )}
                <button
                  onClick={() => onSelectConversation(conversation._id)}
                  data-testid={`conversation-item-${conversation._id}`}
                  data-conversation-id={conversation._id}
                  className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 text-left"
                >
                  <ConversationAvatar
                    label={getConversationIdentityLabel(conversation)}
                    channel={conversation.channel}
                    visitorId={conversation.visitorId}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="truncate text-sm font-medium"
                          data-testid={`conversation-label-${conversation._id}`}
                        >
                          {isSearching && conversation.matchedContact ? (
                            <HighlightedText
                              text={getConversationIdentityLabel(conversation)}
                              terms={searchTerms}
                            />
                          ) : (
                            getConversationIdentityLabel(conversation)
                          )}
                        </span>
                        {conversation.visitor &&
                          conversation.visitor.identityVerified === false && (
                            <Badge
                              variant="snoozed"
                              className="shrink-0 gap-0.5 px-1.5"
                              title="Identity not verified"
                            >
                              <ShieldAlert className="h-3 w-3" />
                            </Badge>
                          )}
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        {conversation.status === "snoozed" && conversation.snoozedUntil ? (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-status-snoozed/40 bg-status-snoozed/10 px-1.5 py-0.5 font-mono text-[11px] leading-none text-status-snoozed"
                            title={new Date(conversation.snoozedUntil).toLocaleString()}
                            data-testid={`conversation-snoozed-until-${conversation._id}`}
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatSnoozeUntil(new Date(conversation.snoozedUntil), new Date())}
                          </span>
                        ) : null}
                        {conversation.assignee && (
                          <span data-testid={`conversation-assignee-${conversation._id}`}>
                            <AssigneeAvatar assignee={conversation.assignee} />
                          </span>
                        )}
                        {readSyncConversationId === conversation._id && (
                          <span className="whitespace-nowrap text-xs text-muted-foreground">Syncing...</span>
                        )}
                        {typeof conversation.unreadByAgent === "number" &&
                          conversation.unreadByAgent > 0 && (
                            <span
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] leading-none text-primary"
                              data-testid={`conversation-unread-badge-${conversation._id}`}
                            >
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_6px_rgb(92_225_230/0.8)]"
                              />
                              {conversation.unreadByAgent}
                            </span>
                          )}
                      </div>
                    </div>
                    {conversation.channel === "email" && conversation.subject && (
                      <p className="text-sm font-medium text-foreground mt-1 truncate">
                        {conversation.subject}
                      </p>
                    )}
                    {isSearching && conversation.match ? (
                      <p
                        className="text-sm text-muted-foreground mt-1 line-clamp-2"
                        data-testid={`conversation-search-snippet-${conversation._id}`}
                      >
                        {conversation.match.kind === "note" && (
                          <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.04em] text-status-snoozed">
                            Note:
                          </span>
                        )}
                        <HighlightedText
                          text={stripMarkdown(conversation.match.snippet)}
                          terms={searchTerms}
                        />
                      </p>
                    ) : (
                      conversation.lastMessage && (
                        <p className="text-sm text-muted-foreground mt-1 truncate">
                          {inboxPreviewText(conversation.lastMessage)}
                        </p>
                      )
                    )}
                    {conversation.aiWorkflow?.state && conversation.aiWorkflow.state !== "none" && (
                      <div
                        className="mt-1 flex items-center gap-2 text-xs"
                        data-testid={`conversation-ai-state-${conversation._id}`}
                      >
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.04em] ${
                            conversation.aiWorkflow.state === "handoff"
                              ? "text-status-snoozed"
                              : "text-status-ai"
                          }`}
                        >
                          <Bot className="h-3 w-3" />
                          {conversation.aiWorkflow.state === "handoff"
                            ? "AI handoff"
                            : "AI handled"}
                        </span>
                        {conversation.aiWorkflow.state === "handoff" &&
                          conversation.aiWorkflow.handoffReason && (
                            <span
                              className="truncate text-muted-foreground"
                              data-testid={`conversation-ai-handoff-reason-${conversation._id}`}
                            >
                              {conversation.aiWorkflow.handoffReason}
                            </span>
                          )}
                      </div>
                    )}
                    {conversation.tags && conversation.tags.length > 0 && (
                      <div
                        className="mt-1.5 flex flex-wrap items-center gap-1"
                        data-testid={`conversation-tags-${conversation._id}`}
                      >
                        {conversation.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag._id}
                            className="inline-flex max-w-[120px] items-center gap-1 truncate rounded-full border border-border-strong/70 bg-surface-2/70 px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground"
                          >
                            {tag.color ? (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: tag.color }}
                              />
                            ) : null}
                            <span className="truncate">{tag.name}</span>
                          </span>
                        ))}
                        {conversation.tags.length > 3 && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            +{conversation.tags.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <RowTimestamp timestamp={conversation.lastMessageAt || conversation.createdAt} />
                      <Badge
                        variant="status"
                        dotColor={
                          conversation.status === "open"
                            ? "open"
                            : conversation.status === "closed"
                              ? "neutral"
                              : "snoozed"
                        }
                        className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[10px]"
                      >
                        {conversation.status}
                      </Badge>
                    </div>
                  </div>
                </button>
              </div>
            ))
          )}
          {isSearching && isSearchTruncated && hasRows && (
            <p
              className="p-3 text-center text-xs text-muted-foreground"
              data-testid="inbox-search-truncated"
            >
              Showing the best matches. Refine the search to narrow them down.
            </p>
          )}
        </div>
      </Card>
    </ResponsiveSecondaryRegion>
  );
}
