"use client";

import { Component, useState, useEffect, useMemo, useRef, useCallback } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  normalizeUnknownError,
  uploadSupportAttachments,
  type StagedSupportAttachment,
  getErrorMessage,
} from "@answel/web-shared";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMyPermissionsConvex } from "@/components/hooks/usePermissionsConvex";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from "@answel/ui";
import { AtSign } from "lucide-react";
import { sanitizeUiError } from "../ai-agent/format";
import { TicketsWorkspace } from "../tickets/TicketsWorkspace";
import { TICKET_PRIORITY_OPTIONS, type TicketPriority } from "../tickets/ticketUi";
import { buildTicketDraftFromConversation } from "./inboxTicketDraft";
import { useVisitorDuplicatesConvex } from "../contacts/hooks/useVisitorsConvex";
import {
  InboxViewTabs,
  parseInboxView,
  toAssigneeView,
  type InboxStatusCounts,
  type InboxView,
} from "./InboxViewTabs";
import { formatVisitorIdentityLabel } from "@/lib/visitorIdentity";
import { useKeyboardShortcuts, useModifierKeyLabel } from "@/lib/keyboardShortcuts";
import { SuggestionsPanel } from "@/components/SuggestionsPanel";
import { useMentionAutocomplete } from "@/components/mentions/useMentionAutocomplete";
import {
  AdaptiveSecondaryPanel,
  ResponsivePrimaryRegion,
  useIsCompactViewport,
} from "@/components/ResponsiveLayout";
import { useInboxSelectionSync } from "./hooks/useInboxSelectionSync";
import { useInboxCompactPanels } from "./hooks/useInboxCompactPanels";
import { useInboxSuggestionsCount } from "./hooks/useInboxSuggestionsCount";
import { useInboxAttentionCues } from "./hooks/useInboxAttentionCues";
import { useInboxConvex, useMentionedConversationsConvex } from "./hooks/useInboxConvex";
import { useInboxSearch } from "./hooks/useInboxSearch";
import { useInboxBulkActions, type InboxBulkAction } from "./hooks/useInboxBulkActions";
import { useInboxBulkSelection } from "./inboxBulkSelection";
import {
  shouldClearOptimisticLastMessage,
  useInboxMessageActions,
  type ConversationUiPatch,
} from "./hooks/useInboxMessageActions";
import { InboxConversationListPane } from "./InboxConversationListPane";
import { inboxPreviewText } from "./InboxMessageText";
import { InboxThreadPane, type InboxVisitorHistoryItem } from "./InboxThreadPane";
import { InboxAiReviewPanel } from "./InboxAiReviewPanel";
import { InboxShortcutsOverlay } from "./InboxShortcutsOverlay";
import { InboxSearchBar } from "./InboxSearchBar";
import { InboxBulkActionBar } from "./InboxBulkActionBar";
import { INBOX_SHORTCUTS, getAdjacentConversationId } from "./inboxShortcuts";
import type {
  InboxAiResponse,
  InboxComposerMode,
  InboxConversation,
  InboxKnowledgeItem,
  InboxMessage,
  InboxNote,
  InboxSnippet,
} from "./inboxRenderTypes";

const HANDOFF_REASON_FALLBACK = "Reason not provided by handoff trigger";

function sortInboxConversations(
  left: { _id: string; createdAt: number; lastMessageAt?: number },
  right: { _id: string; createdAt: number; lastMessageAt?: number }
): number {
  const leftTimestamp = left.lastMessageAt ?? left.createdAt;
  const rightTimestamp = right.lastMessageAt ?? right.createdAt;
  if (rightTimestamp !== leftTimestamp) {
    return rightTimestamp - leftTimestamp;
  }
  return right._id.localeCompare(left._id);
}

function getConversationIdentityLabel(conversation: {
  visitor?: { name?: string; email?: string; readableId?: string } | null;
  visitorId?: Id<"visitors">;
}): string {
  return formatVisitorIdentityLabel({
    visitorId: conversation.visitorId,
    readableId: conversation.visitor?.readableId,
    name: conversation.visitor?.name,
    email: conversation.visitor?.email,
  });
}

function getHandoffReasonLabel(reason: string | null | undefined): string {
  const normalizedReason = reason?.trim();
  return normalizedReason && normalizedReason.length > 0
    ? normalizedReason
    : HANDOFF_REASON_FALLBACK;
}

const MENTIONS_EMPTY_DESCRIPTION =
  "No mentions yet — when a teammate tags you with @name in an internal note, the conversation appears here.";

interface MentionsBoundaryProps {
  children: React.ReactNode;
  fallback: React.ReactNode;
  onError?: () => void;
}

interface MentionsBoundaryState {
  hasError: boolean;
}

/** Keeps the inbox usable when the mentions query is missing or fails. */
class MentionsBoundary extends Component<MentionsBoundaryProps, MentionsBoundaryState> {
  state: MentionsBoundaryState = { hasError: false };

  static getDerivedStateFromError(): MentionsBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError?.();
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function MentionedConversationsQuery({
  workspaceId,
  enabled,
  onConversations,
}: {
  workspaceId: Id<"workspaces"> | null | undefined;
  enabled: boolean;
  onConversations: (conversations: InboxConversation[] | undefined) => void;
}): null {
  const conversations = useMentionedConversationsConvex(workspaceId, enabled);
  useEffect(() => {
    onConversations(conversations);
  }, [conversations, onConversations]);
  return null;
}

function MentionsEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}): React.JSX.Element {
  return (
    <div
      className="flex min-h-0 flex-1 items-center justify-center p-6"
      data-testid="inbox-mentions-view"
    >
      <EmptyState icon={<AtSign />} title={title} description={description} />
    </div>
  );
}

