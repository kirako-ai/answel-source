"use client";

import type { ReactNode } from "react";
import { Card } from "@answel/ui";
import { Bot, Circle, Mail, MessageSquare, Search, ShieldAlert } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { ResponsiveSecondaryRegion } from "@/components/ResponsiveLayout";
import { useInboxConversationListPaneConvex } from "./hooks/useInboxConversationListPaneConvex";
import {
  type InboxAiWorkflowFilter,
  type InboxAssigneeView,
  type InboxConversation,
} from "./inboxRenderTypes";
import { inboxPreviewText } from "./InboxMessageText";
import { AssigneeAvatar } from "./InboxAssignee";
import { HighlightedText } from "./InboxSearchBar";
import type { SelectAllState } from "./inboxBulkSelection";

const ASSIGNEE_VIEWS: Array<{ value: InboxAssigneeView; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
];

const EMPTY_VIEW_TEXT: Record<InboxAssigneeView, string> = {
  all: "No conversations yet",
  mine: "No conversations assigned to you",
  unassigned: "No unassigned conversations",
};

function PresenceIndicator({ visitorId }: { visitorId: Id<"visitors"> }): React.JSX.Element {
  const { isOnline } = useInboxConversationListPaneConvex(visitorId);
  return (
    <Circle
      className={`h-2 w-2 ${isOnline ? "fill-green-500 text-green-700" : "fill-gray-300 text-gray-300"}`}
    />
  );
}

interface InboxConversationListPaneProps {
  assigneeView?: InboxAssigneeView;
  onAssigneeViewChange?: (value: InboxAssigneeView) => void;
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
}

export function InboxConversationListPane({
  assigneeView = "all",
  onAssigneeViewChange = () => {},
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
}: InboxConversationListPaneProps): React.JSX.Element {
  const hasRows = Boolean(conversations && conversations.length > 0);
  return (
    <ResponsiveSecondaryRegion className="min-h-0" data-testid="inbox-conversation-pane">
      <Card className="h-full overflow-hidden flex flex-col rounded-none border-0 lg:border-r">
        <div className="p-4 border-b space-y-2">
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
            <h2 className="text-lg font-medium tracking-[-0.01em]">
              {isSearching ? "Search results" : "Conversations"}
            </h2>
          </div>
          {searchBar}
          {!isSearching && (
            <>
              <div
                className="flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Conversations by assignee"
              >
                {ASSIGNEE_VIEWS.map((view) => (
                  <button
                    key={view.value}
                    type="button"
                    role="tab"
                    aria-selected={assigneeView === view.value}
                    onClick={() => onAssigneeViewChange(view.value)}
                    data-testid={`inbox-view-${view.value}`}
                    className={`rounded-full border px-2.5 py-[3px] font-mono text-[11px] uppercase tracking-[0.04em] ${
                      assigneeView === view.value
                        ? "border-foreground text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="inbox-ai-filter" className="text-xs text-muted-foreground">
                  AI workflow
                </label>
                <select
                  id="inbox-ai-filter"
                  value={aiWorkflowFilter}
                  onChange={(event) =>
                    onAiWorkflowFilterChange(event.target.value as InboxAiWorkflowFilter)
                  }
                  className="text-xs border border-input rounded-lg px-2 py-1 bg-background"
                  data-testid="inbox-ai-filter"
                >
                  <option value="all">All conversations</option>
                  <option value="ai_handled">AI handled</option>
                  <option value="handoff">AI handoff</option>
                </select>
              </div>
            </>
          )}
        </div>
        {bulkBar}
        <div className="flex-1 overflow-y-auto" data-testid="inbox-conversation-list">
          {isConversationsLoading ? (
            <div
              className="p-4 text-center text-muted-foreground"
              data-testid="inbox-conversations-loading"
            >
              <p>{isSearching ? "Searching..." : "Loading conversations..."}</p>
            </div>
          ) : isSearching && (!conversations || conversations.length === 0) ? (
            <div
              className="p-4 text-center text-muted-foreground"
              data-testid="inbox-search-empty-state"
            >
              <Search className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>No conversations match this search</p>
            </div>
          ) : !conversations || conversations.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground" data-testid="inbox-empty-state">
              <MessageSquare className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>{EMPTY_VIEW_TEXT[assigneeView]}</p>
              {assigneeView === "all" && (
                <p className="text-sm">
                  Conversations will appear here when visitors start chatting via your widget
                </p>
              )}
            </div>
          ) : (
            conversations.map((conversation) => (
              <div
                key={conversation._id}
                className={`flex items-stretch border-b transition-colors ${
                  selectedConversationId === conversation._id
                    ? "bg-surface-2 shadow-[inset_2px_0_0_rgb(var(--foreground))]"
                    : selection?.has(conversation._id)
                      ? "bg-primary/5"
                      : ""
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
                  className="min-w-0 flex-1 px-4 py-3.5 text-left hover:bg-surface-2/60"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {conversation.channel === "email" ? (
                        <Mail className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                      )}
                      {conversation.visitorId && (
                        <PresenceIndicator visitorId={conversation.visitorId} />
                      )}
                      <span
                        className="font-medium"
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
                      {conversation.visitor && conversation.visitor.identityVerified === false && (
                        <span
                          className="inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700"
                          title="Identity not verified"
                        >
                          <ShieldAlert className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {conversation.assignee && (
                        <span data-testid={`conversation-assignee-${conversation._id}`}>
                          <AssigneeAvatar assignee={conversation.assignee} />
                        </span>
                      )}
                      {readSyncConversationId === conversation._id && (
                        <span className="text-xs text-muted-foreground">Syncing...</span>
                      )}
                      {typeof conversation.unreadByAgent === "number" &&
                        conversation.unreadByAgent > 0 && (
                          <span
                            className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-[11px] leading-none text-primary-foreground"
                            data-testid={`conversation-unread-badge-${conversation._id}`}
                          >
                            {conversation.unreadByAgent}
                          </span>
                        )}
                      <span
                        className={`font-mono text-[10px] uppercase tracking-[0.04em] before:content-['●_'] ${
                          conversation.status === "open"
                            ? "text-status-open"
                            : conversation.status === "closed"
                              ? "text-muted-foreground"
                              : "text-status-snoozed"
                        }`}
                      >
                        {conversation.status}
                      </span>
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
                      <HighlightedText text={conversation.match.snippet} terms={searchTerms} />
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
                        className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.04em] ${
                          conversation.aiWorkflow.state === "handoff"
                            ? "text-status-snoozed"
                            : "text-status-ai"
                        }`}
                      >
                        <Bot className="h-3 w-3" />
                        {conversation.aiWorkflow.state === "handoff" ? "AI handoff" : "AI handled"}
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
                  <p className="font-mono text-[11px] text-muted-foreground mt-1">
                    {new Date(
                      conversation.lastMessageAt || conversation.createdAt
                    ).toLocaleString()}
                  </p>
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
