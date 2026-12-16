"use client";

import { useEffect, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import type { SupportAttachmentFinalizeResult } from "@answel/web-shared";
import {
  useWebAction,
  useWebMutation,
  useWebQuery,
  webActionRef,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";
import type {
  InboxAiResponse,
  InboxAiWorkflowFilter,
  InboxAssigneeView,
  InboxConversation,
  InboxKnowledgeItem,
  InboxLinkedTicket,
  InboxMessage,
  InboxNote,
  InboxSnippet,
  InboxWorkspaceMember,
} from "../inboxRenderTypes";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type ConversationArgs = {
  conversationId: Id<"conversations">;
};

type ConversationsForInboxArgs = {
  workspaceId: Id<"workspaces">;
  aiWorkflowState?: Exclude<InboxAiWorkflowFilter, "all">;
  assignee?: "me" | "unassigned";
};

type AssignConversationArgs = {
  id: Id<"conversations">;
  agentId: Id<"users"> | null;
};

type AiSettingsRecord = {
  suggestionsEnabled?: boolean;
} | null;

type InboxConversationsResult = {
  conversations: InboxConversation[];
};

type SendMessageArgs = {
  conversationId: Id<"conversations">;
  senderId: Id<"users">;
  senderType: "agent";
  content: string;
  attachmentIds?: Id<"supportAttachments">[];
};

type AddNoteArgs = {
  conversationId: Id<"conversations">;
  content: string;
  mentionedUserIds?: Id<"users">[];
};

type RemoveNoteArgs = {
  id: Id<"conversationNotes">;
};

type SupportAttachmentUploadArgs = {
  workspaceId: Id<"workspaces">;
};

type FinalizeSupportAttachmentUploadArgs = SupportAttachmentUploadArgs & {
  storageId: Id<"_storage">;
  fileName?: string;
};

type MarkConversationReadArgs = {
  id: Id<"conversations">;
  readerType: "agent";
};

type UpdateConversationStatusArgs = {
  id: Id<"conversations">;
  status: "open" | "closed" | "snoozed";
  snoozedUntil?: number;
};

type ConvertConversationToTicketArgs = {
  conversationId: Id<"conversations">;
  subject?: string;
  description?: string;
  priority?: "low" | "normal" | "high" | "urgent";
};

type SuggestionsForConversationArgs = {
  conversationId: Id<"conversations">;
  limit: number;
};

type CreateSnippetArgs = {
  workspaceId: Id<"workspaces">;
  name: string;
  content: string;
  shortcut?: string;
};

type UpdateSnippetArgs = {
  id: Id<"snippets">;
  name: string;
  content: string;
  shortcut?: string;
};

type RunAiDraftArgs = {
  workspaceId: Id<"workspaces">;
  message: string;
  mode: "support";
  history?: Array<{ role: "user" | "assistant"; content: string }>;
};

/** What the inbox needs from a read-only AI test run: the draft text, or why there is none. */
export type InboxAiDraftResult = {
  answer: string;
  diagnostic: { code: string; message: string } | null;
};

type KnowledgeSearchArgs = {
  workspaceId: Id<"workspaces">;
  query: string;
  limit: number;
};

type RecentlyUsedKnowledgeArgs = {
  userId: Id<"users">;
  workspaceId: Id<"workspaces">;
  limit: number;
};

type TrackKnowledgeAccessArgs = {
  userId: Id<"users">;
  workspaceId: Id<"workspaces">;
  contentType: InboxKnowledgeItem["type"];
  contentId: string;
};

const INBOX_CONVERSATIONS_QUERY_REF = webQueryRef<
  ConversationsForInboxArgs,
  InboxConversationsResult
>("conversations:listForInbox");
const AI_SETTINGS_QUERY_REF = webQueryRef<WorkspaceArgs, AiSettingsRecord>("aiAgent:getSettings");
const MESSAGES_LIST_QUERY_REF = webQueryRef<ConversationArgs, InboxMessage[]>("messages:list");
const AI_CONVERSATION_RESPONSES_QUERY_REF = webQueryRef<ConversationArgs, InboxAiResponse[]>(
  "aiAgent:getConversationResponses"
);
const SEND_MESSAGE_REF = webMutationRef<SendMessageArgs, unknown>("messages:send");
const NOTES_LIST_QUERY_REF = webQueryRef<ConversationArgs, InboxNote[]>("conversationNotes:list");
const ADD_NOTE_REF = webMutationRef<AddNoteArgs, Id<"conversationNotes">>("conversationNotes:add");
const REMOVE_NOTE_REF = webMutationRef<RemoveNoteArgs, null>("conversationNotes:remove");
const GENERATE_SUPPORT_ATTACHMENT_UPLOAD_URL_REF = webMutationRef<
  SupportAttachmentUploadArgs,
  string
>("supportAttachments:generateUploadUrl");
const FINALIZE_SUPPORT_ATTACHMENT_UPLOAD_REF = webMutationRef<
  FinalizeSupportAttachmentUploadArgs,
  SupportAttachmentFinalizeResult<Id<"supportAttachments">>
>("supportAttachments:finalizeUpload");
const MARK_CONVERSATION_READ_REF = webMutationRef<MarkConversationReadArgs, unknown>(
  "conversations:markAsRead"
);
const UPDATE_CONVERSATION_STATUS_REF = webMutationRef<UpdateConversationStatusArgs, unknown>(
  "conversations:updateStatus"
);
const CONVERT_CONVERSATION_TO_TICKET_REF = webMutationRef<
  ConvertConversationToTicketArgs,
  Id<"tickets">
>("tickets:convertFromConversation");
const TICKET_BY_CONVERSATION_QUERY_REF = webQueryRef<ConversationArgs, InboxLinkedTicket | null>(
  "tickets:getByConversation"
);
const GET_SUGGESTIONS_FOR_CONVERSATION_REF = webActionRef<
  SuggestionsForConversationArgs,
  Array<{ id: string }>
>("suggestions:getForConversation");
const CREATE_SNIPPET_REF = webMutationRef<CreateSnippetArgs, Id<"snippets">>("snippets:create");
const UPDATE_SNIPPET_REF = webMutationRef<UpdateSnippetArgs, unknown>("snippets:update");
const SNIPPETS_LIST_QUERY_REF = webQueryRef<WorkspaceArgs, InboxSnippet[]>("snippets:list");
// Support mode only reads knowledge and writes a draft: it never sends or stores a message
const RUN_AI_DRAFT_REF = webActionRef<RunAiDraftArgs, InboxAiDraftResult>(
  "aiAgentActions:runPlaygroundTest"
);
const KNOWLEDGE_SEARCH_ACTION_REF = webActionRef<KnowledgeSearchArgs, InboxKnowledgeItem[]>(
  "knowledge:searchWithEmbeddings"
);
const RECENTLY_USED_KNOWLEDGE_QUERY_REF = webQueryRef<
  RecentlyUsedKnowledgeArgs,
  InboxKnowledgeItem[]
>("knowledge:getRecentlyUsed");
const TRACK_KNOWLEDGE_ACCESS_REF = webMutationRef<TrackKnowledgeAccessArgs, null>(
  "knowledge:trackAccess"
);
const ASSIGN_CONVERSATION_REF = webMutationRef<AssignConversationArgs, null>(
  "conversations:assign"
);
const WORKSPACE_MEMBERS_QUERY_REF = webQueryRef<WorkspaceArgs, InboxWorkspaceMember[]>(
  "workspaceMembers:listByWorkspace"
);

type MentionedConversationsArgs = {
  workspaceId: Id<"workspaces">;
  limit?: number;
};

type MentionedConversationsResult = {
  conversations: InboxConversation[];
  nextCursor?: string | null;
};

const MENTIONED_CONVERSATIONS_QUERY_REF = webQueryRef<
  MentionedConversationsArgs,
  MentionedConversationsResult
>("conversationNotes:listMentionedForCurrentUser");

/**
 * Conversations where the current member was @mentioned in an internal note.
 * Skips the query unless the Mentions view is open and a workspace is selected.
 * The server returns `{ conversations }`, same row shape as the inbox list.
 */
export function useMentionedConversationsConvex(
  workspaceId: Id<"workspaces"> | null | undefined,
  enabled: boolean
): InboxConversation[] | undefined {
  const result = useWebQuery(
    MENTIONED_CONVERSATIONS_QUERY_REF,
    enabled && workspaceId ? { workspaceId, limit: 50 } : "skip"
  );
  return result?.conversations;
}

type UseInboxConvexOptions = {
  workspaceId?: Id<"workspaces"> | null;
  userId?: Id<"users"> | null;
  selectedConversationId: Id<"conversations"> | null;
  aiWorkflowFilter: InboxAiWorkflowFilter;
  assigneeView: InboxAssigneeView;
  knowledgeSearch: string;
};

export function useInboxConvex({
  workspaceId,
  userId,
  selectedConversationId,
  aiWorkflowFilter,
  assigneeView,
  knowledgeSearch,
}: UseInboxConvexOptions) {
  const inboxQueryArgs = workspaceId
    ? {
        workspaceId,
        ...(aiWorkflowFilter === "all" ? {} : { aiWorkflowState: aiWorkflowFilter }),
        ...(assigneeView === "mine"
          ? { assignee: "me" as const }
          : assigneeView === "unassigned"
            ? { assignee: "unassigned" as const }
            : {}),
      }
    : "skip";

  const searchKnowledge = useWebAction(KNOWLEDGE_SEARCH_ACTION_REF);
  const [knowledgeResults, setKnowledgeResults] = useState<InboxKnowledgeItem[] | undefined>(
    undefined
  );

  useEffect(() => {
    if (!workspaceId || knowledgeSearch.trim().length < 1) {
      setKnowledgeResults(undefined);
      return;
    }

    let cancelled = false;
    const timeoutId = setTimeout(() => {
      searchKnowledge({ workspaceId, query: knowledgeSearch, limit: 20 })
        .then((results) => {
          if (!cancelled) {
            setKnowledgeResults(results);
          }
        })
        .catch((error) => {
          console.error("Knowledge search failed:", error);
          if (!cancelled) {
            setKnowledgeResults(undefined);
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [workspaceId, knowledgeSearch, searchKnowledge]);

  return {
    addNote: useWebMutation(ADD_NOTE_REF),
    aiResponses: useWebQuery(
      AI_CONVERSATION_RESPONSES_QUERY_REF,
      selectedConversationId ? { conversationId: selectedConversationId } : "skip"
    ),
    aiSettings: useWebQuery(AI_SETTINGS_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    allSnippets: useWebQuery(SNIPPETS_LIST_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    assignConversation: useWebMutation(ASSIGN_CONVERSATION_REF),
    conversationsData: useWebQuery(INBOX_CONVERSATIONS_QUERY_REF, inboxQueryArgs),
    createSnippet: useWebMutation(CREATE_SNIPPET_REF),
    convertToTicket: useWebMutation(CONVERT_CONVERSATION_TO_TICKET_REF),
    finalizeSupportAttachmentUpload: useWebMutation(FINALIZE_SUPPORT_ATTACHMENT_UPLOAD_REF),
    generateSupportAttachmentUploadUrl: useWebMutation(GENERATE_SUPPORT_ATTACHMENT_UPLOAD_URL_REF),
    getSuggestionsForConversation: useWebAction(GET_SUGGESTIONS_FOR_CONVERSATION_REF),
    knowledgeResults,
    linkedTicket: useWebQuery(
      TICKET_BY_CONVERSATION_QUERY_REF,
      selectedConversationId ? { conversationId: selectedConversationId } : "skip"
    ),
    markAsRead: useWebMutation(MARK_CONVERSATION_READ_REF),
    members: useWebQuery(WORKSPACE_MEMBERS_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    messages: useWebQuery(
      MESSAGES_LIST_QUERY_REF,
      selectedConversationId ? { conversationId: selectedConversationId } : "skip"
    ),
    notes: useWebQuery(
      NOTES_LIST_QUERY_REF,
      selectedConversationId ? { conversationId: selectedConversationId } : "skip"
    ),
    recentContent: useWebQuery(
      RECENTLY_USED_KNOWLEDGE_QUERY_REF,
      workspaceId && userId ? { userId, workspaceId, limit: 5 } : "skip"
    ),
    removeNote: useWebMutation(REMOVE_NOTE_REF),
    runAiDraft: useWebAction(RUN_AI_DRAFT_REF),
    sendMessage: useWebMutation(SEND_MESSAGE_REF),
    trackAccess: useWebMutation(TRACK_KNOWLEDGE_ACCESS_REF),
    updateSnippet: useWebMutation(UPDATE_SNIPPET_REF),
    updateStatus: useWebMutation(UPDATE_CONVERSATION_STATUS_REF),
  };
}
