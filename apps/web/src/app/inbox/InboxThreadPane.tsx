"use client";

import { useRef } from "react";
import { Button, Card, Textarea } from "@answel/ui";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  formatSupportAttachmentSize,
  type StagedSupportAttachment,
} from "@answel/web-shared";
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  BookOpen,
  FileText,
  Keyboard,
  Link,
  Mail,
  MessageSquare,
  MessageSquareText,
  Paperclip,
  RotateCcw,
  Send,
  ShieldAlert,
  StickyNote,
  Ticket,
  Trash2,
  X,
  // Zap,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useModifierKeyLabel } from "@/lib/keyboardShortcuts";
import { InboxMessageText } from "./InboxMessageText";
import { InboxAssigneePicker } from "./InboxAssignee";
import { MentionPicker, mentionFieldProps } from "@/components/mentions/MentionPicker";
import { MentionText } from "@/components/mentions/MentionText";
import type { MentionPickerState } from "@/components/mentions/useMentionAutocomplete";
import {
  type InboxCompactPanel,
  type InboxComposerMode,
  type InboxConversation,
  type InboxKnowledgeItem,
  type InboxMessage,
  type InboxNote,
  type InboxSnippet,
  type InboxWorkspaceMember,
} from "./inboxRenderTypes";

interface InboxThreadPaneProps {
  isCompactViewport: boolean;
  selectedConversationId: Id<"conversations"> | null;
  selectedConversation: InboxConversation | null;
  messages: InboxMessage[] | undefined;
  notes?: InboxNote[] | undefined;
  currentUserId?: Id<"users"> | null;
  composerMode?: InboxComposerMode;
  onComposerModeChange?: (mode: InboxComposerMode) => void;
  onDeleteNote?: (noteId: Id<"conversationNotes">) => void;
  workflowError: string | null;
  highlightedMessageId: Id<"messages"> | null;
  inputValue: string;
  pendingAttachments?: StagedSupportAttachment<Id<"supportAttachments">>[];
  isSending: boolean;
  isUploadingAttachments?: boolean;
  isResolving: boolean;
  isConvertingTicket: boolean;
  showKnowledgePicker: boolean;
  knowledgeSearch: string;
  allSnippets: InboxSnippet[] | undefined;
  knowledgeResults: InboxKnowledgeItem[] | undefined;
  recentContent: InboxKnowledgeItem[] | undefined;
  activeCompactPanel: InboxCompactPanel;
  aiReviewPanelOpen: boolean;
  suggestionsPanelOpen: boolean;
  isSidecarEnabled: boolean;
  suggestionsCount: number;
  isSuggestionsCountLoading: boolean;
  canSaveDraftAsSnippet: boolean;
  canUpdateSnippetFromDraft: boolean;
  lastInsertedSnippetName: string | null;
  replyInputRef: React.RefObject<HTMLTextAreaElement | null>;
  members?: InboxWorkspaceMember[] | undefined;
  isAssigneePickerOpen?: boolean;
  isAssigning?: boolean;
  onAssigneePickerOpenChange?: (open: boolean) => void;
  onAssign?: (agentId: Id<"users"> | null) => void;
  onShowShortcuts?: () => void;
  onBackToList: () => void;
  onResolveConversation: () => void;
  onConvertToTicket: () => void;
  onOpenVisitorProfile: () => void;
  onToggleAiReview: () => void;
  onToggleSuggestions: () => void;
  onInputChange: (value: string) => void;
  onInputKeyDown: (event: React.KeyboardEvent) => void;
  /** "@" mentions of teammates in a note (#187) */
  mentionPicker?: MentionPickerState;
  onSendMessage: () => void;
  onUploadAttachments?: (files: File[]) => void;
  onRemovePendingAttachment?: (attachmentId: Id<"supportAttachments">) => void;
  onToggleKnowledgePicker: () => void;
  onKnowledgeSearchChange: (value: string) => void;
  onCloseKnowledgePicker: () => void;
  onInsertKnowledgeContent: (item: InboxKnowledgeItem, action?: "content" | "link") => void;
  onSaveDraftAsSnippet: () => void;
  onUpdateSnippetFromDraft: () => void;
  getConversationIdentityLabel: (conversation: InboxConversation) => string;
  getHandoffReasonLabel: (reason: string | null | undefined) => string;
}

