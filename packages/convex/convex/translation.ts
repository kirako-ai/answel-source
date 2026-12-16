import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { DEFAULT_WIDGET_LANGUAGE, toWidgetLanguage } from "@answel/types";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getEffectiveWorkspaceAccess } from "./billing/access";
import { recordTranslationUsage } from "./billing/aiUsage";
import { getAnthropicApiKey } from "./lib/aiProviders";
import { sendEmailReplyOrMarkFailed } from "./lib/emailReply";
import {
  isWrittenForVisitor,
  normalizeLanguageCode,
  resolveReplyTargetLanguage,
} from "./lib/messageTranslation";
import {
  getShallowRunAfter,
  notifyNewMessageRef,
  notifyTicketCommentRef,
  notifyTicketResolvedRef,
} from "./notifications/functionRefs";
import { emitMessageEvent, emitTicketCommented } from "./webhooks/emit";

// Automatic translation of conversations (#69) and tickets (#223). The model calls live in
// translationActions.ts (Node runtime); this module holds the reads and writes around them.
// What is translated is either a chat message or a ticket comment: the same steps apply to
// both, only where the text lives and what follows a sent reply differ.

/** A team reply never waits longer than this: past it, the original goes out. */
export const OUTGOING_TRANSLATION_TIMEOUT_MS = 60_000;

type ReaderCtx = Pick<QueryCtx, "db">;

/** The message or the ticket comment to translate: exactly one of the two. */
export type TranslationTarget = {
  messageId?: Id<"messages">;
  ticketCommentId?: Id<"ticketComments">;
};

const translationTargetArgs = {
  messageId: v.optional(v.id("messages")),
  ticketCommentId: v.optional(v.id("ticketComments")),
};

type TranslateOutgoingArgs = TranslationTarget & {
  sourceLanguage: string;
  targetLanguage: string;
};
type TranslateIncomingArgs = TranslationTarget;
type CompleteOutgoingArgs = TranslationTarget & {
  translatedText?: string;
  usage?: { inputTokens: number; outputTokens: number };
};

const TRANSLATE_INCOMING_REF = makeFunctionReference<"action", TranslateIncomingArgs, unknown>(
  "translationActions:translateIncoming"
) as unknown as FunctionReference<"action", "internal", TranslateIncomingArgs, unknown>;

const TRANSLATE_OUTGOING_REF = makeFunctionReference<"action", TranslateOutgoingArgs, unknown>(
  "translationActions:translateOutgoing"
) as unknown as FunctionReference<"action", "internal", TranslateOutgoingArgs, unknown>;

const COMPLETE_OUTGOING_REF = makeFunctionReference<"mutation", CompleteOutgoingArgs, unknown>(
  "translation:completeOutgoing"
) as unknown as FunctionReference<"mutation", "internal", CompleteOutgoingArgs, unknown>;

type TranslatedText = Doc<"messages">["translation"];

/** A message or ticket comment, with its parent and what translation needs from them. */
type TranslatableRecord =
  | {
      kind: "message";
      record: Doc<"messages">;
      conversation: Doc<"conversations">;
      workspaceId: Id<"workspaces">;
      writtenForVisitor: boolean;
    }
  | {
      kind: "ticketComment";
      record: Doc<"ticketComments">;
      ticket: Doc<"tickets">;
      workspaceId: Id<"workspaces">;
      writtenForVisitor: boolean;
    };

async function loadTranslatable(
  ctx: ReaderCtx,
  target: TranslationTarget
): Promise<TranslatableRecord | null> {
  if (target.messageId) {
    const record = await ctx.db.get(target.messageId);
    const conversation = record ? await ctx.db.get(record.conversationId) : null;
    if (!record || !conversation) {
      return null;
    }
    return {
      kind: "message",
      record,
      conversation,
      workspaceId: conversation.workspaceId,
      writtenForVisitor: isWrittenForVisitor(record.senderType),
    };
  }
  if (target.ticketCommentId) {
    const record = await ctx.db.get(target.ticketCommentId);
    const ticket = record ? await ctx.db.get(record.ticketId) : null;
    if (!record || !ticket) {
      return null;
    }
    return {
      kind: "ticketComment",
      record,
      ticket,
      workspaceId: ticket.workspaceId,
      writtenForVisitor: record.authorType === "visitor",
    };
  }
  return null;
}

