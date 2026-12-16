import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import {
  mutation,
  query,
  internalQuery,
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { getWorkspaceMembership, requirePermission } from "./permissions";
import { authAction, authMutation, authQuery } from "./lib/authWrappers";
import {
  DEFAULT_CONTENT_EMBEDDING_MODEL,
  hasLegacyContentEmbeddingSetting,
  resolveContentEmbeddingModel,
} from "./lib/embeddingModels";
import { AI_RESPONSE_MODEL, AI_RESPONSE_PROVIDER } from "./lib/aiProviders";
import { getShallowRunAfter, routeEventRef } from "./notifications/functionRefs";
import { resolveVisitorFromSession } from "./widgetSessions";
import { filterVisitorSources } from "./lib/aiResponseSources";
import { createError } from "./utils/errors";
import { isProspect, loadVisitorAgentSettings } from "./visitorAgent";
import {
  emitConversationEvent,
  emitConversationStatusChanged,
  emitMessageEvent,
} from "./webhooks/emit";
import {
  DEFAULT_HANDOFF_MESSAGE,
  DEFAULT_WIDGET_LANGUAGE,
  defaultHandoffMessage,
  isDefaultHandoffMessage,
  toWidgetLanguage,
  type WidgetLanguage,
} from "@answel/types";
import {
  getOutgoingTranslation,
  scheduleOutgoingTranslation,
  upsertMessageTranslationIndex,
} from "./translation";

const knowledgeSourceValidator = v.union(
  v.literal("articles"),
  v.literal("internalArticles"),
  v.literal("snippets")
);

type KnowledgeSource = "articles" | "internalArticles" | "snippets";

type RuntimeKnowledgeResult = {
  id: string;
  type: "article" | "internalArticle" | "snippet";
  title: string;
  content: string;
  relevanceScore: number;
};

type StoredAIResponse = Doc<"aiResponses">;
type StoredAIResponseSource = StoredAIResponse["sources"][number];
type StoredAIResponseWithMessage = StoredAIResponse & {
  messageId: Id<"messages">;
};

type ConversationResponse = Omit<StoredAIResponse, "messageId"> & {
  messageId: Id<"messages">;
  deliveredResponseContext: {
    response: string;
    sources: StoredAIResponseSource[];
    confidence: number | null;
  };
  generatedResponseContext:
    | {
        response: string;
        sources: StoredAIResponseSource[];
        confidence: number;
      }
    | null;
};

export type AiResponseLogFilter = "all" | "answered" | "handoff" | "negative";

export type AiResponseLogItem = {
  _id: Id<"aiResponses">;
  conversationId: Id<"conversations">;
  messageId: Id<"messages"> | null;
  createdAt: number;
  query: string;
  response: string;
  confidence: number;
  handoffTriggered: boolean;
  handoffReason: string | null;
  feedback: "helpful" | "not_helpful" | null;
  model: string;
  sources: Array<{
    id: string;
    type: string;
    title: string;
    relevanceScore: number | null;
    url?: string;
  }>;
  latencyMs: number | null;
};

const AI_RESPONSE_LOG_MAX_LIMIT = 100;
const AI_RESPONSE_LOG_SCAN_CAP = 200;

export function clampAiResponseLogLimit(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? 50, 1), AI_RESPONSE_LOG_MAX_LIMIT);
}

export function matchesAiResponseLogFilter(
  response: { handedOff: boolean; feedback?: "helpful" | "not_helpful" | null },
  filter: AiResponseLogFilter
): boolean {
  switch (filter) {
    case "answered":
      return !response.handedOff;
    case "handoff":
      return response.handedOff;
    case "negative":
      return response.feedback === "not_helpful";
    case "all":
      return true;
  }
}

