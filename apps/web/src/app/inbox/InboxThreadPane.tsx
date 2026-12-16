"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import NextLink from "next/link";
import {
  Alert,
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
  toast,
  type BadgeDotColor,
} from "@answel/ui";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  formatSupportAttachmentSize,
  type StagedSupportAttachment,
} from "@answel/web-shared";
import {
  ArrowLeft,
  AlertCircle,
  ArrowUpRight,
  Bot,
  BookOpen,
  Clock,
  Compass,
  Copy,
  FileText,
  Globe,
  Keyboard,
  Link,
  Mail,
  MessageSquare,
  MessageSquareText,
  Monitor,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  StickyNote,
  Ticket,
  Trash2,
  X,
  // Zap,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useModifierKeyLabel } from "@/lib/keyboardShortcuts";
import { SharedComposer } from "@/components/SharedComposer";
import { InboxMessageText, inboxPreviewText, stripMarkdown } from "./InboxMessageText";
import { InboxAssigneePicker } from "./InboxAssignee";
import {
  InboxSlashSnippetMenu,
  applySlashSnippet,
  filterSlashSnippets,
  getSlashTrigger,
} from "./InboxSlashSnippetMenu";
import { InboxSnoozeMenu, formatSnoozeUntil } from "./InboxSnoozeMenu";
import {
  INBOX_LAST_THREAD_STEP,
  INBOX_MIN_IDENTITY_WIDTH,
  INBOX_THREAD_STEPS,
  getInboxThreadLayout,
  useContactPanelPreference,
  useElementWidth,
} from "./inboxThreadLayout";
import { DuplicateContactsNotice } from "../contacts/DuplicateContactsNotice";
import type { DuplicateContactSummary } from "../contacts/hooks/useVisitorsConvex";
import { MentionPicker, mentionFieldProps } from "@/components/mentions/MentionPicker";
import { MentionText } from "@/components/mentions/MentionText";
import type { MentionPickerState } from "@/components/mentions/useMentionAutocomplete";
import {
  type InboxCompactPanel,
  type InboxComposerMode,
  type InboxConversation,
  type InboxKnowledgeItem,
  type InboxLinkedTicket,
  type InboxMessage,
  type InboxNote,
  type InboxSnippet,
  type InboxWorkspaceMember,
} from "./inboxRenderTypes";

export interface InboxVisitorHistoryItem {
  id: Id<"conversations">;
  preview: string;
  status: string;
  at: number;
}

interface InboxThreadPaneProps {
  /** Up to 3 open conversations that need attention, shown in the empty state. */
  quickConversations?: InboxConversation[];
  onSelectQuickConversation?: (conversationId: Id<"conversations">) => void;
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
  linkedTicket?: InboxLinkedTicket | null;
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
  /** Read-only AI draft of a reply, written into the composer for review */
  onDraftWithClaude?: () => void;
  isDraftingWithClaude?: boolean;
  /** Snooze until a time (a timestamp), or unsnooze */
  onSnooze?: (until: number, label: string) => void;
  onUnsnooze?: () => void;
  isUpdatingStatus?: boolean;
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
  /** Other loaded conversations with the same contact. */
  visitorHistory?: InboxVisitorHistoryItem[];
  onSelectVisitorHistory?: (conversationId: Id<"conversations">) => void;
  /** Other contacts in the workspace sharing this contact's e-mail (#425). */
  duplicateContacts?: DuplicateContactSummary[];
  canMergeContacts?: boolean;
  onMergeContact?: (sourceVisitorId: Id<"visitors">) => Promise<void>;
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
      return "bg-status-snoozed/10 text-status-snoozed";
    case "snippet":
      return "bg-status-open/10 text-status-open";
  }
}

function statusDotColor(status: string): BadgeDotColor {
  if (status === "open") return "open";
  if (status === "closed") return "neutral";
  return "snoozed";
}

type VisitorContextDetails = {
  email?: string;
  readableId?: string;
  locationLabel: string | null;
  browser: string | null;
  os: string | null;
  isMobile: boolean;
  attributes: Array<{ key: string; value: string }>;
};

function presentParts(parts: Array<string | undefined>): string[] {
  return parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part && part.length > 0));
}

function attributeRank(key: string): number {
  const normalized = key.toLowerCase();
  if (normalized === "plan") return 0;
  if (normalized === "company") return 1;
  return 2;
}

function readAttributeChips(
  attributes: Record<string, unknown> | null | undefined
): Array<{ key: string; value: string }> {
  if (!attributes) return [];
  return Object.entries(attributes)
    .flatMap(([key, value]) => {
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
        return [];
      }
      const text = String(value).trim();
      if (!text) return [];
      return [{ key, value: text }];
    })
    .sort(
      (left, right) =>
        attributeRank(left.key) - attributeRank(right.key) || left.key.localeCompare(right.key)
    )
    .slice(0, 6);
}