/** Keeps the searchable index of translated message texts in sync (#447). */
export async function upsertMessageTranslationIndex(
  ctx: MutationCtx,
  entry: {
    workspaceId: Id<"workspaces">;
    conversationId: Id<"conversations">;
    messageId: Id<"messages">;
    text: string;
    createdAt: number;
  }
): Promise<void> {
  const text = entry.text.trim();
  if (!text) {
    return;
  }
  const existing = await ctx.db
    .query("messageTranslations")
    .withIndex("by_message", (q) => q.eq("messageId", entry.messageId))
    .first();
  if (existing) {
    if (existing.text !== text || existing.workspaceId !== entry.workspaceId) {
      await ctx.db.patch(existing._id, {
        text,
        workspaceId: entry.workspaceId,
      });
    }
    return;
  }
  await ctx.db.insert("messageTranslations", {
    workspaceId: entry.workspaceId,
    conversationId: entry.conversationId,
    messageId: entry.messageId,
    text,
    createdAt: entry.createdAt,
  });
}

async function patchTranslation(
  ctx: MutationCtx,
  item: TranslatableRecord,
  fields: { translation?: TranslatedText; translationStatus?: "failed" }
): Promise<void> {
  if (item.kind === "message") {
    await ctx.db.patch(item.record._id, fields);
    if (fields.translation?.text) {
      await upsertMessageTranslationIndex(ctx, {
        workspaceId: item.workspaceId,
        conversationId: item.conversation._id,
        messageId: item.record._id,
        text: fields.translation.text,
        createdAt: item.record.createdAt,
      });
    }
  } else {
    await ctx.db.patch(item.record._id, fields);
  }
}

/**
 * The team language when the workspace translates its conversations, null otherwise: switched
 * off, read-only workspace, or no model key on this deployment.
 */
export async function getActiveTeamLanguage(
  ctx: ReaderCtx,
  workspaceId: Id<"workspaces">
): Promise<string | null> {
  if (!getAnthropicApiKey()) {
    return null;
  }
  const settings = (await ctx.db
    .query("aiAgentSettings")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .first()) as Doc<"aiAgentSettings"> | null;
  if (settings?.translationEnabled === false) {
    return null;
  }
  const { access } = await getEffectiveWorkspaceAccess(ctx, workspaceId);
  if (access === "read_only") {
    return null;
  }
  return toWidgetLanguage(settings?.teamLanguage) ?? DEFAULT_WIDGET_LANGUAGE;
}

/**
 * Queue the translation of a visitor message or ticket comment for the team, when the
 * workspace translates.
 */
export async function scheduleIncomingTranslation(
  ctx: MutationCtx,
  args: TranslationTarget & { workspaceId: Id<"workspaces">; content: string }
): Promise<void> {
  if (args.content.trim().length === 0) {
    return;
  }
  if (!(await getActiveTeamLanguage(ctx, args.workspaceId))) {
    return;
  }
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, TRANSLATE_INCOMING_REF, toTarget(args));
}

async function resolveOutgoingTranslation(
  ctx: ReaderCtx,
  args: {
    workspaceId: Id<"workspaces">;
    detectedLanguage?: string;
    visitorId?: Id<"visitors">;
    content: string;
  }
): Promise<{ sourceLanguage: string; targetLanguage: string } | null> {
  if (args.content.trim().length === 0) {
    return null;
  }
  const teamLanguage = await getActiveTeamLanguage(ctx, args.workspaceId);
  if (!teamLanguage) {
    return null;
  }
  const visitor = args.visitorId
    ? ((await ctx.db.get(args.visitorId)) as Doc<"visitors"> | null)
    : null;
  const targetLanguage = resolveReplyTargetLanguage({
    conversationLanguage: args.detectedLanguage,
    visitorLanguage: visitor?.language,
    teamLanguage,
  });
  return targetLanguage ? { sourceLanguage: teamLanguage, targetLanguage } : null;
}