export function toAiResponseLogItem(response: {
  _id: Id<"aiResponses">;
  conversationId: Id<"conversations">;
  messageId?: Id<"messages">;
  createdAt: number;
  query: string;
  response: string;
  confidence: number;
  handedOff: boolean;
  handoffReason?: string;
  feedback?: "helpful" | "not_helpful";
  model: string;
  sources: Array<{ id: string; type: string; title: string; url?: string }>;
  generationTimeMs?: number;
}): AiResponseLogItem {
  return {
    _id: response._id,
    conversationId: response.conversationId,
    messageId: response.messageId ?? null,
    createdAt: response.createdAt,
    query: response.query,
    response: response.response,
    confidence: response.confidence,
    handoffTriggered: response.handedOff,
    handoffReason: response.handoffReason ?? null,
    feedback: response.feedback ?? null,
    model: response.model,
    sources: response.sources.map((source) => ({
      id: source.id,
      type: source.type,
      title: source.title,
      // Relevance is computed at retrieval time and is not stored on aiResponses.
      relevanceScore: null,
      ...(source.url ? { url: source.url } : {}),
    })),
    latencyMs: response.generationTimeMs ?? null,
  };
}

type GetRelevantKnowledgeForRuntimeActionArgs = {
  workspaceId: Id<"workspaces">;
  query: string;
  knowledgeSources?: KnowledgeSource[];
  limit?: number;
};

type InternalActionRef<Args extends Record<string, unknown>, Return = unknown> = FunctionReference<
  "action",
  "internal",
  Args,
  Return
>;

function getShallowRunAction(ctx: { runAction: unknown }) {
  return ctx.runAction as <Args extends Record<string, unknown>, Return>(
    actionRef: InternalActionRef<Args, Return>,
    actionArgs: Args
  ) => Promise<Return>;
}

const GET_RELEVANT_KNOWLEDGE_FOR_RUNTIME_ACTION_REF = makeFunctionReference<
  "action",
  GetRelevantKnowledgeForRuntimeActionArgs,
  RuntimeKnowledgeResult[]
>("aiAgentActionsKnowledge:getRelevantKnowledgeForRuntimeAction") as unknown as InternalActionRef<
  GetRelevantKnowledgeForRuntimeActionArgs,
  RuntimeKnowledgeResult[]
>;

type ReindexWorkspaceEmbeddingsArgs = {
  settingsId: Id<"aiAgentSettings">;
  workspaceId: Id<"workspaces">;
  stage: "articles";
  cursor: null;
};

const REINDEX_WORKSPACE_EMBEDDINGS_REF = makeFunctionReference<
  "action",
  ReindexWorkspaceEmbeddingsArgs,
  null
>("migrations/normalizeEmbeddingModel:reindexWorkspaceBatch") as unknown as InternalActionRef<
  ReindexWorkspaceEmbeddingsArgs,
  null
>;

const aiResponseSourceValidator = v.object({
  type: v.string(),
  id: v.string(),
  title: v.string(),
  articleId: v.optional(v.string()),
  url: v.optional(v.string()),
});

// Every workspace uses the same model: answel supplies the key and bills per reply.
const AI_MODEL_ID = `${AI_RESPONSE_PROVIDER}/${AI_RESPONSE_MODEL}`;

const DEFAULT_AI_SETTINGS = {
  enabled: false,
  knowledgeSources: ["articles"] as KnowledgeSource[],
  confidenceThreshold: 0.6,
  personality: null,
  handoffMessage: DEFAULT_HANDOFF_MESSAGE.en,
  workingHours: null,
  model: AI_MODEL_ID,
  suggestionsEnabled: false,
  translationEnabled: true,
  teamLanguage: DEFAULT_WIDGET_LANGUAGE as string,
  embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
  lastConfigError: null,
};