function readVisitorContext(conversation: InboxConversation | null): VisitorContextDetails | null {
  const visitor = conversation?.visitor as
    | (NonNullable<InboxConversation["visitor"]> & {
        location?: { city?: string; region?: string; country?: string } | null;
        device?: { browser?: string; os?: string; deviceType?: string } | null;
        customAttributes?: Record<string, unknown> | null;
      })
    | null
    | undefined;
  if (!visitor) return null;

  const locationLabel = presentParts([
    visitor.location?.city,
    visitor.location?.region,
    visitor.location?.country,
  ]).join(", ");
  const browser = visitor.device?.browser?.trim() || null;
  const os = presentParts([visitor.device?.os, visitor.device?.deviceType]).join(" · ") || null;
  const deviceType = visitor.device?.deviceType?.toLowerCase() ?? "";
  const isMobile = /mobile|phone|tablet/.test(deviceType);
  const attributes = readAttributeChips(visitor.customAttributes);
  const email = visitor.email?.trim();
  const readableId = visitor.readableId?.trim();
  if (!email && !readableId && !locationLabel && !browser && !os && attributes.length === 0) {
    return null;
  }
  return {
    email: email || undefined,
    readableId: readableId || undefined,
    locationLabel: locationLabel || null,
    browser,
    os,
    isMobile,
    attributes,
  };
}