/**
 * The languages a team reply is translated between, or null when it goes out as written.
 * Only replies with words are translated: an attachment alone needs nothing.
 */
export async function getOutgoingTranslation(
  ctx: ReaderCtx,
  conversation: Doc<"conversations">,
  content: string
): Promise<{ sourceLanguage: string; targetLanguage: string } | null> {
  return await resolveOutgoingTranslation(ctx, {
    workspaceId: conversation.workspaceId,
    detectedLanguage: conversation.visitorLanguage,
    visitorId: conversation.visitorId,
    content,
  });
}

/**
 * The same for a team comment on a ticket: the language detected on the ticket, otherwise in
 * the conversation it came from, otherwise the language of the visitor's widget.
 */
export async function getTicketOutgoingTranslation(
  ctx: ReaderCtx,
  ticket: Doc<"tickets">,
  content: string
): Promise<{ sourceLanguage: string; targetLanguage: string } | null> {
  if (!ticket.visitorId) {
    return null;
  }
  let detectedLanguage = ticket.visitorLanguage;
  if (!detectedLanguage && ticket.conversationId) {
    const conversation = await ctx.db.get(ticket.conversationId);
    detectedLanguage = conversation?.visitorLanguage;
  }
  return await resolveOutgoingTranslation(ctx, {
    workspaceId: ticket.workspaceId,
    detectedLanguage,
    visitorId: ticket.visitorId,
    content,
  });
}

/**
 * Hold a team reply until it is translated: the translation runs now, and a fallback sends the
 * original if no translation has come back in time.
 */
export async function scheduleOutgoingTranslation(
  ctx: MutationCtx,
  args: TranslateOutgoingArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, TRANSLATE_OUTGOING_REF, {
    ...toTarget(args),
    sourceLanguage: args.sourceLanguage,
    targetLanguage: args.targetLanguage,
  });
  await runAfter(OUTGOING_TRANSLATION_TIMEOUT_MS, COMPLETE_OUTGOING_REF, toTarget(args));
}

function toTarget(args: TranslationTarget): TranslationTarget {
  return args.messageId ? { messageId: args.messageId } : { ticketCommentId: args.ticketCommentId };
}

export const getIncomingJob = internalQuery({
  args: translationTargetArgs,
  handler: async (ctx, args) => {
    const item = await loadTranslatable(ctx, args);
    if (
      !item ||
      !item.writtenForVisitor ||
      item.record.translation ||
      item.record.translationStatus === "pending"
    ) {
      return null;
    }
    if (item.record.content.trim().length === 0) {
      return null;
    }
    const teamLanguage = await getActiveTeamLanguage(ctx, item.workspaceId);
    if (!teamLanguage) {
      return null;
    }
    return { text: item.record.content, teamLanguage };
  },
});

export const applyIncoming = internalMutation({
  args: {
    ...translationTargetArgs,
    teamLanguage: v.string(),
    detectedLanguage: v.optional(v.string()),
    translatedText: v.optional(v.string()),
    usage: v.object({ inputTokens: v.number(), outputTokens: v.number() }),
  },
  handler: async (ctx, args) => {
    const item = await loadTranslatable(ctx, args);
    if (!item) {
      return null;
    }
    await recordTranslationUsage(ctx, item.workspaceId, args.usage);

    const language = normalizeLanguageCode(args.detectedLanguage);
    if (!language) {
      return null;
    }
    if (item.kind === "message") {
      // The AI agent's answer says nothing about the visitor's language: it is theirs to set
      if (item.record.senderType !== "bot" && item.conversation.visitorLanguage !== language) {
        await ctx.db.patch(item.conversation._id, { visitorLanguage: language });
      }
    } else if (item.ticket.visitorLanguage !== language) {
      await ctx.db.patch(item.ticket._id, { visitorLanguage: language });
    }

    const text = args.translatedText?.trim();
    if (language === args.teamLanguage || !text || text === item.record.content.trim()) {
      return null;
    }
    await patchTranslation(ctx, item, {
      translation: { text, sourceLanguage: language, targetLanguage: args.teamLanguage },
    });
    return null;
  },
});