function withAISettingDefaults(settings: Doc<"aiAgentSettings"> | null): {
  _id?: Id<"aiAgentSettings">;
  _creationTime?: number;
  workspaceId?: Id<"workspaces">;
  enabled: boolean;
  knowledgeSources: KnowledgeSource[];
  confidenceThreshold: number;
  personality: string | null;
  handoffMessage: string;
  workingHours: { start: string; end: string; timezone: string } | null;
  model: string;
  suggestionsEnabled: boolean;
  translationEnabled: boolean;
  teamLanguage: string;
  embeddingModel: string;
  lastConfigError: {
    code: string;
    message: string;
    provider?: string;
    model?: string;
    detectedAt: number;
  } | null;
  createdAt?: number;
  updatedAt?: number;
} {
  if (!settings) {
    return DEFAULT_AI_SETTINGS;
  }

  return {
    ...settings,
    model: AI_MODEL_ID,
    knowledgeSources: settings.knowledgeSources as KnowledgeSource[],
    personality: settings.personality ?? null,
    handoffMessage: settings.handoffMessage ?? DEFAULT_AI_SETTINGS.handoffMessage,
    workingHours: settings.workingHours ?? null,
    suggestionsEnabled: settings.suggestionsEnabled ?? false,
    translationEnabled: settings.translationEnabled ?? true,
    teamLanguage: toWidgetLanguage(settings.teamLanguage) ?? DEFAULT_WIDGET_LANGUAGE,
    embeddingModel: resolveContentEmbeddingModel(
      settings.embeddingModel ?? DEFAULT_AI_SETTINGS.embeddingModel
    ),
    lastConfigError: settings.lastConfigError ?? null,
  };
}

async function getWorkspaceAISettings(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">
): Promise<Doc<"aiAgentSettings"> | null> {
  return await ctx.db
    .query("aiAgentSettings")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .first();
}

async function resolveConversationAccess(
  ctx: QueryCtx | MutationCtx,
  args: {
    conversationId: Id<"conversations">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  }
): Promise<{ conversation: Doc<"conversations">; viewer: "team" | "visitor" }> {
  const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
  if (!conversation) {
    throw createError("NOT_FOUND", "Conversation not found");
  }

  const authUser = await getAuthenticatedUserFromSession(ctx);
  if (authUser) {
    await requirePermission(ctx, authUser._id, conversation.workspaceId, "conversations.read");
    return { conversation, viewer: "team" };
  }

  const resolved = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: conversation.workspaceId,
  });
  if (args.visitorId && args.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized");
  }
  if (!conversation.visitorId || conversation.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized");
  }

  return { conversation, viewer: "visitor" };
}

async function requireConversationAccess(
  ctx: QueryCtx | MutationCtx,
  args: {
    conversationId: Id<"conversations">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  }
): Promise<Doc<"conversations">> {
  return (await resolveConversationAccess(ctx, args)).conversation;
}

// Get AI Agent settings for a workspace
export const getSettings = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    // Require workspace membership
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return DEFAULT_AI_SETTINGS;
    }

    const membership = await getWorkspaceMembership(ctx, user._id, args.workspaceId);
    if (!membership) {
      return DEFAULT_AI_SETTINGS;
    }

    const settings = await getWorkspaceAISettings(ctx, args.workspaceId);
    return withAISettingDefaults(settings);
  },
});

// Public AI settings for widget/runtime use (no workspace membership required)
export const getPublicSettings = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const settings = await getWorkspaceAISettings(ctx, args.workspaceId);
    const normalized = withAISettingDefaults(settings);

    return {
      enabled: normalized.enabled,
      knowledgeSources: normalized.knowledgeSources,
      confidenceThreshold: normalized.confidenceThreshold,
      personality: normalized.personality,
      handoffMessage: normalized.handoffMessage,
      workingHours: normalized.workingHours,
      model: normalized.model,
      suggestionsEnabled: normalized.suggestionsEnabled,
      embeddingModel: normalized.embeddingModel,
    };
  },
});

export const getRuntimeSettingsForWorkspace = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const settings = await getWorkspaceAISettings(ctx, args.workspaceId);
    const visitorAgent = await loadVisitorAgentSettings(ctx, args.workspaceId);
    const workspace = await ctx.db.get(args.workspaceId);
    return {
      ...withAISettingDefaults(settings),
      // Agent for prospects (#18): its settings, used when the visitor is not identified
      visitorAgent: visitorAgent.enabled
        ? {
            enabled: true,
            instructions: visitorAgent.instructions,
            leadCaptureEnabled: visitorAgent.leadCaptureEnabled,
            hasBookingUrl: visitorAgent.bookingUrl !== null,
            workspaceName: workspace?.name ?? null,
          }
        : null,
    };
  },
});