function getContentTypeIcon(type: "article" | "internalArticle" | "snippet"): React.JSX.Element {
  switch (type) {
    case "article":
      return <FileText className="h-4 w-4 text-blue-600" />;
    case "internalArticle":
      return <BookOpen className="h-4 w-4 text-purple-600" />;
    case "snippet":
      return <MessageSquareText className="h-4 w-4 text-green-700" />;
  }
}

function getContentTypeLabel(type: "article" | "internalArticle" | "snippet"): string {
  switch (type) {
    case "article":
      return "Article";
    case "internalArticle":
      return "Internal";
    case "snippet":
      return "Snippet";
  }
}

function getKnowledgePreview(item: Pick<InboxKnowledgeItem, "snippet" | "content">): string {
  const value = item.snippet?.trim() || item.content.trim();
  if (value.length <= 120) {
    return value;
  }
  return `${value.slice(0, 117)}...`;
}

function getContentTypeBadgeClass(type: "article" | "internalArticle" | "snippet"): string {
  switch (type) {
    case "article":
      return "bg-primary/10 text-primary";
    case "internalArticle":
      return "bg-amber-100 text-amber-700";
    case "snippet":
      return "bg-green-100 text-green-700";
  }
}

export function InboxThreadPane({
  isCompactViewport,
  selectedConversationId,
  selectedConversation,
  messages,
  notes,
  currentUserId = null,
  composerMode = "reply",
  onComposerModeChange = () => {},
  onDeleteNote = () => {},
  workflowError,
  highlightedMessageId,
  inputValue,
  pendingAttachments = [],
  isSending,
  isUploadingAttachments = false,
  isResolving,
  isConvertingTicket,
  showKnowledgePicker,
  knowledgeSearch,
  allSnippets,
  knowledgeResults,
  recentContent,
  activeCompactPanel,
  aiReviewPanelOpen,
  suggestionsPanelOpen,
  isSidecarEnabled,
  suggestionsCount,
  isSuggestionsCountLoading,
  // canSaveDraftAsSnippet,
  // canUpdateSnippetFromDraft,
  // lastInsertedSnippetName,
  replyInputRef,
  members,
  isAssigneePickerOpen = false,
  isAssigning = false,
  onAssigneePickerOpenChange = () => {},
  onAssign = () => {},
  onShowShortcuts = () => {},
  onBackToList,
  onResolveConversation,
  onConvertToTicket,
  onOpenVisitorProfile,
  onToggleAiReview,
  onToggleSuggestions,
  onInputChange,
  onInputKeyDown,
  mentionPicker,
  onSendMessage,
  onUploadAttachments = () => {},
  onRemovePendingAttachment = () => {},
  onToggleKnowledgePicker,
  onKnowledgeSearchChange,
  onCloseKnowledgePicker,
  onInsertKnowledgeContent,
  // onSaveDraftAsSnippet,
  // onUpdateSnippetFromDraft,
  getConversationIdentityLabel,
  getHandoffReasonLabel,
}: InboxThreadPaneProps): React.JSX.Element {
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const modifierKeyLabel = useModifierKeyLabel();
  const isResolved = selectedConversation?.status === "closed";
  const normalizedKnowledgeSearch = knowledgeSearch.trim();
  const isSearchingKnowledge = normalizedKnowledgeSearch.length > 0;
  const hasRecentContent = Boolean(recentContent && recentContent.length > 0);
  const hasSnippetLibrary = Boolean(allSnippets && allSnippets.length > 0);
  const hasKnowledgeResults = Boolean(knowledgeResults && knowledgeResults.length > 0);
  const isNoteMode = composerMode === "note";
  // A note is text only: attachments stay for replies
  const canSendReply = isNoteMode
    ? inputValue.trim().length > 0
    : inputValue.trim().length > 0 || pendingAttachments.length > 0;
  // Messages and internal notes in one thread, oldest first
  const threadItems: Array<
    { kind: "message"; message: InboxMessage } | { kind: "note"; note: InboxNote }
  > =
    messages === undefined
      ? []
      : [
          ...messages.map((message) => ({ kind: "message" as const, message })),
          ...(notes ?? []).map((note) => ({ kind: "note" as const, note })),
        ].sort(
          (a, b) =>
            (a.kind === "message" ? a.message.createdAt : a.note.createdAt) -
            (b.kind === "message" ? b.message.createdAt : b.note.createdAt)
        );

  const handleAttachmentInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      onUploadAttachments(files);
    }
    event.target.value = "";
  };

  const renderKnowledgeActions = (item: InboxKnowledgeItem) => {
    if (item.type === "snippet") {
      return (
        <Button size="sm" variant="outline" onClick={() => onInsertKnowledgeContent(item)}>
          Insert
        </Button>
      );
    }

    if (item.type === "article" && item.slug) {
      return (
        <div className="flex flex-col gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onInsertKnowledgeContent(item, "link")}
          >
            <Link className="mr-1 h-3.5 w-3.5" />
            Insert Link
          </Button>
          <Button size="sm" variant="outline" onClick={() => onInsertKnowledgeContent(item)}>
            Insert Content
          </Button>
        </div>
      );
    }

    return (
      <Button size="sm" variant="outline" onClick={() => onInsertKnowledgeContent(item)}>
        Insert Content
      </Button>
    );
  };

  const renderKnowledgeItem = (item: InboxKnowledgeItem) => (
    <div
      key={`${item.type}-${item.id}`}
      className="flex items-start gap-3 rounded-lg border border-gray-200 px-3 py-3"
    >
      <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-50">
        {getContentTypeIcon(item.type)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-medium text-gray-900">{item.title}</p>
          <span
            className={`inline-flex flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${getContentTypeBadgeClass(
              item.type
            )}`}
          >
            {getContentTypeLabel(item.type)}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{getKnowledgePreview(item)}</p>
        {item.tags && item.tags.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {item.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2">{renderKnowledgeActions(item)}</div>
    </div>
  );

  return (
    <Card
      className="flex-1 min-w-0 flex flex-col overflow-hidden rounded-none border-0"
      data-testid="inbox-primary-thread-pane"
    >
      {selectedConversationId ? (
        <>
          <div className="px-5 py-3 border-b space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {isCompactViewport && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onBackToList}
                    data-testid="inbox-back-to-list"
                    title="Back to conversations"
                  >
                    <ArrowLeft className="h-4 w-4 mr-1" />
                    Back
                  </Button>
                )}
                <h2 className="text-base font-medium truncate">
                  {selectedConversation
                    ? getConversationIdentityLabel(selectedConversation)
                    : "Loading conversation..."}
                </h2>
                {selectedConversation?.status && (
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.04em] before:content-['●_'] ${
                      selectedConversation.status === "open"
                        ? "border-status-open/40 text-status-open"
                        : selectedConversation.status === "closed"
                          ? "text-muted-foreground"
                          : "border-status-snoozed/40 text-status-snoozed"
                    }`}
                    data-testid="inbox-thread-status"
                  >
                    {selectedConversation.status}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <InboxAssigneePicker
                  assignee={selectedConversation?.assignee ?? null}
                  members={members}
                  currentUserId={currentUserId}
                  isOpen={isAssigneePickerOpen}
                  isAssigning={isAssigning}
                  onOpenChange={onAssigneePickerOpenChange}
                  onAssign={onAssign}
                />
                <Button
                  variant="inverse"
                  size="sm"
                  onClick={onResolveConversation}
                  disabled={isResolving || isResolved}
                  data-testid="inbox-resolve-button"
                  title="Resolve conversation (E)"
                >
                  {/* The status turns closed optimistically: resolving means closed and pending */}
                  {isResolving && isResolved ? "Resolving..." : "Resolve"}
                </Button>
                {isResolved && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onResolveConversation}
                    disabled={isResolving}
                    data-testid="inbox-reopen-button"
                    title="Reopen conversation (E)"
                  >
                    <RotateCcw className="h-4 w-4 mr-1" />
                    Reopen
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onConvertToTicket}
                  disabled={isConvertingTicket}
                  data-testid="inbox-convert-ticket-button"
                  title="Convert to Ticket"
                >
                  <Ticket className="h-4 w-4 mr-1" />
                  {isConvertingTicket ? "Creating..." : "Create Ticket"}
                </Button>
                {selectedConversation?.visitorId ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onOpenVisitorProfile}
                    data-testid="inbox-open-visitor-profile"
                    title="View contact profile"
                  >
                    <ArrowUpRight className="h-4 w-4 mr-1" />
                    View contact
                  </Button>
                ) : null}
                {!isCompactViewport && (
                  <Button
                    variant={aiReviewPanelOpen ? "inverse" : "outline"}
                    size="sm"
                    onClick={onToggleAiReview}
                    data-testid="inbox-open-ai-review"
                  >
                    <Bot className="h-4 w-4 mr-1" />
                    AI review
                  </Button>
                )}
                {!isCompactViewport && isSidecarEnabled && (
                  <Button
                    variant={suggestionsPanelOpen ? "inverse" : "outline"}
                    size="sm"
                    onClick={onToggleSuggestions}
                    data-testid="inbox-open-suggestions"
                  >
                    <MessageSquareText className="h-4 w-4 mr-1" />
                    Suggestions
                    <span
                      className={`ml-2 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-xs ${
                        suggestionsPanelOpen
                          ? "bg-background/20 text-background"
                          : "bg-primary/10 text-primary"
                      }`}
                    >
                      {isSuggestionsCountLoading ? "…" : suggestionsCount}
                    </span>
                  </Button>
                )}
              </div>
            </div>
            {selectedConversation?.aiWorkflow?.state === "handoff" && (
              <div
                className="inline-flex items-center gap-2 rounded-full border border-dashed border-border-strong px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
                data-testid="inbox-handoff-context-banner"
              >
                <Bot className="h-3 w-3" />
                <span className="font-medium">AI handoff</span>
                <span className="truncate">
                  {getHandoffReasonLabel(selectedConversation.aiWorkflow.handoffReason)}
                </span>
              </div>
            )}
            {isCompactViewport && (
              <div className="flex items-center gap-2" data-testid="inbox-compact-aux-actions">
                <Button
                  variant={activeCompactPanel === "ai-review" ? "inverse" : "outline"}
                  size="sm"
                  onClick={onToggleAiReview}
                  data-testid="inbox-open-ai-review"
                >
                  <Bot className="h-4 w-4 mr-1" />
                  AI review
                </Button>
                {isSidecarEnabled && (
                  <Button
                    variant={activeCompactPanel === "suggestions" ? "inverse" : "outline"}
                    size="sm"
                    onClick={onToggleSuggestions}
                    data-testid="inbox-open-suggestions"
                  >
                    <MessageSquareText className="h-4 w-4 mr-1" />
                    Suggestions
                    <span
                      className={`ml-2 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-xs ${
                        activeCompactPanel === "suggestions"
                          ? "bg-background/20 text-background"
                          : "bg-primary/10 text-primary"
                      }`}
                    >
                      {isSuggestionsCountLoading ? "…" : suggestionsCount}
                    </span>
                  </Button>
                )}
              </div>
            )}
          </div>

          {workflowError && (
            <div
              className="px-4 py-2 bg-red-50 border-b border-red-200 text-sm text-red-700"
              data-testid="inbox-workflow-error"
            >
              {workflowError}
            </div>
          )}

          {selectedConversation?.visitor?.identityVerified === false && (
            <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-sm text-amber-800">
              <ShieldAlert className="h-4 w-4 flex-shrink-0" />
              <span>
                <strong>Unverified user:</strong> This visitor&apos;s identity has not been
                verified. Messages may be from an impersonator.
              </span>
            </div>
          )}

          <div
            className="flex-1 overflow-y-auto px-5 py-6 space-y-4"
            data-testid="inbox-message-list"
          >
            {messages === undefined ? (
              <div className="text-sm text-muted-foreground" data-testid="inbox-messages-loading">
                Loading conversation...
              </div>
            ) : threadItems.length === 0 ? (
              <div className="text-sm text-muted-foreground" data-testid="inbox-messages-empty">
                No messages yet
              </div>
            ) : (
              threadItems.map((item) => {
                if (item.kind === "note") {
                  const { note } = item;
                  return (
                    <div
                      key={note._id}
                      data-testid={`note-item-${note._id}`}
                      className="ml-auto max-w-[72%] rounded-[14px] border border-dashed border-border-strong px-3.5 py-2.5 text-muted-foreground"
                    >
                      <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                        <StickyNote className="h-3 w-3 flex-shrink-0" />
                        <span className="min-w-0 truncate">
                          <span className="font-medium">Internal note</span> • {note.authorName} •{" "}
                          {new Date(note.createdAt).toLocaleTimeString()}
                        </span>
                        <span className="flex-1" />
                        {note.authorId === currentUserId ? (
                          <button
                            type="button"
                            onClick={() => onDeleteNote(note._id)}
                            className="rounded p-0.5 hover:bg-surface-2 hover:text-foreground"
                            aria-label="Delete note"
                            title="Delete note"
                            data-testid={`note-delete-${note._id}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : null}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm">
                        <MentionText
                          content={note.content}
                          mentions={note.mentions}
                          currentUserId={currentUserId}
                        />
                      </p>
                    </div>
                  );
                }
                const { message } = item;
                return (
                  <div
                    key={message._id}
                    id={`message-${message._id}`}
                    data-testid={`message-item-${message._id}`}
                    data-highlighted={highlightedMessageId === message._id ? "true" : "false"}
                    className={`flex ${
                      message.senderType === "agent" || message.senderType === "bot"
                        ? "justify-end"
                        : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[72%] rounded-[14px] border px-3.5 py-2.5 ${
                        message.senderType === "agent" || message.senderType === "bot"
                          ? "bg-background"
                          : "bg-surface-2"
                      } ${highlightedMessageId === message._id ? "ring-2 ring-primary/60 ring-offset-1 ring-offset-background" : ""}`}
                    >
                      {message.channel === "email" && message.emailMetadata?.subject && (
                        <div className="flex items-center gap-1 text-xs opacity-70 mb-1">
                          <Mail className="h-3 w-3" />
                          <span className="font-medium">{message.emailMetadata.subject}</span>
                        </div>
                      )}
                      {message.channel === "email" &&
                        message.senderType === "visitor" &&
                        message.emailMetadata?.from && (
                          <div className="text-xs opacity-70 mb-2">
                            From: {message.emailMetadata.from}
                          </div>
                        )}
                      <InboxMessageText message={message} />
                      {message.emailMetadata?.attachments &&
                        message.emailMetadata.attachments.length > 0 && (
                          <div className="flex items-center gap-1 text-xs opacity-70 mt-2">
                            <Paperclip className="h-3 w-3" />
                            <span>{message.emailMetadata.attachments.length} attachment(s)</span>
                          </div>
                        )}
                      {message.attachments && message.attachments.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {message.attachments.map((attachment) => (
                            <div
                              key={attachment._id}
                              className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${"border-border bg-surface text-foreground"}`}
                            >
                              {attachment.url ? (
                                <a
                                  href={attachment.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex min-w-0 flex-1 items-center justify-between gap-3"
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <Paperclip className="h-3.5 w-3.5 flex-shrink-0" />
                                    <span className="truncate">{attachment.fileName}</span>
                                  </span>
                                  <span className="flex-shrink-0 text-xs opacity-70">
                                    {formatSupportAttachmentSize(attachment.size)}
                                  </span>
                                </a>
                              ) : (
                                <>
                                  <span className="flex min-w-0 items-center gap-2">
                                    <Paperclip className="h-3.5 w-3.5 flex-shrink-0" />
                                    <span className="truncate">{attachment.fileName}</span>
                                  </span>
                                  <span className="ml-3 flex-shrink-0 text-xs opacity-70">
                                    {formatSupportAttachmentSize(attachment.size)}
                                  </span>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                        <span
                          className={message.senderType === "bot" ? "text-status-ai" : undefined}
                        >
                          {message.channel === "email" && <Mail className="h-3 w-3 inline mr-1" />}
                          {message.senderType === "bot"
                            ? "Bot"
                            : message.senderType === "agent"
                              ? "You"
                              : "Contact"}{" "}
                          • {new Date(message.createdAt).toLocaleTimeString()}
                        </span>
                        {message.channel === "email" &&
                          message.senderType === "agent" &&
                          message.deliveryStatus && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                message.deliveryStatus === "sent" ||
                                message.deliveryStatus === "delivered"
                                  ? "bg-green-100 text-green-700"
                                  : message.deliveryStatus === "pending"
                                    ? "bg-yellow-100 text-yellow-700"
                                    : "bg-red-100 text-red-700"
                              }`}
                            >
                              {message.deliveryStatus}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="relative px-5 pb-5">
            <div
              className={`rounded-2xl border border-border-strong bg-surface p-3 ${
                isNoteMode ? "border-dashed" : ""
              }`}
              data-testid="inbox-composer"
            >
              {showKnowledgePicker && (
                <div className="absolute bottom-full left-5 right-5 mb-2 overflow-hidden rounded-xl border bg-popover shadow-lg">
                  <div className="flex items-center gap-3 border-b px-3 py-3">
                    <BookOpen className="h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      value={knowledgeSearch}
                      onChange={(event) => onKnowledgeSearchChange(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          onCloseKnowledgePicker();
                          replyInputRef.current?.focus();
                        }
                      }}
                      placeholder={`Search articles and snippets... (${modifierKeyLabel}+K)`}
                      className="flex-1 text-sm outline-none"
                      data-testid="inbox-knowledge-search"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={onCloseKnowledgePicker}
                      className="rounded p-1 hover:bg-muted"
                      aria-label="Close knowledge picker"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="max-h-96 space-y-4 overflow-y-auto p-3">
                    {!isSearchingKnowledge && hasRecentContent ? (
                      <div className="space-y-2">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Recently Used
                        </p>
                        <div className="space-y-2">
                          {recentContent?.map((item) => renderKnowledgeItem(item))}
                        </div>
                      </div>
                    ) : null}

                    {!isSearchingKnowledge && hasSnippetLibrary ? (
                      <div className="space-y-2">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Snippets
                        </p>
                        <div className="space-y-2">
                          {allSnippets?.map((snippet) =>
                            renderKnowledgeItem({
                              id: snippet._id,
                              type: "snippet",
                              title: snippet.name,
                              content: snippet.content,
                              snippet: snippet.shortcut
                                ? `/${snippet.shortcut} • ${snippet.content}`
                                : snippet.content,
                            })
                          )}
                        </div>
                      </div>
                    ) : null}

                    {isSearchingKnowledge ? (
                      hasKnowledgeResults ? (
                        <div className="space-y-2">
                          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Search Results
                          </p>
                          <div className="space-y-2">
                            {knowledgeResults?.map((item) => renderKnowledgeItem(item))}
                          </div>
                        </div>
                      ) : (
                        <p className="py-6 text-center text-sm text-muted-foreground">
                          No matching knowledge found.
                        </p>
                      )
                    ) : null}

                    {!isSearchingKnowledge && !hasRecentContent && !hasSnippetLibrary ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        Start typing to search knowledge, or save this draft as a snippet.
                      </p>
                    ) : null}
                  </div>
                </div>
              )}

              <div
                className="mb-2 flex items-center gap-1"
                role="tablist"
                aria-label="Composer mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isNoteMode}
                  onClick={() => onComposerModeChange("reply")}
                  data-testid="inbox-composer-mode-reply"
                  className={`border-b px-2 py-1.5 text-[13px] ${
                    !isNoteMode
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Reply
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isNoteMode}
                  onClick={() => onComposerModeChange("note")}
                  data-testid="inbox-composer-mode-note"
                  className={`inline-flex items-center gap-1 border-b px-2 py-1.5 text-[13px] ${
                    isNoteMode
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <StickyNote className="h-3 w-3" />
                  Note
                </button>
                {isNoteMode ? (
                  <span className="ml-2 truncate font-mono text-[11px] text-muted-foreground">
                    Only your team can see notes
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  accept={SUPPORT_ATTACHMENT_ACCEPT}
                  className="hidden"
                  onChange={handleAttachmentInputChange}
                />
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => attachmentInputRef.current?.click()}
                    title={isNoteMode ? "Attachments are for replies only" : "Attach files"}
                    disabled={isSending || isUploadingAttachments || isNoteMode}
                    data-testid="inbox-attach-button"
                  >
                    <Paperclip className="h-4 w-4" />
                  </Button>
                  <Button
                    variant={showKnowledgePicker ? "secondary" : "ghost"}
                    size="icon"
                    onClick={onToggleKnowledgePicker}
                    title={`Search knowledge (${modifierKeyLabel}+K or /)`}
                  >
                    <BookOpen className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onShowShortcuts}
                    title="Keyboard shortcuts (?)"
                    aria-label="Keyboard shortcuts"
                    data-testid="inbox-show-shortcuts"
                  >
                    <Keyboard className="h-4 w-4" />
                  </Button>
                  {/* <Button
                    variant="outline"
                    size="sm"
                    onClick={onSaveDraftAsSnippet}
                    disabled={!canSaveDraftAsSnippet}
                  >
                    <Zap className="mr-2 h-4 w-4" />
                    Save snippet
                  </Button> */}
                  {/* {canUpdateSnippetFromDraft ? (
                    <Button variant="outline" size="sm" onClick={onUpdateSnippetFromDraft}>
                      Update {lastInsertedSnippetName ? `"${lastInsertedSnippetName}"` : "snippet"}
                    </Button>
                  ) : null} */}
                </div>
                <div className="relative min-w-0 flex-1 space-y-2">
                  {isNoteMode && mentionPicker ? <MentionPicker picker={mentionPicker} /> : null}
                  {!isNoteMode && pendingAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2" data-testid="inbox-pending-attachments">
                      {pendingAttachments.map((attachment) => (
                        <div
                          key={attachment.attachmentId}
                          className="inline-flex items-center gap-2 rounded-full border bg-muted px-3 py-1 text-xs"
                        >
                          <Paperclip className="h-3 w-3" />
                          <span className="max-w-[220px] truncate">{attachment.fileName}</span>
                          <span className="text-muted-foreground">
                            {formatSupportAttachmentSize(attachment.size)}
                          </span>
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() => onRemovePendingAttachment(attachment.attachmentId)}
                            aria-label={`Remove ${attachment.fileName}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <Textarea
                    ref={replyInputRef}
                    value={inputValue}
                    onChange={(event) => {
                      onInputChange(event.target.value);
                      mentionPicker?.onCaretChange(event.target.selectionStart);
                    }}
                    onSelect={(event) =>
                      mentionPicker?.onCaretChange(event.currentTarget.selectionStart)
                    }
                    onKeyDown={onInputKeyDown}
                    {...(isNoteMode ? mentionFieldProps(mentionPicker) : {})}
                    placeholder={
                      isNoteMode
                        ? "Write an internal note for your team..."
                        : `Type a message... (/ or ${modifierKeyLabel}+K for knowledge)`
                    }
                    data-testid="inbox-reply-input"
                    disabled={isSending || isUploadingAttachments}
                    rows={2}
                    className="min-h-[40px] max-h-48 flex-1 resize-y border-0 bg-transparent px-1"
                  />
                </div>
                <Button
                  onClick={onSendMessage}
                  size="icon"
                  data-testid="inbox-send-button"
                  aria-label={isNoteMode ? "Add note" : "Send reply"}
                  title={isNoteMode ? "Add note" : "Send reply"}
                  disabled={isSending || isUploadingAttachments || !canSendReply}
                >
                  {isNoteMode ? <StickyNote className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center text-muted-foreground">
          <div className="text-center">
            <MessageSquare className="h-16 w-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg">Select a conversation to start chatting</p>
          </div>
        </div>
      )}
    </Card>
  );
}