export const getOutgoingJob = internalQuery({
  args: translationTargetArgs,
  handler: async (ctx, args) => {
    const item = await loadTranslatable(ctx, args);
    if (!item || item.record.translationStatus !== "pending") {
      return null;
    }
    return { text: item.record.content };
  },
});

/** What follows a team reply once it is sent: the visitor is told, in the version sent. */
async function announceSentReply(
  ctx: MutationCtx,
  item: TranslatableRecord,
  sentText: string
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  if (item.kind === "message") {
    const { conversation, record: message } = item;
    // The handoff message of the AI agent: announced to the team when it was created, and the
    // visitor reads it in the conversation, as for a handoff message that is not translated.
    if (message.senderType === "bot") {
      await emitMessageEvent(ctx, message._id);
      return;
    }
    await ctx.db.patch(conversation._id, {
      unreadByVisitor: (conversation.unreadByVisitor || 0) + 1,
    });
    await emitMessageEvent(ctx, message._id);
    // On an e-mail conversation the reply leaves as an e-mail, in the version sent (#266)
    if (conversation.channel === "email" && message.senderType === "agent") {
      await sendEmailReplyOrMarkFailed(ctx, conversation, message, sentText);
      return;
    }
    await runAfter(0, notifyNewMessageRef, {
      conversationId: conversation._id,
      messageContent: sentText,
      senderType: message.senderType,
      messageId: message._id,
      senderId: message.senderId,
      sentAt: Date.now(),
      channel: "chat",
    });
    return;
  }

  const { ticket, record: comment } = item;
  if (comment.systemEvent === "resolved") {
    // authorId is the resolving agent (authorType stays "system"): the notification
    // names them, not the system (#249).
    await runAfter(0, notifyTicketResolvedRef, {
      ticketId: ticket._id,
      resolutionSummary: sentText,
      ...(comment.authorId !== "system" ? { actorUserId: comment.authorId as Id<"users"> } : {}),
    });
    return;
  }
  await runAfter(0, notifyTicketCommentRef, {
    ticketId: ticket._id,
    commentId: comment._id,
    actorUserId: comment.authorId as Id<"users">,
  });
  await emitTicketCommented(ctx, comment._id);
}

/**
 * Send a held team reply: with its translation when one came back, as written otherwise
 * (marked failed so the inbox can say so). Runs once; later calls find nothing pending.
 */
const BACKFILL_TRANSLATION_SEARCH_INDEX_REF = makeFunctionReference<
  "mutation",
  { cursor?: string | null; batchSize?: number },
  { status: "complete" | "in_progress"; processed: number; indexed: number }
>("translation:backfillTranslationSearchIndex") as unknown as FunctionReference<
  "mutation",
  "internal",
  { cursor?: string | null; batchSize?: number },
  { status: "complete" | "in_progress"; processed: number; indexed: number }
>;

const BACKFILL_TRANSLATION_BATCH_SIZE = 200;

/**
 * Backfills `messageTranslations` for messages translated before #447.
 * Run with: npx convex run translation:backfillTranslationSearchIndex
 */