// Update AI Agent settings
export const updateSettings = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    enabled: v.optional(v.boolean()),
    knowledgeSources: v.optional(v.array(knowledgeSourceValidator)),
    confidenceThreshold: v.optional(v.number()),
    personality: v.optional(v.string()),
    handoffMessage: v.optional(v.string()),
    workingHours: v.optional(
      v.union(
        v.null(),
        v.object({
          start: v.string(),
          end: v.string(),
          timezone: v.string(),
        })
      )
    ),
    model: v.optional(v.string()),
    suggestionsEnabled: v.optional(v.boolean()),
    translationEnabled: v.optional(v.boolean()),
    teamLanguage: v.optional(v.string()),
    embeddingModel: v.optional(v.string()),
  },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<Id<"aiAgentSettings">> => {
    const now = Date.now();
    // The team language is one of the widget languages (#69)
    if (args.teamLanguage !== undefined && toWidgetLanguage(args.teamLanguage) !== args.teamLanguage) {
      throw createError("INVALID_INPUT", "Unsupported team language");
    }

    const existing = await ctx.db
      .query("aiAgentSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    if (existing) {
      const updates: Record<string, unknown> = {
        updatedAt: now,
        lastConfigError: undefined,
      };
      if (args.enabled !== undefined) updates.enabled = args.enabled;
      if (args.knowledgeSources !== undefined) updates.knowledgeSources = args.knowledgeSources;
      if (args.confidenceThreshold !== undefined)
        updates.confidenceThreshold = args.confidenceThreshold;
      if (args.personality !== undefined) updates.personality = args.personality;
      if (args.handoffMessage !== undefined) updates.handoffMessage = args.handoffMessage;
      if (args.workingHours !== undefined) updates.workingHours = args.workingHours ?? undefined;
      // `model` is accepted for older clients and ignored: the model is fixed.
      updates.model = AI_MODEL_ID;
      if (args.suggestionsEnabled !== undefined)
        updates.suggestionsEnabled = args.suggestionsEnabled;
      if (args.translationEnabled !== undefined)
        updates.translationEnabled = args.translationEnabled;
      if (args.teamLanguage !== undefined) updates.teamLanguage = args.teamLanguage;
      if (hasLegacyContentEmbeddingSetting(existing.embeddingModel)) {
        // Keep the legacy value until re-indexing finishes so retries and the migration still
        // see that this workspace needs re-indexing with text-embedding-3-small (#310).
        const runAfter = getShallowRunAfter(ctx);
        await runAfter(0, REINDEX_WORKSPACE_EMBEDDINGS_REF, {
          settingsId: existing._id,
          workspaceId: args.workspaceId,
          stage: "articles",
          cursor: null,
        });
      } else {
        // `embeddingModel` is accepted for older clients and ignored: the model is fixed (#310).
        updates.embeddingModel = DEFAULT_CONTENT_EMBEDDING_MODEL;
      }

      await ctx.db.patch(existing._id, updates);
      return existing._id;
    }

    // Create new settings
    return await ctx.db.insert("aiAgentSettings", {
      workspaceId: args.workspaceId,
      enabled: args.enabled ?? false,
      knowledgeSources: args.knowledgeSources ?? ["articles"],
      confidenceThreshold: args.confidenceThreshold ?? 0.6,
      personality: args.personality,
      handoffMessage: args.handoffMessage,
      workingHours: args.workingHours ?? undefined,
      model: AI_MODEL_ID,
      suggestionsEnabled: args.suggestionsEnabled ?? false,
      translationEnabled: args.translationEnabled,
      teamLanguage: args.teamLanguage,
      embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const recordRuntimeDiagnostic = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    code: v.string(),
    message: v.string(),
    provider: v.optional(v.string()),
    model: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await getWorkspaceAISettings(ctx, args.workspaceId);

    const diagnostic = {
      code: args.code,
      message: args.message,
      provider: args.provider,
      model: args.model,
      detectedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, {
        lastConfigError: diagnostic,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("aiAgentSettings", {
      workspaceId: args.workspaceId,
      enabled: false,
      knowledgeSources: ["articles"],
      confidenceThreshold: 0.6,
      personality: undefined,
      handoffMessage: DEFAULT_HANDOFF_MESSAGE.en,
      workingHours: undefined,
      model: AI_MODEL_ID,
      suggestionsEnabled: false,
      embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
      lastConfigError: diagnostic,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const clearRuntimeDiagnostic = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const existing = await getWorkspaceAISettings(ctx, args.workspaceId);
    if (!existing) {
      return null;
    }
    await ctx.db.patch(existing._id, {
      lastConfigError: undefined,
      updatedAt: Date.now(),
    });
    return existing._id;
  },
});

// Get relevant knowledge for a query
export const getRelevantKnowledge = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    knowledgeSources: v.optional(v.array(knowledgeSourceValidator)),
    limit: v.optional(v.number()),
  },
  permission: "articles.read",
  handler: async (ctx, args): Promise<RuntimeKnowledgeResult[]> => {
    if (!args.query.trim()) {
      return [];
    }
    const runAction = getShallowRunAction(ctx);
    const limit = Math.max(1, Math.min(args.limit ?? 5, 20));
    return await runAction(GET_RELEVANT_KNOWLEDGE_FOR_RUNTIME_ACTION_REF, {
      workspaceId: args.workspaceId,
      query: args.query,
      knowledgeSources: args.knowledgeSources,
      limit,
    });
  },
});

export const getRelevantKnowledgeForRuntime = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    knowledgeSources: v.optional(v.array(knowledgeSourceValidator)),
    limit: v.optional(v.number()),
  },
  handler: async (): Promise<RuntimeKnowledgeResult[]> => {
    return [];
  },
});