function InboxContent(): React.JSX.Element | null {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, activeWorkspace } = useAuth();
  // Same rule as the setup page (`/onboarding`), which is gated on `settings.workspace`.
  const canInstallWidget =
    useMyPermissionsConvex(activeWorkspace?._id)?.includes("settings.workspace") ?? false;
  const isCompactViewport = useIsCompactViewport();
  const [selectedConversationId, setSelectedConversationId] = useState<Id<"conversations"> | null>(
    null
  );
  const [inputValue, setInputValue] = useState("");
  const [composerMode, setComposerMode] = useState<InboxComposerMode>("reply");
  const [pendingAttachments, setPendingAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
  const [showKnowledgePicker, setShowKnowledgePicker] = useState(false);
  const [knowledgeSearch, setKnowledgeSearch] = useState("");
  const [snippetDialogMode, setSnippetDialogMode] = useState<"create" | "update" | null>(null);
  const [snippetDialogId, setSnippetDialogId] = useState<Id<"snippets"> | null>(null);
  const [snippetName, setSnippetName] = useState("");
  const [snippetShortcut, setSnippetShortcut] = useState("");
  const [snippetMutationError, setSnippetMutationError] = useState<string | null>(null);
  const [isSavingSnippet, setIsSavingSnippet] = useState(false);
  const [lastInsertedSnippetId, setLastInsertedSnippetId] = useState<Id<"snippets"> | null>(null);
  const [aiWorkflowFilter, setAiWorkflowFilter] = useState<"all" | "ai_handled" | "handoff">("all");
  const view = parseInboxView(searchParams.get("view"));
  const [mentionedConversations, setMentionedConversations] = useState<
    InboxConversation[] | undefined
  >(undefined);
  const [mentionsUnavailable, setMentionsUnavailable] = useState(false);
  const handleMentionedConversations = useCallback((next: InboxConversation[] | undefined) => {
    setMentionedConversations((current) => (current === next ? current : next));
  }, []);
  const assigneeView = toAssigneeView(view);
  const handleViewChange = useCallback(
    (nextView: InboxView) => {
      const nextParams = new URLSearchParams(searchParams.toString());
      if (nextView === "all") {
        nextParams.delete("view");
      } else {
        nextParams.set("view", nextView);
      }
      const query = nextParams.toString();
      router.replace(query ? `/inbox?${query}` : "/inbox", { scroll: false });
    },
    [router, searchParams]
  );
  const [isAssigneePickerOpen, setIsAssigneePickerOpen] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isDraftingWithClaude, setIsDraftingWithClaude] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isShortcutsOverlayOpen, setIsShortcutsOverlayOpen] = useState(false);
  const modifierKeyLabel = useModifierKeyLabel();
  const [conversationPatches, setConversationPatches] = useState<
    Record<string, ConversationUiPatch>
  >({});
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [isConvertingTicket, setIsConvertingTicket] = useState(false);
  const [isCreateTicketDialogOpen, setIsCreateTicketDialogOpen] = useState(false);
  const [ticketDraftSubject, setTicketDraftSubject] = useState("");
  const [ticketDraftDescription, setTicketDraftDescription] = useState("");
  const [ticketDraftPriority, setTicketDraftPriority] = useState<TicketPriority>("normal");
  // Set once the agent types in the subject or description: the prefill then stops following
  // the messages that keep loading or translating after the dialog opened
  const ticketDraftEditedRef = useRef(false);
  const [readSyncConversationId, setReadSyncConversationId] = useState<Id<"conversations"> | null>(
    null
  );
  const [highlightedMessageId, setHighlightedMessageId] = useState<Id<"messages"> | null>(null);
  const messageHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  // Message to scroll to once a conversation opened from a search result has loaded (#185)
  const [pendingJumpMessageId, setPendingJumpMessageId] = useState<Id<"messages"> | null>(null);
  const selectedConversationIdRef = useRef<Id<"conversations"> | null>(selectedConversationId);
  const attachmentUploadContextVersionRef = useRef(0);
  const attachmentUploadRequestIdRef = useRef(0);
  selectedConversationIdRef.current = selectedConversationId;
  const {
    addNote,
    aiResponses,
    aiSettings,
    allSnippets,
    assignConversation,
    conversationsData,
    createSnippet,
    convertToTicket,
    finalizeSupportAttachmentUpload,
    generateSupportAttachmentUploadUrl,
    getSuggestionsForConversation,
    knowledgeResults,
    linkedTicket,
    markAsRead,
    members,
    messages,
    notes,
    recentContent,
    removeNote,
    runAiDraft,
    sendMessage,
    trackAccess,
    updateSnippet,
    updateStatus,
  } = useInboxConvex({
    workspaceId: activeWorkspace?._id,
    userId: user?._id,
    selectedConversationId,
    aiWorkflowFilter,
    assigneeView,
    knowledgeSearch,
  });
  const search = useInboxSearch(activeWorkspace?._id);
  const isMentionsView = view === "mentions";
  // While searching, the results replace the list, in their own order (#185).
  // Mentions keeps the server order (most recent mention first) and ignores search.
  const rawConversations = isMentionsView
    ? mentionedConversations
    : search.isSearching
      ? search.results?.conversations
      : conversationsData?.conversations;
  const isSearching = !isMentionsView && search.isSearching;

  const conversations = useMemo(() => {
    if (!rawConversations) {
      return rawConversations;
    }
    const patched = [...rawConversations].map((conv) => {
      const patch = conversationPatches[conv._id];
      const optimisticLastMessage = patch?.optimisticLastMessage
        ? ({
            _id: `optimistic-${conv._id}`,
            conversationId: conv._id,
            senderId: user?._id ?? "agent",
            senderType: "agent",
            content: patch.optimisticLastMessage,
            createdAt: patch.lastMessageAt ?? Date.now(),
          } as NonNullable<typeof conv.lastMessage>)
        : conv.lastMessage;

      return {
        ...conv,
        unreadByAgent: patch?.unreadByAgent ?? conv.unreadByAgent,
        status: patch?.status ?? conv.status,
        lastMessageAt: patch?.lastMessageAt ?? conv.lastMessageAt,
        lastMessage: optimisticLastMessage,
      };
    });
    return isMentionsView || isSearching ? patched : patched.sort(sortInboxConversations);
  }, [conversationPatches, isMentionsView, isSearching, rawConversations, user?._id]);

  const visibleConversationIds = useMemo(
    () => conversations?.map((conversation) => conversation._id),
    [conversations]
  );
  const statusCounts = useMemo<InboxStatusCounts>(() => {
    const counts: InboxStatusCounts = { open: 0, snoozed: 0, unread: 0 };
    for (const conversation of conversations ?? []) {
      if (conversation.status === "open") counts.open += 1;
      if (conversation.status === "snoozed") counts.snoozed += 1;
      if (typeof conversation.unreadByAgent === "number" && conversation.unreadByAgent > 0) {
        counts.unread += 1;
      }
    }
    return counts;
  }, [conversations]);
  const bulkSelection = useInboxBulkSelection(visibleConversationIds);
  const bulkActions = useInboxBulkActions(activeWorkspace?._id);
  const handleBulkAction = (action: InboxBulkAction) => {
    void bulkActions.run(bulkSelection.selectedIds, action).then((done) => {
      if (done) {
        bulkSelection.clear();
      }
    });
  };

  const selectedConversation =
    conversations?.find((conversation) => conversation._id === selectedConversationId) ?? null;
  const { duplicates: duplicateContacts, mergeVisitors } = useVisitorDuplicatesConvex(
    activeWorkspace?._id,
    selectedConversation?.visitorId
  );
  const canMergeContacts = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";
  const handleMergeDuplicateContact = useCallback(
    async (sourceVisitorId: Id<"visitors">) => {
      if (!activeWorkspace?._id || !selectedConversation?.visitorId) {
        return;
      }
      await mergeVisitors({
        workspaceId: activeWorkspace._id,
        sourceVisitorId,
        targetVisitorId: selectedConversation.visitorId,
      });
    },
    [activeWorkspace?._id, mergeVisitors, selectedConversation?.visitorId]
  );
  const visitorHistory = useMemo<InboxVisitorHistoryItem[]>(() => {
    const visitorId = selectedConversation?.visitorId;
    if (!visitorId) {
      return [];
    }
    const pool = [...(conversationsData?.conversations ?? []), ...(conversations ?? [])];
    const seen = new Set<string>();
    const items: InboxVisitorHistoryItem[] = [];
    for (const conversation of pool) {
      if (conversation.visitorId !== visitorId || conversation._id === selectedConversationId) {
        continue;
      }
      if (seen.has(conversation._id)) {
        continue;
      }
      seen.add(conversation._id);
      const preview = conversation.lastMessage
        ? inboxPreviewText(conversation.lastMessage)
        : undefined;
      items.push({
        id: conversation._id,
        preview:
          preview && preview.length > 0
            ? preview.length > 80
              ? `${preview.slice(0, 77)}...`
              : preview
            : "Earlier conversation",
        status: conversation.status,
        at: conversation.lastMessageAt ?? conversation.createdAt,
      });
      if (items.length >= 4) {
        break;
      }
    }
    return items;
  }, [
    conversations,
    conversationsData?.conversations,
    selectedConversation?.visitorId,
    selectedConversationId,
  ]);
  const isConversationsLoading = isMentionsView
    ? mentionedConversations === undefined && !mentionsUnavailable
    : isSearching
      ? search.results === undefined
      : conversationsData === undefined;
  const quickConversations = useMemo(() => {
    const list = (conversations as InboxConversation[] | undefined) ?? [];
    const needsAttention = (conversation: InboxConversation): boolean =>
      conversation.status === "open" &&
      ((conversation.unreadByAgent ?? 0) > 0 || conversation.aiWorkflow?.state === "handoff");
    return list.filter(needsAttention).slice(0, 3);
  }, [conversations]);
  const isSidecarEnabled = aiSettings?.suggestionsEnabled === true;
  const orderedAiResponses = useMemo(() => {
    if (!aiResponses) {
      return aiResponses;
    }
    return [...aiResponses].sort((left, right) => right.createdAt - left.createdAt);
  }, [aiResponses]);
  const showConversationListPane = !isCompactViewport || !selectedConversationId;
  const showThreadPane = !isCompactViewport || Boolean(selectedConversationId);

  const focusReplyInput = () => {
    if (typeof window === "undefined") {
      return;
    }
    window.requestAnimationFrame(() => {
      replyInputRef.current?.focus();
    });
  };
  const clearWorkflowError = useCallback(() => {
    setWorkflowError(null);
  }, []);
  const {
    activeCompactPanel,
    aiReviewPanelOpen,
    suggestionsPanelOpen,
    closeCompactPanel,
    toggleAuxiliaryPanel,
    resetCompactPanel,
  } = useInboxCompactPanels({
    isCompactViewport,
    selectedConversationId,
    isSidecarEnabled,
    focusReplyInput,
  });
  useInboxSelectionSync({
    conversations,
    isConversationsLoading,
    selectedConversationId,
    setSelectedConversationId,
    resetCompactPanel,
    clearWorkflowError,
    searchParams,
    router,
  });
  const { suggestionsCount, isSuggestionsCountLoading, setSuggestionsCount } =
    useInboxSuggestionsCount({
      selectedConversationId,
      isSidecarEnabled,
      messageCountSignal: messages?.length ?? 0,
      getSuggestionsForConversation,
    });

  useEffect(() => {
    if (view !== "mentions") {
      setMentionsUnavailable(false);
    }
  }, [view]);

  useEffect(() => {
    attachmentUploadContextVersionRef.current += 1;
    attachmentUploadRequestIdRef.current += 1;
    setPendingAttachments([]);
    setIsUploadingAttachments(false);
  }, [selectedConversationId]);

  useEffect(() => {
    if (!selectedConversationId || !messages || messages.length === 0) {
      return;
    }
    setConversationPatches((previousState) => {
      const patch = previousState[selectedConversationId];
      if (!shouldClearOptimisticLastMessage(patch, messages)) {
        return previousState;
      }

      const latestMessage = messages[messages.length - 1];
      const nextState = { ...previousState };
      const nextPatch: ConversationUiPatch = {
        ...patch,
        lastMessageAt: latestMessage.createdAt,
      };
      delete nextPatch.optimisticLastMessage;
      delete nextPatch.optimisticBaseMessageId;

      if (
        nextPatch.unreadByAgent === undefined &&
        nextPatch.status === undefined &&
        nextPatch.lastMessageAt === undefined
      ) {
        delete nextState[selectedConversationId];
      } else {
        nextState[selectedConversationId] = nextPatch;
      }
      return nextState;
    });
  }, [messages, selectedConversationId]);

  useEffect(() => {
    return () => {
      if (messageHighlightTimerRef.current) {
        clearTimeout(messageHighlightTimerRef.current);
        messageHighlightTimerRef.current = null;
      }
    };
  }, []);
  const handleOpenConversationFromNotification = useCallback(
    (conversationId: Id<"conversations">) => {
      if (typeof window === "undefined") {
        return;
      }
      const url = new URL(window.location.href);
      url.pathname = "/inbox";
      url.searchParams.set("conversationId", conversationId);
      window.location.assign(url.toString());
    },
    []
  );
  useInboxAttentionCues({
    conversations,
    selectedConversationId,
    getConversationIdentityLabel,
    onOpenConversation: handleOpenConversationFromNotification,
  });
  const {
    handleSelectConversation,
    handleSendMessage,
    handleAddNote,
    handleResolveConversation,
    handleConvertToTicket,
  } = useInboxMessageActions({
    api: {
      markAsRead,
      sendMessage,
      addNote,
      updateStatus,
      convertToTicket: async (args) => {
        const ticketId = await convertToTicket(args);
        toast.success("Converted to ticket");
        return ticketId;
      },
    },
    state: {
      inputValue,
      pendingAttachments,
      setInputValue,
      setPendingAttachments,
      setIsSending,
      setIsResolving,
      setIsConvertingTicket,
      conversationPatches,
      setConversationPatches,
      setReadSyncConversationId,
      setSelectedConversationId,
      setWorkflowError,
    },
    context: {
      userId: user?._id ?? null,
      selectedConversationId,
      latestMessageId: messages?.[messages.length - 1]?._id ?? null,
      conversations,
      onTicketCreated: (ticketId) => router.push(`/tickets/${ticketId}`),
    },
  });

  const openCreateTicketDialog = useCallback(() => {
    const draft = buildTicketDraftFromConversation(
      selectedConversation as InboxConversation | null,
      messages as InboxMessage[] | undefined
    );
    ticketDraftEditedRef.current = false;
    setTicketDraftSubject(draft.subject);
    setTicketDraftDescription(draft.description);
    setTicketDraftPriority("normal");
    setWorkflowError(null);
    setIsCreateTicketDialogOpen(true);
  }, [messages, selectedConversation]);

  // Opened before the messages had loaded (or finished translating): fill the draft once they do
  useEffect(() => {
    if (!isCreateTicketDialogOpen || ticketDraftEditedRef.current) return;
    const draft = buildTicketDraftFromConversation(
      selectedConversation as InboxConversation | null,
      messages as InboxMessage[] | undefined
    );
    setTicketDraftSubject(draft.subject);
    setTicketDraftDescription(draft.description);
  }, [isCreateTicketDialogOpen, messages, selectedConversation]);

  const handleSubmitCreateTicketDialog = useCallback(async () => {
    const created = await handleConvertToTicket({
      subject: ticketDraftSubject.trim() || undefined,
      description: ticketDraftDescription.trim(),
      priority: ticketDraftPriority,
    });
    if (created) {
      setIsCreateTicketDialogOpen(false);
    }
  }, [handleConvertToTicket, ticketDraftDescription, ticketDraftPriority, ticketDraftSubject]);

  const handleAssign = useCallback(
    async (agentId: Id<"users"> | null) => {
      if (!selectedConversationId) {
        return;
      }
      setWorkflowError(null);
      setIsAssigning(true);
      try {
        await assignConversation({ id: selectedConversationId, agentId });
      } catch (error) {
        console.error("Failed to assign conversation:", error);
        setWorkflowError(getErrorMessage(error, "Failed to assign conversation. Please retry."));
      } finally {
        setIsAssigning(false);
      }
    },
    [assignConversation, selectedConversationId]
  );

  // Snooze until a time (the backend reopens it then), or unsnooze with null
  const handleSnooze = useCallback(
    async (until: number | null, label?: string) => {
      if (!selectedConversationId) {
        return;
      }
      setWorkflowError(null);
      setIsUpdatingStatus(true);
      try {
        await updateStatus(
          until === null
            ? { id: selectedConversationId, status: "open" }
            : { id: selectedConversationId, status: "snoozed", snoozedUntil: until }
        );
        toast.success(
          until === null
            ? "Conversation reopened"
            : label
              ? `Snoozed until ${label}`
              : "Conversation snoozed"
        );
      } catch (error) {
        console.error("Failed to update conversation status:", error);
        setWorkflowError(
          getErrorMessage(error, "Failed to update the conversation. Please retry.")
        );
      } finally {
        setIsUpdatingStatus(false);
      }
    },
    [selectedConversationId, updateStatus]
  );

  // Asks Claude for a reply to the visitor's latest message(s). Read-only: nothing is sent or stored.
  const handleDraftWithClaude = useCallback(async () => {
    if (!activeWorkspace?._id || !messages || isDraftingWithClaude) {
      return;
    }
    const thread = (messages as InboxMessage[]).filter((message) => message.content.trim());
    let lastVisitorIndex = -1;
    for (let index = thread.length - 1; index >= 0; index -= 1) {
      if (thread[index].senderType === "visitor") {
        lastVisitorIndex = index;
        break;
      }
    }
    if (lastVisitorIndex === -1) {
      return;
    }
    // The visitor's latest run of messages is the question; earlier turns are context
    let questionStart = lastVisitorIndex;
    while (questionStart > 0 && thread[questionStart - 1].senderType === "visitor") {
      questionStart -= 1;
    }
    const question = thread
      .slice(questionStart, lastVisitorIndex + 1)
      .map((message) => message.content.trim())
      .join("\n");
    const history = thread.slice(Math.max(0, questionStart - 10), questionStart).map((message) => ({
      role: message.senderType === "visitor" ? ("user" as const) : ("assistant" as const),
      content: message.content.trim(),
    }));

    setIsDraftingWithClaude(true);
    try {
      const result = await runAiDraft({
        workspaceId: activeWorkspace._id,
        message: question,
        mode: "support",
        history,
      });
      if (result.diagnostic || !result.answer.trim()) {
        toast.error(
          sanitizeUiError(
            result.diagnostic?.message,
            "Claude can't draft a reply right now. Please try again in a moment."
          )
        );
        return;
      }
      const answer = sanitizeUiError(
        result.answer,
        "Claude can't draft a reply right now. Please try again in a moment."
      );
      setInputValue((previous) => (previous.trim() ? `${previous}\n\n${answer}` : answer));
      replyInputRef.current?.focus();
      toast.success("Draft ready from Claude. Review it before sending.");
    } catch (error) {
      console.error("Failed to draft a reply:", error);
      toast.error(
        sanitizeUiError(
          error,
          "Claude can't draft a reply right now. Please try again in a moment."
        )
      );
    } finally {
      setIsDraftingWithClaude(false);
    }
  }, [activeWorkspace?._id, isDraftingWithClaude, messages, runAiDraft]);

  // The assignee picker belongs to the open conversation
  useEffect(() => {
    setIsAssigneePickerOpen(false);
  }, [selectedConversationId]);

  const moveSelection = (direction: 1 | -1): boolean => {
    const nextId = getAdjacentConversationId(conversations, selectedConversationId, direction);
    if (!nextId) {
      return false;
    }
    if (nextId !== selectedConversationId) {
      void handleSelectConversation(nextId);
      window.requestAnimationFrame(() => {
        document
          .querySelector(`[data-conversation-id="${nextId}"]`)
          ?.scrollIntoView?.({ block: "nearest" });
      });
    }
    return true;
  };

  const focusComposer = (mode: InboxComposerMode): boolean => {
    if (!selectedConversationId) {
      return false;
    }
    setComposerMode(mode);
    focusReplyInput();
    return true;
  };

  useKeyboardShortcuts(INBOX_SHORTCUTS, {
    nextConversation: () => moveSelection(1),
    previousConversation: () => moveSelection(-1),
    reply: () => focusComposer("reply"),
    note: () => focusComposer("note"),
    toggleResolved: () => {
      if (!selectedConversationId || isResolving) {
        return false;
      }
      void handleResolveConversation();
    },
    assignToMe: () => {
      if (!selectedConversationId || !user || isAssigning) {
        return false;
      }
      if (selectedConversation?.assignee?._id !== user._id) {
        void handleAssign(user._id);
      }
    },
    knowledge: () => {
      setShowKnowledgePicker(true);
    },
    focusSearch: () => {
      if (!searchInputRef.current) {
        return false;
      }
      searchInputRef.current.focus();
      searchInputRef.current.select();
    },
    toggleSelect: () => {
      if (!selectedConversationId) {
        return false;
      }
      bulkSelection.toggle(selectedConversationId);
    },
    help: () => {
      setIsShortcutsOverlayOpen((open) => !open);
    },
    // Closes the topmost open layer, then leaves the composer so the other shortcuts work
    close: () => {
      if (isShortcutsOverlayOpen) {
        setIsShortcutsOverlayOpen(false);
      } else if (isAssigneePickerOpen) {
        setIsAssigneePickerOpen(false);
      } else if (showKnowledgePicker) {
        setShowKnowledgePicker(false);
      } else if (snippetDialogMode) {
        closeSnippetDialog();
      } else if (activeCompactPanel) {
        closeCompactPanel();
      } else if (document.activeElement === replyInputRef.current) {
        replyInputRef.current?.blur();
      } else if (bulkSelection.selectedIds.length > 0) {
        bulkSelection.clear();
      } else if (search.isSearching) {
        search.clear();
      } else {
        return false;
      }
    },
  });

  // "@" mentions of teammates, in internal notes only (#187)
  const noteMentions = useMentionAutocomplete({
    value: inputValue,
    onChange: setInputValue,
    inputRef: replyInputRef,
    members,
    enabled: composerMode === "note",
    listboxId: "inbox-note-mention-picker",
  });
  const resetNoteMentions = noteMentions.reset;

  const submitComposer = () => {
    void (composerMode === "note"
      ? handleAddNote(noteMentions.getMentionedUserIds(inputValue))
      : handleSendMessage());
  };

  const handleDeleteNote = (noteId: Id<"conversationNotes">) => {
    setWorkflowError(null);
    removeNote({ id: noteId }).catch((error: unknown) => {
      console.error("Failed to delete note:", error);
      setWorkflowError("Failed to delete note. Please try again.");
    });
  };

  // A new conversation always opens on a reply, never on a note left from the previous one
  useEffect(() => {
    setComposerMode("reply");
    resetNoteMentions();
  }, [resetNoteMentions, selectedConversationId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // The open mention picker takes the arrows, Enter, Tab and Escape first
    if (noteMentions.handleKeyDown(e)) {
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitComposer();
    }
    // Open the consolidated knowledge picker on /
    // In a reply with snippets, / opens the snippet menu in the composer instead
    if (
      e.key === "/" &&
      inputValue === "" &&
      (composerMode === "note" || !allSnippets || allSnippets.length === 0)
    ) {
      e.preventDefault();
      setShowKnowledgePicker(true);
      setKnowledgeSearch("");
    }
  };

  const jumpToMessage = (messageId: Id<"messages">) => {
    const target = document.getElementById(`message-${messageId}`);
    if (!target) {
      return;
    }
    if (messageHighlightTimerRef.current) {
      clearTimeout(messageHighlightTimerRef.current);
    }
    setHighlightedMessageId(messageId);
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    messageHighlightTimerRef.current = setTimeout(() => {
      setHighlightedMessageId((current) => (current === messageId ? null : current));
      messageHighlightTimerRef.current = null;
    }, 2000);
  };

  // A conversation opened from a search result scrolls to its matching message (#185)
  useEffect(() => {
    if (!pendingJumpMessageId || !messages) {
      return;
    }
    if (!messages.some((message) => message._id === pendingJumpMessageId)) {
      return;
    }
    const messageId = pendingJumpMessageId;
    setPendingJumpMessageId(null);
    window.requestAnimationFrame(() => jumpToMessage(messageId));
    // jumpToMessage only reads refs and the DOM
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, pendingJumpMessageId]);

  const handleInsertKnowledgeContent = async (
    item: InboxKnowledgeItem,
    action: "content" | "link" = "content"
  ) => {
    if (user?._id && activeWorkspace?._id) {
      trackAccess({
        userId: user._id,
        workspaceId: activeWorkspace._id,
        contentType: item.type,
        contentId: item.id,
      }).catch(console.error);
    }

    if (item.type === "snippet") {
      setInputValue((prev) => `${prev}${prev ? "\n\n" : ""}${item.content}`);
      setLastInsertedSnippetId(item.id as Id<"snippets">);
    } else if (action === "link" && item.type === "article" && item.slug) {
      setInputValue((prev) => `${prev}${prev ? "\n\n" : ""}[${item.title}](article:${item.id})`);
    } else {
      setInputValue((prev) => `${prev}${prev ? "\n\n" : ""}${item.content}`);
    }

    setShowKnowledgePicker(false);
    setKnowledgeSearch("");
  };

  const closeSnippetDialog = () => {
    setSnippetDialogMode(null);
    setSnippetDialogId(null);
    setSnippetName("");
    setSnippetShortcut("");
    setSnippetMutationError(null);
    setIsSavingSnippet(false);
  };

  const openCreateSnippetDialog = () => {
    setSnippetDialogMode("create");
    setSnippetDialogId(null);
    setSnippetName("");
    setSnippetShortcut("");
    setSnippetMutationError(null);
  };

  const openUpdateSnippetDialog = () => {
    if (!lastInsertedSnippetId || !allSnippets) {
      return;
    }

    const snippet = allSnippets.find((entry) => entry._id === lastInsertedSnippetId);
    if (!snippet) {
      return;
    }

    setSnippetDialogMode("update");
    setSnippetDialogId(snippet._id);
    setSnippetName(snippet.name);
    setSnippetShortcut(snippet.shortcut ?? "");
    setSnippetMutationError(null);
  };

  const handleSubmitSnippetDialog = async () => {
    if (!activeWorkspace?._id || !inputValue.trim() || !snippetDialogMode) {
      return;
    }

    setIsSavingSnippet(true);
    setSnippetMutationError(null);

    try {
      if (snippetDialogMode === "create") {
        const snippetId = await createSnippet({
          workspaceId: activeWorkspace._id,
          name: snippetName.trim(),
          content: inputValue,
          shortcut: snippetShortcut.trim() || undefined,
        });
        setLastInsertedSnippetId(snippetId);
      } else if (snippetDialogId) {
        await updateSnippet({
          id: snippetDialogId,
          name: snippetName.trim(),
          content: inputValue,
          shortcut: snippetShortcut.trim() || undefined,
        });
        setLastInsertedSnippetId(snippetDialogId);
      }

      toast.success("Snippet saved");
      closeSnippetDialog();
    } catch (error) {
      setSnippetMutationError(getErrorMessage(error, "Failed to save snippet from inbox."));
      setIsSavingSnippet(false);
    }
  };

  const lastInsertedSnippet =
    allSnippets?.find((snippet) => snippet._id === lastInsertedSnippetId) ?? null;

  const handleUploadAttachments = useCallback(
    async (files: File[]) => {
      if (!activeWorkspace?._id || !selectedConversationId || files.length === 0) {
        return;
      }

      const uploadConversationId = selectedConversationId;
      const uploadContextVersion = attachmentUploadContextVersionRef.current;
      const uploadRequestId = attachmentUploadRequestIdRef.current + 1;
      attachmentUploadRequestIdRef.current = uploadRequestId;
      setWorkflowError(null);
      setIsUploadingAttachments(true);
      try {
        const uploadedAttachments = await uploadSupportAttachments({
          files,
          currentCount: pendingAttachments.length,
          workspaceId: activeWorkspace._id,
          generateUploadUrl: generateSupportAttachmentUploadUrl,
          finalizeUpload: finalizeSupportAttachmentUpload,
        });
        if (
          selectedConversationIdRef.current !== uploadConversationId ||
          attachmentUploadContextVersionRef.current !== uploadContextVersion ||
          attachmentUploadRequestIdRef.current !== uploadRequestId
        ) {
          return;
        }
        setPendingAttachments((current) => [...current, ...uploadedAttachments]);
      } catch (error) {
        if (
          selectedConversationIdRef.current !== uploadConversationId ||
          attachmentUploadContextVersionRef.current !== uploadContextVersion ||
          attachmentUploadRequestIdRef.current !== uploadRequestId
        ) {
          return;
        }
        setWorkflowError(
          normalizeUnknownError(error, {
            fallbackMessage: "Failed to upload attachment.",
            nextAction: "Try again with a supported file.",
          }).message
        );
      } finally {
        if (attachmentUploadRequestIdRef.current === uploadRequestId) {
          setIsUploadingAttachments(false);
        }
      }
    },
    [
      activeWorkspace?._id,
      finalizeSupportAttachmentUpload,
      generateSupportAttachmentUploadUrl,
      pendingAttachments.length,
      selectedConversationId,
    ]
  );

  const handleRemovePendingAttachment = useCallback((attachmentId: Id<"supportAttachments">) => {
    setPendingAttachments((current) =>
      current.filter((attachment) => attachment.attachmentId !== attachmentId)
    );
  }, []);

  if (!user || !activeWorkspace) {
    return null;
  }

  return (
    <AppPageShell className="h-full !gap-0 !p-0" data-testid="inbox-responsive-shell">
      <InboxViewTabs view={view} onViewChange={handleViewChange} counts={statusCounts} />
      {view === "mentions" && !mentionsUnavailable ? (
        <MentionsBoundary onError={() => setMentionsUnavailable(true)} fallback={null}>
          <MentionedConversationsQuery
            workspaceId={activeWorkspace._id}
            enabled={view === "mentions"}
            onConversations={handleMentionedConversations}
          />
        </MentionsBoundary>
      ) : null}
      {view === "tickets" ? (
        <div className="min-h-0 flex-1">
          <TicketsWorkspace embedded />
        </div>
      ) : view === "mentions" && mentionsUnavailable ? (
        <MentionsEmptyState
          title="Mentions"
          description="Mentions could not be loaded. Try again in a moment."
        />
      ) : view === "mentions" &&
        mentionedConversations !== undefined &&
        mentionedConversations.length === 0 ? (
        <MentionsEmptyState title="Mentions" description={MENTIONS_EMPTY_DESCRIPTION} />
      ) : (
        <div
          className="grid flex-1 min-h-0 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] 2xl:grid-cols-[380px_minmax(0,1fr)]"
          data-testid={view === "mentions" ? "inbox-mentions-view" : "inbox-layout-grid"}
        >
          {showConversationListPane && (
            <InboxConversationListPane
              assigneeView={assigneeView}
              canInstallWidget={canInstallWidget}
              aiWorkflowFilter={aiWorkflowFilter}
              onAiWorkflowFilterChange={setAiWorkflowFilter}
              isConversationsLoading={isConversationsLoading}
              conversations={conversations as InboxConversation[] | undefined}
              selectedConversationId={selectedConversationId}
              readSyncConversationId={readSyncConversationId}
              onSelectConversation={(conversationId) => {
                const match = isSearching
                  ? conversations?.find((conversation) => conversation._id === conversationId)
                      ?.match
                  : null;
                setPendingJumpMessageId(match?.messageId ?? null);
                void handleSelectConversation(conversationId);
              }}
              getConversationIdentityLabel={getConversationIdentityLabel}
              searchBar={
                view === "mentions" ? undefined : (
                  <InboxSearchBar
                    text={search.text}
                    onTextChange={search.setText}
                    filters={search.filters}
                    onFiltersChange={search.setFilters}
                    onClear={search.clear}
                    members={members}
                    tags={search.tags}
                    currentUserId={user._id}
                    inputRef={searchInputRef}
                  />
                )
              }
              isSearching={isSearching}
              searchTerms={search.results?.terms ?? []}
              isSearchTruncated={search.results?.truncated ?? false}
              bulkBar={
                <InboxBulkActionBar
                  selectedCount={bulkSelection.selectedIds.length}
                  members={members}
                  tags={search.tags}
                  currentUserId={user._id}
                  isRunning={bulkActions.isRunning}
                  feedback={bulkActions.feedback}
                  onAction={handleBulkAction}
                  onClearSelection={bulkSelection.clear}
                  onDismissFeedback={bulkActions.clearFeedback}
                />
              }
              selection={bulkSelection.selection}
              selectAllState={bulkSelection.selectAllState}
              onToggleSelection={bulkSelection.toggle}
              onToggleSelectAll={bulkSelection.toggleAll}
            />
          )}

          {showThreadPane && (
            <ResponsivePrimaryRegion className="min-h-0" data-testid="inbox-thread-pane">
              <div className="h-full min-h-0 flex">
                <InboxThreadPane
                  quickConversations={isSearching ? undefined : quickConversations}
                  onSelectQuickConversation={(conversationId) => {
                    void handleSelectConversation(conversationId);
                  }}
                  isCompactViewport={isCompactViewport}
                  selectedConversationId={selectedConversationId}
                  selectedConversation={selectedConversation as InboxConversation | null}
                  messages={messages as InboxMessage[] | undefined}
                  notes={notes as InboxNote[] | undefined}
                  currentUserId={user._id}
                  composerMode={composerMode}
                  onComposerModeChange={setComposerMode}
                  onDeleteNote={handleDeleteNote}
                  workflowError={workflowError}
                  highlightedMessageId={highlightedMessageId}
                  inputValue={inputValue}
                  pendingAttachments={pendingAttachments}
                  isSending={isSending}
                  isUploadingAttachments={isUploadingAttachments}
                  isResolving={isResolving}
                  isConvertingTicket={isConvertingTicket}
                  linkedTicket={linkedTicket ?? null}
                  showKnowledgePicker={showKnowledgePicker}
                  knowledgeSearch={knowledgeSearch}
                  allSnippets={allSnippets as InboxSnippet[] | undefined}
                  knowledgeResults={knowledgeResults as InboxKnowledgeItem[] | undefined}
                  recentContent={recentContent as InboxKnowledgeItem[] | undefined}
                  activeCompactPanel={activeCompactPanel}
                  aiReviewPanelOpen={aiReviewPanelOpen}
                  suggestionsPanelOpen={suggestionsPanelOpen}
                  isSidecarEnabled={isSidecarEnabled}
                  suggestionsCount={suggestionsCount}
                  isSuggestionsCountLoading={isSuggestionsCountLoading}
                  canSaveDraftAsSnippet={inputValue.trim().length > 0}
                  canUpdateSnippetFromDraft={Boolean(
                    lastInsertedSnippet && inputValue.trim().length > 0
                  )}
                  lastInsertedSnippetName={lastInsertedSnippet?.name ?? null}
                  replyInputRef={replyInputRef}
                  members={members}
                  isAssigneePickerOpen={isAssigneePickerOpen}
                  isAssigning={isAssigning}
                  onAssigneePickerOpenChange={setIsAssigneePickerOpen}
                  onAssign={(agentId) => {
                    void handleAssign(agentId);
                  }}
                  onShowShortcuts={() => setIsShortcutsOverlayOpen(true)}
                  onDraftWithClaude={() => {
                    void handleDraftWithClaude();
                  }}
                  isDraftingWithClaude={isDraftingWithClaude}
                  onSnooze={(until, label) => {
                    void handleSnooze(until, label);
                  }}
                  onUnsnooze={() => {
                    void handleSnooze(null);
                  }}
                  isUpdatingStatus={isUpdatingStatus}
                  onBackToList={() => {
                    setSelectedConversationId(null);
                    resetCompactPanel();
                  }}
                  onResolveConversation={() => {
                    void handleResolveConversation();
                  }}
                  onConvertToTicket={openCreateTicketDialog}
                  onOpenVisitorProfile={() => {
                    if (selectedConversation?.visitorId) {
                      router.push(`/contacts/${selectedConversation.visitorId}`);
                    }
                  }}
                  onToggleAiReview={() => toggleAuxiliaryPanel("ai-review")}
                  onToggleSuggestions={() => toggleAuxiliaryPanel("suggestions")}
                  onInputChange={setInputValue}
                  onInputKeyDown={handleKeyDown}
                  mentionPicker={noteMentions.picker}
                  onSendMessage={submitComposer}
                  onUploadAttachments={(files) => {
                    void handleUploadAttachments(files);
                  }}
                  onRemovePendingAttachment={handleRemovePendingAttachment}
                  onKnowledgeSearchChange={setKnowledgeSearch}
                  onToggleKnowledgePicker={() => {
                    setShowKnowledgePicker((current) => !current);
                  }}
                  onCloseKnowledgePicker={() => setShowKnowledgePicker(false)}
                  onInsertKnowledgeContent={(item, action) => {
                    void handleInsertKnowledgeContent(item, action);
                  }}
                  onSaveDraftAsSnippet={openCreateSnippetDialog}
                  onUpdateSnippetFromDraft={openUpdateSnippetDialog}
                  getConversationIdentityLabel={getConversationIdentityLabel}
                  getHandoffReasonLabel={getHandoffReasonLabel}
                  visitorHistory={visitorHistory}
                  onSelectVisitorHistory={(conversationId) => {
                    void handleSelectConversation(conversationId);
                  }}
                  duplicateContacts={duplicateContacts ?? []}
                  canMergeContacts={canMergeContacts}
                  onMergeContact={handleMergeDuplicateContact}
                />
                {selectedConversationId && (
                  <AdaptiveSecondaryPanel
                    isCompact={true}
                    isOpen={aiReviewPanelOpen}
                    panelTestId="inbox-ai-review-panel"
                    closeLabel="Close AI review"
                    desktopContainerClassName="w-80 flex-shrink-0 border-l"
                    onOpenChange={(open) => {
                      if (!open) {
                        closeCompactPanel();
                      }
                    }}
                  >
                    <InboxAiReviewPanel
                      aiResponses={aiResponses as InboxAiResponse[] | undefined}
                      orderedAiResponses={orderedAiResponses as InboxAiResponse[] | undefined}
                      selectedConversation={selectedConversation as InboxConversation | null}
                      onOpenArticle={(articleId) => router.push(`/articles/${articleId}`)}
                      onJumpToMessage={jumpToMessage}
                      getHandoffReasonLabel={getHandoffReasonLabel}
                    />
                  </AdaptiveSecondaryPanel>
                )}
                {selectedConversationId && isSidecarEnabled && (
                  <AdaptiveSecondaryPanel
                    isCompact={isCompactViewport}
                    isOpen={suggestionsPanelOpen}
                    panelTestId="inbox-sidecar-container"
                    closeLabel="Close suggestions"
                    desktopMode="slideout"
                    desktopContainerClassName="w-full max-w-md"
                    onOpenChange={(open) => {
                      if (!open) {
                        closeCompactPanel();
                      }
                    }}
                  >
                    <SuggestionsPanel
                      conversationId={selectedConversationId}
                      workspaceId={activeWorkspace._id}
                      onSuggestionsUpdated={setSuggestionsCount}
                      onInsert={(content) =>
                        setInputValue((prev) => prev + (prev ? "\n\n" : "") + content)
                      }
                    />
                  </AdaptiveSecondaryPanel>
                )}
              </div>
            </ResponsivePrimaryRegion>
          )}
        </div>
      )}

      {isShortcutsOverlayOpen && (
        <InboxShortcutsOverlay
          shortcuts={INBOX_SHORTCUTS}
          modifierKeyLabel={modifierKeyLabel}
          onClose={() => setIsShortcutsOverlayOpen(false)}
        />
      )}

      <Dialog
        open={isCreateTicketDialogOpen}
        onOpenChange={(open) => {
          if (!isConvertingTicket) {
            setIsCreateTicketDialogOpen(open);
          }
        }}
      >
        <DialogContent data-testid="inbox-create-ticket-dialog">
          <DialogHeader>
            <DialogTitle>Create Ticket from Conversation</DialogTitle>
            <DialogDescription>
              Review the title and conversation context before creating the ticket.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {workflowError && <Alert variant="destructive">{workflowError}</Alert>}
            <div className="space-y-1.5">
              <label htmlFor="convert-ticket-subject" className="label-mono text-muted-foreground">
                Subject
              </label>
              <Input
                id="convert-ticket-subject"
                value={ticketDraftSubject}
                onChange={(event) => {
                  ticketDraftEditedRef.current = true;
                  setTicketDraftSubject(event.target.value);
                }}
                placeholder="Brief description of the issue"
                data-testid="convert-ticket-subject-input"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="convert-ticket-description"
                className="label-mono text-muted-foreground"
              >
                Description
              </label>
              <Textarea
                id="convert-ticket-description"
                value={ticketDraftDescription}
                onChange={(event) => {
                  ticketDraftEditedRef.current = true;
                  setTicketDraftDescription(event.target.value);
                }}
                placeholder="Conversation context..."
                className="min-h-[140px]"
                data-testid="convert-ticket-description-input"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="convert-ticket-priority" className="label-mono text-muted-foreground">
                Priority
              </label>
              <Select
                value={ticketDraftPriority}
                onValueChange={(value) => setTicketDraftPriority(value as TicketPriority)}
              >
                <SelectTrigger
                  id="convert-ticket-priority"
                  data-testid="convert-ticket-priority-select"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_PRIORITY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCreateTicketDialogOpen(false)}
              disabled={isConvertingTicket}
            >
              Cancel
            </Button>
            <Button
              variant="inverse"
              onClick={() => {
                void handleSubmitCreateTicketDialog();
              }}
              disabled={isConvertingTicket}
              data-testid="inbox-confirm-create-ticket-button"
            >
              {isConvertingTicket ? "Creating..." : "Create Ticket"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={snippetDialogMode !== null}
        onOpenChange={(open) => {
          if (!open) closeSnippetDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {snippetDialogMode === "update" ? "Update snippet" : "Save draft as snippet"}
            </DialogTitle>
            <DialogDescription>
              Snippets stay available in the inbox knowledge picker and slash shortcuts.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="snippet-name" className="label-mono text-muted-foreground">
                Name
              </label>
              <Input
                id="snippet-name"
                value={snippetName}
                onChange={(event) => setSnippetName(event.target.value)}
                placeholder="Billing follow-up"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="snippet-shortcut" className="label-mono text-muted-foreground">
                Shortcut (optional)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">/</span>
                <Input
                  id="snippet-shortcut"
                  value={snippetShortcut}
                  onChange={(event) =>
                    setSnippetShortcut(event.target.value.replace(/[^a-z0-9-]/gi, "").toLowerCase())
                  }
                  className="font-mono"
                  placeholder="billing-followup"
                />
              </div>
            </div>

            {snippetMutationError && <Alert variant="destructive">{snippetMutationError}</Alert>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeSnippetDialog} disabled={isSavingSnippet}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                void handleSubmitSnippetDialog();
              }}
              disabled={isSavingSnippet || !snippetName.trim() || !inputValue.trim()}
            >
              {isSavingSnippet
                ? snippetDialogMode === "create"
                  ? "Saving..."
                  : "Updating..."
                : snippetDialogMode === "create"
                  ? "Save Snippet"
                  : "Update Snippet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppPageShell>
  );
}

export default function InboxPage(): React.JSX.Element {
  return (
    <AppLayout>
      <InboxContent />
    </AppLayout>
  );
}