export const backfillTranslationSearchIndex = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{ status: "complete" | "in_progress"; processed: number; indexed: number }> => {
    const batchSize = Math.min(Math.max(args.batchSize ?? BACKFILL_TRANSLATION_BATCH_SIZE, 1), 500);
    const page = await ctx.db
      .query("messages")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    const workspaceByConversation = new Map<Id<"conversations">, Id<"workspaces"> | null>();
    let indexed = 0;

    for (const message of page.page) {
      const translatedText = message.translation?.text?.trim();
      if (!translatedText) {
        continue;
      }
      let workspaceId: Id<"workspaces"> | null | undefined = message.workspaceId;
      if (!workspaceId) {
        workspaceId = workspaceByConversation.get(message.conversationId);
        if (workspaceId === undefined) {
          const conversation = await ctx.db.get(message.conversationId);
          workspaceId = conversation?.workspaceId ?? null;
          workspaceByConversation.set(message.conversationId, workspaceId);
        }
      }
      if (!workspaceId) {
        continue;
      }
      const existing = await ctx.db
        .query("messageTranslations")
        .withIndex("by_message", (q) => q.eq("messageId", message._id))
        .first();
      if (!existing) {
        await ctx.db.insert("messageTranslations", {
          workspaceId,
          conversationId: message.conversationId,
          messageId: message._id,
          text: translatedText,
          createdAt: message.createdAt,
        });
        indexed += 1;
      } else if (existing.text !== translatedText || existing.workspaceId !== workspaceId) {
        await ctx.db.patch(existing._id, { text: translatedText, workspaceId });
        indexed += 1;
      }
    }

    if (!page.isDone) {
      const runAfter = getShallowRunAfter(ctx);
      await runAfter(0, BACKFILL_TRANSLATION_SEARCH_INDEX_REF, {
        cursor: page.continueCursor,
        batchSize,
      });
    }

    return {
      status: page.isDone ? "complete" : "in_progress",
      processed: page.page.length,
      indexed,
    };
  },
});

export const completeOutgoing = internalMutation({
  args: {
    ...translationTargetArgs,
    detectedLanguage: v.optional(v.string()),
    sourceLanguage: v.optional(v.string()),
    targetLanguage: v.optional(v.string()),
    translatedText: v.optional(v.string()),
    usage: v.optional(v.object({ inputTokens: v.number(), outputTokens: v.number() })),
  },
  handler: async (ctx, args) => {
    const item = await loadTranslatable(ctx, args);
    if (!item || item.record.translationStatus !== "pending") {
      return null;
    }
    if (args.usage) {
      await recordTranslationUsage(ctx, item.workspaceId, args.usage);
    }

    const text = args.translatedText?.trim();
    const detectedLanguage = normalizeLanguageCode(args.detectedLanguage);
    const targetLanguage = normalizeLanguageCode(args.targetLanguage);
    const sourceLanguage = detectedLanguage ?? normalizeLanguageCode(args.sourceLanguage);
    const succeeded = Boolean(text && sourceLanguage && targetLanguage);
    const alreadyInTargetLanguage =
      succeeded &&
      (detectedLanguage === targetLanguage || text === item.record.content.trim());

    if (alreadyInTargetLanguage) {
      // The reply is already in the visitor's language (or needed no change): lift the pending
      // hold and deliver the original without recording a misleading translation.
      await ctx.db.patch(item.record._id, { translationStatus: undefined });
      await announceSentReply(ctx, item, item.record.content);
      return null;
    }

    if (succeeded && item.kind === "message" && item.record.senderType === "bot") {
      // A bot message is worded for the visitor: they read the translation, in `content`, and
      // the team keeps what the client wrote in `translation`.
      await ctx.db.patch(item.record._id, {
        content: text!,
        translation: {
          text: item.record.content,
          sourceLanguage: targetLanguage!,
          targetLanguage: sourceLanguage!,
        },
        translationStatus: undefined,
      });
      await upsertMessageTranslationIndex(ctx, {
        workspaceId: item.workspaceId,
        conversationId: item.conversation._id,
        messageId: item.record._id,
        text: item.record.content,
        createdAt: item.record.createdAt,
      });
    } else if (succeeded) {
      await patchTranslation(ctx, item, {
        translation: {
          text: text!,
          sourceLanguage: sourceLanguage!,
          targetLanguage: targetLanguage!,
        },
        translationStatus: undefined,
      });
    } else {
      await patchTranslation(ctx, item, { translationStatus: "failed" });
    }

    await announceSentReply(ctx, item, succeeded ? text! : item.record.content);
    return null;
  },
});