// Store an AI response
export const storeResponse = mutation({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    messageId: v.id("messages"),
    query: v.string(),
    response: v.string(),
    generatedCandidateResponse: v.optional(v.string()),
    generatedCandidateSources: v.optional(v.array(aiResponseSourceValidator)),
    generatedCandidateConfidence: v.optional(v.number()),
    sources: v.array(aiResponseSourceValidator),
    confidence: v.number(),
    handedOff: v.boolean(),
    handoffReason: v.optional(v.string()),
    generationTimeMs: v.number(),
    tokensUsed: v.optional(v.number()),
    model: v.string(),
    provider: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"aiResponses">> => {
    const conversation = await requireConversationAccess(ctx, {
      conversationId: args.conversationId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const responseId = await ctx.db.insert("aiResponses", {
      conversationId: args.conversationId,
      messageId: args.messageId,
      query: args.query,
      response: args.response,
      generatedCandidateResponse: args.generatedCandidateResponse,
      generatedCandidateSources: args.generatedCandidateSources,
      generatedCandidateConfidence: args.generatedCandidateConfidence,
      sources: args.sources,
      confidence: args.confidence,
      handedOff: args.handedOff,
      handoffReason: args.handoffReason,
      generationTimeMs: args.generationTimeMs,
      tokensUsed: args.tokensUsed,
      model: args.model,
      provider: args.provider,
      createdAt: Date.now(),
    });

    await ctx.db.patch(args.conversationId, {
      aiWorkflowState: args.handedOff ? "handoff" : "ai_handled",
      aiHandoffReason: args.handedOff ? args.handoffReason : undefined,
      aiLastConfidence: args.confidence,
      aiLastResponseAt: Date.now(),
      updatedAt: Date.now(),
    });
    // Usually announced by handoffToHuman already; this covers a handoff without it
    if (args.handedOff && conversation.aiWorkflowState !== "handoff") {
      await emitConversationEvent(ctx, "conversation.ai_handoff", args.conversationId);
    }

    return responseId;
  },
});

// Submit feedback for an AI response
export const submitFeedback = mutation({
  args: {
    responseId: v.id("aiResponses"),
    feedback: v.union(v.literal("helpful"), v.literal("not_helpful")),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<void> => {
    const response = await ctx.db.get(args.responseId);
    if (!response) {
      throw createError("NOT_FOUND", "AI response not found");
    }

    await requireConversationAccess(ctx, {
      conversationId: response.conversationId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    // A handoff message is not an answer of the AI: nothing to rate (#304)
    if (response.handedOff) {
      throw createError("INVALID_INPUT", "A handoff message cannot be rated");
    }

    await ctx.db.patch(args.responseId, { feedback: args.feedback });
  },
});

// Get AI responses for a conversation
export const getConversationResponses = query({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<ConversationResponse[]> => {
    const { viewer } = await resolveConversationAccess(ctx, {
      conversationId: args.conversationId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const responses = await ctx.db
      .query("aiResponses")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .collect();

    return responses
      .filter(
        (response): response is StoredAIResponseWithMessage => response.messageId !== undefined
      )
      .map((response) => {
        if (viewer === "visitor") {
          // The visitor only sees what was delivered to them, with public sources only (#288):
          // the answer the AI generated before a handoff and its sources stay with the team.
          const delivered = { ...response };
          delete delivered.generatedCandidateResponse;
          delete delivered.generatedCandidateSources;
          delete delivered.generatedCandidateConfidence;
          const sources = filterVisitorSources(response.sources);
          return {
            ...delivered,
            sources,
            deliveredResponseContext: {
              response: response.response,
              sources,
              confidence: response.handedOff ? null : response.confidence,
            },
            generatedResponseContext: null,
          };
        }
        return {
          ...response,
          deliveredResponseContext: {
            response: response.response,
            sources: response.sources,
            confidence: response.handedOff ? null : response.confidence,
          },
          generatedResponseContext:
            response.generatedCandidateResponse === undefined
              ? null
              : {
                  response: response.generatedCandidateResponse,
                  sources: response.generatedCandidateSources ?? [],
                  confidence: response.generatedCandidateConfidence ?? response.confidence,
                },
        };
      });
  },
});

export const authorizeConversationAccess = internalQuery({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const conversation = await requireConversationAccess(ctx, {
      conversationId: args.conversationId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const hasHumanAgentResponse = (
      await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
        .collect()
    ).some((message) => message.senderType === "agent" || message.senderType === "user");

    const visitor = conversation.visitorId ? await ctx.db.get(conversation.visitorId) : null;

    return {
      conversationId: conversation._id,
      workspaceId: conversation.workspaceId,
      visitorId: conversation.visitorId,
      aiWorkflowState: conversation.aiWorkflowState ?? "none",
      hasHumanAgentResponse,
      // Not identified by the customer's app: the visitor agent answers when it is on (#18)
      isProspect: isProspect(visitor),
    };
  },
});

/** The visitor's language: detected in their messages, otherwise the one of their widget. */
async function resolveVisitorLanguage(
  ctx: QueryCtx | MutationCtx,
  conversation: Doc<"conversations">
): Promise<WidgetLanguage> {
  const detected = toWidgetLanguage(conversation.visitorLanguage);
  if (detected) {
    return detected;
  }
  const visitor = conversation.visitorId ? await ctx.db.get(conversation.visitorId) : null;
  return toWidgetLanguage(visitor?.language) ?? DEFAULT_WIDGET_LANGUAGE;
}

// Handoff to human agent
export const handoffToHuman = mutation({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ messageId: Id<"messages">; handoffMessage: string }> => {
    const conversation = await requireConversationAccess(ctx, {
      conversationId: args.conversationId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    // Already handed off: the visitor has their handoff message, a second request (another
    // click on the button) adds nothing (#304).
    if (conversation.aiWorkflowState === "handoff") {
      const previous = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
        .order("desc")
        .filter((q) =>
          q.and(q.eq(q.field("senderType"), "bot"), q.eq(q.field("senderId"), "ai-agent"))
        )
        .first();
      if (previous) {
        return { messageId: previous._id, handoffMessage: previous.content };
      }
    }

    // Get AI settings for handoff message
    const settings = await getWorkspaceAISettings(ctx, conversation.workspaceId);

    // The default message is worded in the visitor's language (#303). When the team works in
    // another language, store the team's default wording in `translation` so the inbox shows it
    // translated with the original one click away, like visitor messages (#387). A message the
    // client wrote is in the team's language: it is translated like the team's other messages (#69).
    const isDefaultMessage = isDefaultHandoffMessage(settings?.handoffMessage);
    const visitorLanguage = isDefaultMessage
      ? await resolveVisitorLanguage(ctx, conversation)
      : null;
    const handoffMessage = isDefaultMessage
      ? defaultHandoffMessage(visitorLanguage!)
      : settings!.handoffMessage!;
    const translation = isDefaultMessage
      ? null
      : await getOutgoingTranslation(ctx, conversation, handoffMessage);
    const teamLanguage =
      isDefaultMessage && settings?.translationEnabled !== false
        ? (toWidgetLanguage(settings?.teamLanguage) ?? DEFAULT_WIDGET_LANGUAGE)
        : null;
    const defaultHandoffTranslation =
      isDefaultMessage && visitorLanguage && teamLanguage && visitorLanguage !== teamLanguage
        ? {
            text: defaultHandoffMessage(teamLanguage),
            sourceLanguage: visitorLanguage,
            targetLanguage: teamLanguage,
          }
        : undefined;

    const now = Date.now();

    const messageId: Id<"messages"> = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      workspaceId: conversation.workspaceId,
      senderId: "ai-agent",
      content: handoffMessage,
      senderType: "bot",
      ...(defaultHandoffTranslation ? { translation: defaultHandoffTranslation } : {}),
      // Hidden from the visitor until translated
      ...(translation ? { translationStatus: "pending" as const } : {}),
      createdAt: now,
    });
    if (defaultHandoffTranslation) {
      await upsertMessageTranslationIndex(ctx, {
        workspaceId: conversation.workspaceId,
        conversationId: args.conversationId,
        messageId,
        text: defaultHandoffTranslation.text,
        createdAt: now,
      });
    }

    // Update conversation to ensure it's open and visible to agents
    await ctx.db.patch(args.conversationId, {
      status: "open",
      updatedAt: now,
      lastMessageAt: now,
      // Preserve existing visitor-unread count while ensuring handoff-only threads surface to agents.
      unreadByAgent: Math.max(conversation.unreadByAgent || 0, 1),
      aiWorkflowState: "handoff",
      aiHandoffReason: args.reason,
      aiLastResponseAt: now,
    });
    if (translation) {
      await scheduleOutgoingTranslation(ctx, { messageId, ...translation });
    } else {
      await emitMessageEvent(ctx, messageId);
    }
    await emitConversationStatusChanged(ctx, args.conversationId, conversation.status, "open");
    if (conversation.aiWorkflowState !== "handoff") {
      await emitConversationEvent(ctx, "conversation.ai_handoff", args.conversationId);
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "chat_message",
      domain: "chat",
      audience: "agent",
      workspaceId: conversation.workspaceId,
      actorType: "bot",
      conversationId: args.conversationId,
      title: "AI handoff",
      body: defaultHandoffTranslation?.text ?? handoffMessage,
      data: {
        conversationId: args.conversationId,
        type: "ai_handoff",
      },
      eventKey: `chat_handoff:${messageId}`,
    });

    return { messageId, handoffMessage };
  },
});

// Check if AI Agent should respond
export const shouldRespond = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const settings = await getWorkspaceAISettings(ctx, args.workspaceId);

    if (!settings?.enabled) {
      return { shouldRespond: false, reason: "AI Agent is disabled" };
    }

    // Check working hours if configured
    if (settings.workingHours) {
      const now = new Date();
      // Simple check - in production, use proper timezone handling
      const currentHour = now.getHours();
      const [startHour] = settings.workingHours.start.split(":").map(Number);
      const [endHour] = settings.workingHours.end.split(":").map(Number);

      if (currentHour < startHour || currentHour >= endHour) {
        return { shouldRespond: false, reason: "Outside working hours" };
      }
    }

    return { shouldRespond: true, reason: null };
  },
});

// Get AI Agent analytics
export const getAnalytics = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    const startDate = args.startDate ?? Date.now() - 30 * 24 * 60 * 60 * 1000; // 30 days ago
    const endDate = args.endDate ?? Date.now();

    // Get all conversations for this workspace
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Track conversation IDs for filtering
    void conversations.map((c) => c._id);

    // Get all AI responses
    const allResponses: Array<{
      _id: Id<"aiResponses">;
      conversationId: Id<"conversations">;
      confidence: number;
      feedback?: "helpful" | "not_helpful";
      handedOff: boolean;
      generationTimeMs: number;
      tokensUsed?: number;
      createdAt: number;
    }> = [];

    for (const conv of conversations) {
      const responses = await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
        .collect();
      allResponses.push(...responses);
    }

    // Filter by date range
    const responses = allResponses.filter(
      (r) => r.createdAt >= startDate && r.createdAt <= endDate
    );

    // Calculate metrics
    const totalResponses = responses.length;
    const handedOff = responses.filter((r) => r.handedOff).length;
    const resolvedByAI = totalResponses - handedOff;
    // Satisfaction counts the answers of the AI, not the handoff messages (#304)
    const answers = responses.filter((r) => !r.handedOff);
    const helpfulFeedback = answers.filter((r) => r.feedback === "helpful").length;
    const notHelpfulFeedback = answers.filter((r) => r.feedback === "not_helpful").length;
    const totalFeedback = helpfulFeedback + notHelpfulFeedback;

    const avgResponseTime =
      responses.length > 0
        ? responses.reduce((sum, r) => sum + r.generationTimeMs, 0) / responses.length
        : 0;

    const avgConfidence =
      responses.length > 0
        ? responses.reduce((sum, r) => sum + r.confidence, 0) / responses.length
        : 0;

    return {
      totalResponses,
      resolvedByAI,
      handedOff,
      handoffRate: totalResponses > 0 ? handedOff / totalResponses : 0,
      resolutionRate: totalResponses > 0 ? resolvedByAI / totalResponses : 0,
      helpfulFeedback,
      notHelpfulFeedback,
      satisfactionRate: totalFeedback > 0 ? helpfulFeedback / totalFeedback : 0,
      avgResponseTimeMs: avgResponseTime,
      avgConfidence,
    };
  },
});