function ContextChip({
  children,
  icon: Icon,
}: {
  children: string;
  icon?: React.ComponentType<{ className?: string }>;
}): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2 py-0.5 font-mono text-[11px] text-foreground">
      {Icon ? <Icon className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

function copyToClipboard(value: string, successMessage: string): void {
  if (!navigator.clipboard) {
    toast.error("Copy is not available in this browser");
    return;
  }
  navigator.clipboard.writeText(value).then(
    () => toast.success(successMessage),
    () => toast.error("Could not copy")
  );
}

function CopyableValue({
  value,
  label,
  successMessage,
  testId,
}: {
  value: string;
  label: string;
  successMessage: string;
  testId: string;
}): React.JSX.Element {
  return (
    <div className="group flex items-center gap-1.5">
      <p className="min-w-0 flex-1 break-all font-mono text-xs text-foreground">{value}</p>
      <button
        type="button"
        onClick={() => copyToClipboard(value, successMessage)}
        className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={`Copy ${label}`}
        aria-label={`Copy ${label}`}
        data-testid={testId}
      >
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function VisitorContextPanel({
  details,
  history,
  onSelectHistory,
  duplicateContacts,
  targetLabel,
  canMergeContacts,
  onMergeContact,
  className,
}: {
  details: VisitorContextDetails | null;
  history: InboxVisitorHistoryItem[];
  onSelectHistory?: (conversationId: Id<"conversations">) => void;
  duplicateContacts: DuplicateContactSummary[];
  targetLabel: string;
  canMergeContacts: boolean;
  onMergeContact?: (sourceVisitorId: Id<"visitors">) => Promise<void>;
  className?: string;
}): React.JSX.Element | null {
  if (!details && history.length === 0 && duplicateContacts.length === 0) return null;
  return (
    <aside className={cn("flex flex-col gap-3", className)} data-testid="inbox-visitor-context">
      {details ? (
        <section className="terminal-card space-y-3 rounded-2xl p-3.5">
          <p className="label-mono text-muted-foreground">Contact</p>
          {details.email || details.readableId ? (
            <div className="space-y-1">
              {details.email ? (
                <CopyableValue
                  value={details.email}
                  label="email"
                  successMessage="Email copied"
                  testId="inbox-visitor-copy-email"
                />
              ) : null}
              {details.readableId ? (
                <CopyableValue
                  value={details.readableId}
                  label="visitor ID"
                  successMessage="Visitor ID copied"
                  testId="inbox-visitor-copy-id"
                />
              ) : null}
            </div>
          ) : null}
          {details.locationLabel || details.browser || details.os ? (
            <div className="flex flex-wrap gap-1.5">
              {details.locationLabel ? (
                <ContextChip icon={Globe}>{details.locationLabel}</ContextChip>
              ) : null}
              {details.browser ? <ContextChip icon={Compass}>{details.browser}</ContextChip> : null}
              {details.os ? (
                <ContextChip icon={details.isMobile ? Smartphone : Monitor}>
                  {details.os}
                </ContextChip>
              ) : null}
            </div>
          ) : null}
          {details.attributes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" data-testid="inbox-visitor-attributes">
              {details.attributes.map((item) => (
                <span
                  key={item.key}
                  className="inline-flex max-w-full items-center gap-1 rounded-md border border-border/80 bg-surface-2/60 px-1.5 py-0.5 font-mono text-[11px]"
                  title={`${item.key}: ${item.value}`}
                >
                  <span className="text-muted-foreground">{item.key}</span>
                  <span className="truncate text-foreground">{item.value}</span>
                </span>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      {duplicateContacts.length > 0 ? (
        <DuplicateContactsNotice
          duplicates={duplicateContacts}
          targetLabel={targetLabel}
          canMerge={canMergeContacts && Boolean(onMergeContact)}
          onMerge={onMergeContact ?? (async () => {})}
          compact
        />
      ) : null}
      {history.length > 0 ? (
        <section className="terminal-card space-y-2 rounded-2xl p-3.5">
          <p className="label-mono text-muted-foreground">Earlier conversations</p>
          <ul className="space-y-1">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectHistory?.(item.id)}
                  className="flex w-full flex-col items-start gap-0.5 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                    {item.status}
                  </span>
                  <span className="line-clamp-2 text-xs text-foreground">{item.preview}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}

const EMPTY_STATE_SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ["j", "k"], label: "Navigate" },
  { keys: ["e"], label: "Close" },
  { keys: ["⌘K"], label: "Search" },
  { keys: ["?"], label: "Shortcuts" },
];

export function InboxThreadPane({
  quickConversations,
  onSelectQuickConversation,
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
  linkedTicket = null,
  showKnowledgePicker,
  knowledgeSearch,
  allSnippets,
  knowledgeResults,
  recentContent,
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
  onDraftWithClaude,
  isDraftingWithClaude = false,
  onSnooze,
  onUnsnooze = () => {},
  isUpdatingStatus = false,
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
  visitorHistory = [],
  onSelectVisitorHistory,
  duplicateContacts = [],
  canMergeContacts = false,
  onMergeContact,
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
  const visitorDetails = readVisitorContext(selectedConversation);
  const hasVisitorMessage = Boolean(messages?.some((message) => message.senderType === "visitor"));
  const canDraftWithClaude = !isNoteMode && hasVisitorMessage && Boolean(onDraftWithClaude);

  // "/query" at the end of a reply opens the snippet menu
  const [slashIndex, setSlashIndex] = useState(0);
  const [dismissedSlashStart, setDismissedSlashStart] = useState<number | null>(null);
  const slashTrigger = isNoteMode ? null : getSlashTrigger(inputValue);
  const slashMatches = slashTrigger ? filterSlashSnippets(allSnippets, slashTrigger.query) : [];
  const isSlashMenuOpen =
    slashTrigger !== null && slashMatches.length > 0 && dismissedSlashStart !== slashTrigger.start;
  const activeSlashIndex = Math.min(slashIndex, Math.max(slashMatches.length - 1, 0));
  const slashQuery = slashTrigger?.query;
  const hasSlashTrigger = slashTrigger !== null;

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  useEffect(() => {
    if (!hasSlashTrigger) {
      setDismissedSlashStart(null);
    }
  }, [hasSlashTrigger]);

  const insertSlashSnippet = (snippet: InboxSnippet) => {
    if (!slashTrigger) {
      return;
    }
    onInputChange(applySlashSnippet(inputValue, slashTrigger, snippet));
    replyInputRef.current?.focus();
  };

  const handleComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isSlashMenuOpen && slashTrigger) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setSlashIndex((activeSlashIndex + step + slashMatches.length) % slashMatches.length);
        return;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault();
        insertSlashSnippet(slashMatches[activeSlashIndex]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setDismissedSlashStart(slashTrigger.start);
        return;
      }
    }
    onInputKeyDown(event);
  };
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

  const knowledgeActionClass = "h-7 whitespace-nowrap rounded-full px-2.5 text-xs";

  const renderKnowledgeActions = (item: InboxKnowledgeItem) => {
    if (item.type === "snippet") {
      return (
        <Button
          size="sm"
          variant="outline"
          className={knowledgeActionClass}
          onClick={() => onInsertKnowledgeContent(item)}
        >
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
            className={knowledgeActionClass}
            onClick={() => onInsertKnowledgeContent(item, "link")}
          >
            <Link className="mr-1 h-3.5 w-3.5" />
            Insert Link
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={knowledgeActionClass}
            onClick={() => onInsertKnowledgeContent(item)}
          >
            Insert Content
          </Button>
        </div>
      );
    }

    return (
      <Button
        size="sm"
        variant="outline"
        className={knowledgeActionClass}
        onClick={() => onInsertKnowledgeContent(item)}
      >
        Insert Content
      </Button>
    );
  };

  const renderKnowledgeItem = (item: InboxKnowledgeItem) => (
    <div
      key={`${item.type}-${item.id}`}
      className="flex items-start gap-3 rounded-lg border border-border/70 px-3 py-2.5"
    >
      <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-2">
        {getContentTypeIcon(item.type)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p className="line-clamp-2 min-w-0 text-sm font-medium text-foreground">{item.title}</p>
          <span
            className={`inline-flex flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${getContentTypeBadgeClass(
              item.type
            )}`}
          >
            {getContentTypeLabel(item.type)}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
          {getKnowledgePreview(item)}
        </p>
        {item.tags && item.tags.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {item.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="inline-flex rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 whitespace-nowrap">
        {renderKnowledgeActions(item)}
      </div>
    </div>
  );

  const hasContactPanel =
    Boolean(visitorDetails) || visitorHistory.length > 0 || duplicateContacts.length > 0;
  const selectedContactLabel = selectedConversation
    ? getConversationIdentityLabel(selectedConversation)
    : "this contact";
  const [setPaneNode, paneWidth] = useElementWidth<HTMLDivElement>();
  const [contactPanelPreferred, setContactPanelPreferred] = useContactPanelPreference();
  const [isContactOverlayOpen, setIsContactOverlayOpen] = useState(false);
  const layout = getInboxThreadLayout({
    paneWidth,
    isCompactViewport,
    contactPanelPreferred: contactPanelPreferred && hasContactPanel,
  });
  // Step down while the contact name and status are squeezed by the actions
  const identityRef = useRef<HTMLDivElement | null>(null);
  const [stepShift, setStepShift] = useState(0);
  const measureKeyRef = useRef<string | null>(null);
  const step = Math.min(layout.baseStep + stepShift, INBOX_LAST_THREAD_STEP);
  const { density, showAssigneeName } = INBOX_THREAD_STEPS[step]!;
  const measureKey = `${paneWidth}|${selectedConversationId}|${selectedConversation?.status}|${isSidecarEnabled}`;
  useLayoutEffect(() => {
    if (measureKeyRef.current !== measureKey) {
      measureKeyRef.current = measureKey;
      if (stepShift !== 0) {
        setStepShift(0);
        return;
      }
    }
    const identity = identityRef.current;
    if (
      paneWidth !== null &&
      identity &&
      step < INBOX_LAST_THREAD_STEP &&
      identity.clientWidth < INBOX_MIN_IDENTITY_WIDTH
    ) {
      setStepShift((shift) => shift + 1);
    }
  }, [measureKey, paneWidth, step, stepShift]);
  const iconOnly = density !== "full";
  const isNarrow = density === "narrow";
  // Secondary actions go into the "..." menu; in "tight" the panel toggles too
  const usesMoreMenu = density === "tight" || isNarrow;
  const panelTogglesInMenu = density === "tight";
  const isContactInline = layout.contactPanelMode === "inline";
  const isContactPanelShown = isContactInline ? contactPanelPreferred : isContactOverlayOpen;
  const toggleContactPanel = () => {
    if (isContactInline) {
      setContactPanelPreferred(!contactPanelPreferred);
    } else {
      setIsContactOverlayOpen((open) => !open);
    }
  };
  const closeContactOverlay = () => setIsContactOverlayOpen(false);
  // The drawer belongs to one conversation and to the narrow layout
  useEffect(() => {
    setIsContactOverlayOpen(false);
  }, [selectedConversationId, isContactInline]);
  const actionButtonClass = cn(
    "h-8 shrink-0 whitespace-nowrap rounded-full",
    iconOnly && "w-8 px-0"
  );
  const actionIconClass = cn("h-4 w-4", !iconOnly && "mr-1");
  const actionLabelClass = iconOnly ? "sr-only" : undefined;

  return (
    <Card
      className="flex-1 min-w-0 flex flex-col overflow-hidden rounded-none border-0"
      data-testid="inbox-primary-thread-pane"
    >
      {selectedConversationId ? (
        <div
          ref={setPaneNode}
          className="relative flex min-h-0 min-w-0 flex-1"
          data-density={density}
          data-contact-panel={layout.contactPanelMode}
        >
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div
              className={cn(
                "space-y-2 border-b border-border/70 bg-surface/50 py-3 backdrop-blur",
                usesMoreMenu ? "px-3" : "px-5"
              )}
              data-testid="inbox-thread-header"
            >
              <div
                className={cn(
                  "flex gap-2",
                  isNarrow ? "flex-col" : "items-center justify-between gap-3"
                )}
              >
                <div ref={identityRef} className="flex min-w-0 flex-1 items-center gap-2">
                  {isCompactViewport && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-ml-2 w-9 shrink-0 px-0"
                      onClick={onBackToList}
                      data-testid="inbox-back-to-list"
                      title="Back to conversations"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span className="sr-only">Back</span>
                    </Button>
                  )}
                  <h2 className="min-w-0 truncate text-base font-medium">
                    {selectedConversation
                      ? getConversationIdentityLabel(selectedConversation)
                      : "Loading conversation..."}
                  </h2>
                  {selectedConversation?.status && (
                    <Badge
                      variant="status"
                      dotColor={statusDotColor(selectedConversation.status)}
                      className="shrink-0 rounded-full"
                      data-testid="inbox-thread-status"
                    >
                      {selectedConversation.status}
                    </Badge>
                  )}
                  {selectedConversation?.status === "snoozed" &&
                  selectedConversation.snoozedUntil ? (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-status-snoozed/40 bg-status-snoozed/10 px-2 py-0.5 font-mono text-[11px] leading-none text-status-snoozed"
                      title={new Date(selectedConversation.snoozedUntil).toLocaleString()}
                      data-testid="inbox-thread-snoozed-until"
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {iconOnly ? "" : "Reopens "}
                      {formatSnoozeUntil(new Date(selectedConversation.snoozedUntil), new Date())}
                    </span>
                  ) : null}
                </div>
                <div
                  className={cn("flex shrink-0 items-center", iconOnly ? "gap-1" : "gap-1.5")}
                  data-testid="inbox-thread-actions"
                >
                  <InboxAssigneePicker
                    assignee={selectedConversation?.assignee ?? null}
                    members={members}
                    currentUserId={currentUserId}
                    isOpen={isAssigneePickerOpen}
                    isAssigning={isAssigning}
                    onOpenChange={onAssigneePickerOpenChange}
                    onAssign={onAssign}
                    showName={showAssigneeName}
                  />
                  {onSnooze && selectedConversation && !isResolved ? (
                    <InboxSnoozeMenu
                      isSnoozed={selectedConversation.status === "snoozed"}
                      isUpdating={isUpdatingStatus}
                      onSnooze={onSnooze}
                      onUnsnooze={onUnsnooze}
                      iconOnly={iconOnly}
                    />
                  ) : null}
                  <Button
                    variant="inverse"
                    size="sm"
                    className={cn(
                      "h-8 shrink-0 whitespace-nowrap rounded-full",
                      isNarrow && "order-last ml-auto"
                    )}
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
                      className={cn(
                        "h-8 shrink-0 whitespace-nowrap rounded-full",
                        isNarrow && "order-last"
                      )}
                      onClick={onResolveConversation}
                      disabled={isResolving}
                      data-testid="inbox-reopen-button"
                      title="Reopen conversation (E)"
                    >
                      <RotateCcw className="mr-1 h-4 w-4" />
                      Reopen
                    </Button>
                  )}
                  {!usesMoreMenu ? (
                    linkedTicket ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className={actionButtonClass}
                        asChild
                        data-testid="inbox-linked-ticket-link"
                        title={`View ticket: ${linkedTicket.subject}`}
                      >
                        <NextLink href={`/tickets/${linkedTicket._id}`}>
                          <Ticket className={actionIconClass} />
                          <span className={actionLabelClass}>View Ticket</span>
                        </NextLink>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className={actionButtonClass}
                        onClick={onConvertToTicket}
                        disabled={isConvertingTicket}
                        data-testid="inbox-convert-ticket-button"
                        title="Convert to Ticket"
                      >
                        <Ticket className={actionIconClass} />
                        <span className={actionLabelClass}>
                          {isConvertingTicket ? "Creating..." : "Create Ticket"}
                        </span>
                      </Button>
                    )
                  ) : null}
                  {!usesMoreMenu && selectedConversation?.visitorId ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className={actionButtonClass}
                      onClick={onOpenVisitorProfile}
                      data-testid="inbox-open-visitor-profile"
                      title="View contact profile"
                    >
                      <ArrowUpRight className={actionIconClass} />
                      <span className={actionLabelClass}>View contact</span>
                    </Button>
                  ) : null}
                  {!usesMoreMenu ? (
                    <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />
                  ) : null}
                  {!panelTogglesInMenu ? (
                    <Button
                      variant={aiReviewPanelOpen ? "inverse" : "outline"}
                      size="sm"
                      className={actionButtonClass}
                      onClick={onToggleAiReview}
                      data-testid="inbox-open-ai-review"
                      title="AI review"
                      aria-pressed={aiReviewPanelOpen}
                    >
                      <Bot className={actionIconClass} />
                      <span className={actionLabelClass}>AI review</span>
                    </Button>
                  ) : null}
                  {isSidecarEnabled && !panelTogglesInMenu && (
                    <Button
                      variant={suggestionsPanelOpen ? "inverse" : "outline"}
                      size="sm"
                      className={cn(actionButtonClass, iconOnly && "relative")}
                      onClick={onToggleSuggestions}
                      data-testid="inbox-open-suggestions"
                      title="Suggestions"
                      aria-pressed={suggestionsPanelOpen}
                    >
                      <MessageSquareText className={actionIconClass} />
                      <span className={actionLabelClass}>Suggestions</span>
                      <span
                        className={cn(
                          "inline-flex items-center justify-center rounded-full",
                          iconOnly
                            ? "absolute -right-1 -top-1 h-4 min-w-[1rem] bg-primary px-1 font-mono text-[10px] leading-none text-primary-foreground"
                            : cn(
                                "ml-2 h-5 min-w-[1.25rem] px-1 text-xs",
                                suggestionsPanelOpen
                                  ? "bg-background/20 text-background"
                                  : "bg-primary/10 text-primary"
                              )
                        )}
                      >
                        {isSuggestionsCountLoading ? "…" : suggestionsCount}
                      </span>
                    </Button>
                  )}
                  {!usesMoreMenu && hasContactPanel ? (
                    <Button
                      variant={isContactPanelShown ? "secondary" : "ghost"}
                      size="sm"
                      className="h-8 w-8 shrink-0 rounded-full px-0"
                      onClick={toggleContactPanel}
                      data-testid="inbox-toggle-contact-panel"
                      title={isContactPanelShown ? "Hide contact details" : "Show contact details"}
                      aria-pressed={isContactPanelShown}
                    >
                      <PanelRight className="h-4 w-4" />
                      <span className="sr-only">Contact details</span>
                    </Button>
                  ) : null}
                  {usesMoreMenu ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 shrink-0 rounded-full px-0"
                          data-testid="inbox-thread-more-actions"
                          title="More actions"
                          aria-label="More actions"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[200px]">
                        {panelTogglesInMenu ? (
                          <DropdownMenuItem
                            onSelect={onToggleAiReview}
                            data-testid="inbox-open-ai-review"
                          >
                            <Bot />
                            {aiReviewPanelOpen ? "Hide AI review" : "AI review"}
                          </DropdownMenuItem>
                        ) : null}
                        {panelTogglesInMenu && isSidecarEnabled ? (
                          <DropdownMenuItem
                            onSelect={onToggleSuggestions}
                            data-testid="inbox-open-suggestions"
                          >
                            <MessageSquareText />
                            <span className="flex-1">
                              {suggestionsPanelOpen ? "Hide suggestions" : "Suggestions"}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {isSuggestionsCountLoading ? "…" : suggestionsCount}
                            </span>
                          </DropdownMenuItem>
                        ) : null}
                        {hasContactPanel ? (
                          <DropdownMenuItem
                            onSelect={toggleContactPanel}
                            data-testid="inbox-toggle-contact-panel"
                          >
                            <PanelRight />
                            {isContactPanelShown ? "Hide contact details" : "Contact details"}
                          </DropdownMenuItem>
                        ) : null}
                        {selectedConversation?.visitorId ? (
                          <DropdownMenuItem
                            onSelect={onOpenVisitorProfile}
                            data-testid="inbox-open-visitor-profile"
                          >
                            <ArrowUpRight />
                            View contact
                          </DropdownMenuItem>
                        ) : null}
                        {linkedTicket ? (
                          <DropdownMenuItem asChild data-testid="inbox-linked-ticket-link">
                            <NextLink href={`/tickets/${linkedTicket._id}`}>
                              <Ticket />
                              View Ticket
                            </NextLink>
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onSelect={onConvertToTicket}
                            disabled={isConvertingTicket}
                            data-testid="inbox-convert-ticket-button"
                          >
                            <Ticket />
                            {isConvertingTicket ? "Creating..." : "Create Ticket"}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              </div>
              {(linkedTicket || selectedConversation?.aiWorkflow?.state === "handoff") && (
                <div className="flex flex-wrap items-center gap-2">
                  {linkedTicket && (
                    <NextLink
                      href={`/tickets/${linkedTicket._id}`}
                      className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-surface-2/80 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-border-strong hover:bg-surface-2"
                      data-testid="inbox-linked-ticket-banner"
                    >
                      <Ticket className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                        Ticket
                      </span>
                      <span className="truncate font-medium">{linkedTicket.subject}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                    </NextLink>
                  )}
                  {selectedConversation?.aiWorkflow?.state === "handoff" && (
                    <div
                      className="inline-flex max-w-full items-center gap-2 rounded-full border border-dashed border-border-strong px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
                      data-testid="inbox-handoff-context-banner"
                    >
                      <Bot className="h-3 w-3 shrink-0" />
                      <span className="shrink-0 font-medium">AI handoff</span>
                      <span className="truncate">
                        {getHandoffReasonLabel(selectedConversation.aiWorkflow.handoffReason)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {workflowError && (
              <Alert
                variant="destructive"
                className="rounded-none border-x-0 border-t-0 py-2"
                data-testid="inbox-workflow-error"
              >
                <AlertCircle />
                <div>{workflowError}</div>
              </Alert>
            )}

            {selectedConversation?.visitor?.identityVerified === false && (
              <Alert variant="warning" className="rounded-none border-x-0 border-t-0 py-2">
                <ShieldAlert />
                <div>
                  <strong>Unverified user:</strong> This visitor&apos;s identity has not been
                  verified. Messages may be from an impersonator.
                </div>
              </Alert>
            )}

            <div
              className={cn(
                "min-h-0 flex-1 space-y-4 overflow-y-auto py-6",
                usesMoreMenu ? "px-3" : "px-5"
              )}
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
                        className="ml-auto max-w-[72%] rounded-2xl rounded-br-sm border border-dashed border-status-snoozed/50 bg-status-snoozed/[0.04] px-3.5 py-2.5 text-muted-foreground"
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
                        className={`max-w-[72%] border px-3.5 py-2.5 ${
                          message.senderType === "bot"
                            ? "rounded-2xl rounded-br-sm border-status-ai/30 bg-status-ai/[0.06]"
                            : message.senderType === "agent"
                              ? "rounded-2xl rounded-br-sm border-border-strong/70 bg-surface"
                              : "terminal-card rounded-2xl rounded-bl-sm"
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
                            className={
                              message.senderType === "bot"
                                ? "inline-flex items-center gap-1.5 text-status-ai"
                                : undefined
                            }
                          >
                            {message.senderType === "bot" && (
                              <span aria-hidden="true" className="glow-dot-ai" />
                            )}
                            {message.channel === "email" && (
                              <Mail className="h-3 w-3 inline mr-1" />
                            )}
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
                              <Badge
                                variant={
                                  message.deliveryStatus === "sent" ||
                                  message.deliveryStatus === "delivered"
                                    ? "open"
                                    : message.deliveryStatus === "pending"
                                      ? "snoozed"
                                      : "destructive"
                                }
                                className="px-1.5 py-0 text-[10px]"
                              >
                                {message.deliveryStatus}
                              </Badge>
                            )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className={cn("relative", usesMoreMenu ? "px-3 pb-3" : "px-5 pb-5")}>
              {isSlashMenuOpen && !showKnowledgePicker ? (
                <InboxSlashSnippetMenu
                  snippets={slashMatches}
                  activeIndex={activeSlashIndex}
                  onSelect={insertSlashSnippet}
                  onHover={setSlashIndex}
                />
              ) : null}
              {showKnowledgePicker && (
                // In the flow above the composer: the thread shrinks instead of being covered
                <div
                  className="mb-2 flex max-h-[min(18rem,38vh)] flex-col overflow-hidden rounded-xl border border-border bg-popover transition-colors focus-within:border-primary/50"
                  data-testid="inbox-knowledge-panel"
                >
                  <div className="flex items-center gap-3 border-b border-border/70 px-3 py-2">
                    <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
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
                      className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground"
                      data-testid="inbox-knowledge-search"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={onCloseKnowledgePicker}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                      aria-label="Close knowledge picker"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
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
              <input
                ref={attachmentInputRef}
                type="file"
                multiple
                accept={SUPPORT_ATTACHMENT_ACCEPT}
                className="hidden"
                onChange={handleAttachmentInputChange}
              />
              <SharedComposer
                data-testid="inbox-composer"
                mode={composerMode}
                onModeChange={onComposerModeChange}
                value={inputValue}
                onChange={onInputChange}
                onTextareaChange={(event) => {
                  mentionPicker?.onCaretChange(event.target.selectionStart);
                }}
                onSubmit={onSendMessage}
                canSubmit={canSendReply}
                disabled={isSending || isUploadingAttachments}
                isSubmitting={isSending}
                replyPlaceholder={`Type a message... (/ or ${modifierKeyLabel}+K for knowledge)`}
                notePlaceholder="Write an internal note for your team..."
                textareaRef={replyInputRef}
                onTextareaKeyDown={handleComposerKeyDown}
                replyTabTestId="inbox-composer-mode-reply"
                noteTabTestId="inbox-composer-mode-note"
                sendTestId="inbox-send-button"
                sendAriaLabel={isNoteMode ? "Add note" : "Send reply"}
                overlay={
                  isNoteMode && mentionPicker ? <MentionPicker picker={mentionPicker} /> : null
                }
                textareaProps={{
                  "data-testid": "inbox-reply-input",
                  onSelect: (event) =>
                    mentionPicker?.onCaretChange(event.currentTarget.selectionStart),
                  ...(isNoteMode ? mentionFieldProps(mentionPicker) : {}),
                }}
                topRight={
                  <>
                    {canDraftWithClaude ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={cn(
                          "h-8 shrink-0 whitespace-nowrap",
                          !layout.showDraftLabel && "w-8 px-0"
                        )}
                        onClick={onDraftWithClaude}
                        disabled={isDraftingWithClaude || isSending}
                        title="Draft a reply with Claude. Nothing is sent."
                        data-testid="inbox-draft-with-claude"
                      >
                        <Sparkles
                          className={cn(
                            "h-4 w-4",
                            layout.showDraftLabel && "mr-1",
                            isDraftingWithClaude && "animate-pulse"
                          )}
                        />
                        <span className={layout.showDraftLabel ? undefined : "sr-only"}>
                          {isDraftingWithClaude ? "Drafting..." : "Draft with Claude"}
                        </span>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => attachmentInputRef.current?.click()}
                      title={isNoteMode ? "Attachments are for replies only" : "Attach files"}
                      disabled={isSending || isUploadingAttachments || isNoteMode}
                      data-testid="inbox-attach-button"
                    >
                      <Paperclip className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant={showKnowledgePicker ? "secondary" : "ghost"}
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={onToggleKnowledgePicker}
                      title={`Search knowledge (${modifierKeyLabel}+K or /)`}
                      aria-label="Insert from knowledge"
                      aria-pressed={showKnowledgePicker}
                    >
                      <BookOpen className="h-4 w-4" />
                    </Button>
                    {!isNarrow ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={onShowShortcuts}
                        title="Keyboard shortcuts (?)"
                        aria-label="Keyboard shortcuts"
                        data-testid="inbox-show-shortcuts"
                      >
                        <Keyboard className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </>
                }
                helper={
                  isNoteMode ? (
                    <span className="font-mono text-[11px]">
                      Only your team can see notes. Use @ to mention someone.
                    </span>
                  ) : null
                }
                attachments={
                  !isNoteMode && pendingAttachments.length > 0 ? (
                    <div className="flex flex-wrap gap-2" data-testid="inbox-pending-attachments">
                      {pendingAttachments.map((attachment) => (
                        <div
                          key={attachment.attachmentId}
                          className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-2 px-3 py-1 font-mono text-[11px]"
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
                  ) : null
                }
              />
            </div>
          </div>
          {isContactInline && contactPanelPreferred ? (
            <VisitorContextPanel
              details={visitorDetails}
              history={visitorHistory}
              onSelectHistory={onSelectVisitorHistory}
              duplicateContacts={duplicateContacts}
              targetLabel={selectedContactLabel}
              canMergeContacts={canMergeContacts}
              onMergeContact={onMergeContact}
              className="w-64 shrink-0 overflow-y-auto border-l border-border/70 bg-surface/40 p-4"
            />
          ) : null}
          {!isContactInline && isContactOverlayOpen && hasContactPanel ? (
            <>
              <button
                type="button"
                className="absolute inset-0 z-20 cursor-default bg-background/50"
                onClick={closeContactOverlay}
                aria-label="Close contact details"
                tabIndex={-1}
                data-testid="inbox-contact-panel-backdrop"
              />
              <div
                role="dialog"
                aria-label="Contact details"
                className="absolute inset-y-0 right-0 z-30 flex w-72 max-w-[85%] flex-col border-l border-border bg-background shadow-2xl"
                data-testid="inbox-contact-panel-drawer"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    closeContactOverlay();
                  }
                }}
              >
                <div className="flex items-center justify-between border-b border-border/70 py-2 pl-4 pr-2">
                  <p className="label-mono text-muted-foreground">Contact details</p>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={closeContactOverlay}
                    aria-label="Close contact details"
                    autoFocus
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <VisitorContextPanel
                  details={visitorDetails}
                  history={visitorHistory}
                  onSelectHistory={onSelectVisitorHistory}
                  duplicateContacts={duplicateContacts}
                  targetLabel={selectedContactLabel}
                  canMergeContacts={canMergeContacts}
                  onMergeContact={onMergeContact}
                  className="min-h-0 flex-1 overflow-y-auto p-4"
                />
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center overflow-y-auto p-6 text-muted-foreground">
          <div className="w-full max-w-lg space-y-5" data-testid="inbox-ready-card">
            <div className="text-center">
              <MessageSquare className="mx-auto mb-3 h-12 w-12 opacity-50" aria-hidden="true" />
              <p className="text-lg">Select a conversation to start chatting</p>
            </div>
            {quickConversations && quickConversations.length > 0 ? (
              <section
                className="terminal-card overflow-hidden rounded-2xl text-left"
                data-testid="inbox-needs-attention"
              >
                <p className="label-mono border-b border-border/70 px-4 py-2.5 text-muted-foreground">
                  Needs attention
                </p>
                <ul className="divide-y divide-border/70">
                  {quickConversations.map((conversation) => {
                    const label = getConversationIdentityLabel(conversation);
                    const preview =
                      conversation.subject?.trim() ||
                      (conversation.lastMessage ? inboxPreviewText(conversation.lastMessage) : "") ||
                      "No messages yet";
                    return (
                      <li key={conversation._id}>
                        <button
                          type="button"
                          onClick={() => onSelectQuickConversation?.(conversation._id)}
                          data-testid={`inbox-quick-conversation-${conversation._id}`}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2/60 focus-visible:outline-none"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-strong/70 bg-surface-2 font-mono text-[12px] font-medium text-foreground">
                            {label.trim().charAt(0).toUpperCase() || "?"}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">
                              {label}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {stripMarkdown(preview)}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={
                              conversation.aiWorkflow?.state === "handoff"
                                ? "glow-dot-snoozed"
                                : "glow-dot-open"
                            }
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
            <div
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
              data-testid="inbox-empty-shortcuts"
            >
              {EMPTY_STATE_SHORTCUTS.map((shortcut) => (
                <span key={shortcut.label} className="inline-flex items-center gap-1.5">
                  {shortcut.keys.map((key, index) => (
                    <span key={key} className="inline-flex items-center gap-1">
                      {index > 0 ? <span aria-hidden="true">/</span> : null}
                      <kbd className="kbd-chip">{key}</kbd>
                    </span>
                  ))}
                  <span>{shortcut.label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