const aiResponseLogFilterValidator = v.union(
  v.literal("all"),
  v.literal("answered"),
  v.literal("handoff"),
  v.literal("negative")
);

// Recent AI replies for the logs view. aiResponses has no workspaceId, so the read stays
// bounded by walking the workspace's newest conversations, then each conversation's replies.
export const listRecentResponses = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
    filter: v.optional(aiResponseLogFilterValidator),
  },
  handler: async (ctx, args): Promise<AiResponseLogItem[]> => {
    const membership = await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }

    const limit = clampAiResponseLogLimit(args.limit);
    const filter: AiResponseLogFilter = args.filter ?? "all";
    const scanCap = filter === "all" ? limit : AI_RESPONSE_LOG_SCAN_CAP;

    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(scanCap);

    const collected: StoredAIResponse[] = [];
    for (const conversation of conversations) {
      if (collected.length >= scanCap) {
        break;
      }
      const responses = await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .order("desc")
        .take(scanCap - collected.length);
      collected.push(...responses);
    }

    return collected
      .filter((response) => matchesAiResponseLogFilter(response, filter))
      .sort((left, right) => right.createdAt - left.createdAt)
      .slice(0, limit)
      .map((response) => toAiResponseLogItem(response));
  },
});

export const authorizeWorkspaceMemberForPlayground = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args): Promise<{ userId: Id<"users"> }> => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    const membership = await getWorkspaceMembership(ctx, user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    return { userId: user._id };
  },
});
