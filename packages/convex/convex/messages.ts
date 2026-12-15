import { v } from "convex/values";
import {
  mutation,
  query,
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { type Doc, type Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { getShallowRunAfter, notifyNewMessageRef } from "./notifications/functionRefs";
import { hasPermission, requirePermission } from "./permissions";
import {
  bindStagedSupportAttachments,
  describeSupportAttachmentSelection,
  loadSupportAttachmentDescriptorMap,
  materializeSupportAttachmentDescriptors,
  type SupportAttachmentDescriptor,
} from "./supportAttachments";
import { supportAttachmentIdArrayValidator } from "./supportAttachmentTypes";
import { resolveVisitorFromSession } from "./widgetSessions";
import { createError } from "./utils/errors";
import { toVisitorMessages } from "./lib/messageTranslation";
import { assignOnAgentReply } from "./lib/conversationAssignment";
import { emitMessageEvent } from "./webhooks/emit";
import {
  isEmailConversation,
  resolveConversationEmailTarget,
  resolveEmailSending,
  sendConversationEmailReply,
  sendEmailReplyOrMarkFailed,
} from "./lib/emailReply";
import {
  getOutgoingTranslation,
  scheduleIncomingTranslation,
  scheduleOutgoingTranslation,
} from "./translation";

// Visitors never see a teammate's email address: without a name, the sender is "Support".
async function withSupportSenderNames(
  ctx: QueryCtx,
  messages: Doc<"messages">[],
  audience: "visitor" | "team"
): Promise<Array<Doc<"messages"> & { senderName?: string }>> {
  const supportSenderIds = [
    ...new Set(
      messages
        .filter((message) => message.senderType === "agent" || message.senderType === "user")
        .map((message) => message.senderId)
    ),
  ];

  if (supportSenderIds.length === 0) {
    return messages;
  }

  const senderNameById = new Map<string, string>();

  await Promise.all(
    supportSenderIds.map(async (senderId) => {
      try {
        const sender = (await ctx.db.get(senderId as Id<"users">)) as Doc<"users"> | null;
        if (!sender) {
          return;
        }
        const senderName =
          sender.name?.trim() || (audience === "team" ? sender.email?.trim() : undefined);
        if (!senderName) {
          return;
        }
        senderNameById.set(senderId, senderName);
      } catch {
        // Some historical sender IDs are not user IDs; fall back to default UI labels.
      }
    })
  );

  return messages.map((message) => {
    if (message.senderType !== "agent" && message.senderType !== "user") {
      return message;
    }
    return {
      ...message,
      senderName: senderNameById.get(message.senderId) ?? "Support",
    };
  });
}

async function withMessageAttachments(
  ctx: QueryCtx,
  messages: Array<Doc<"messages"> & { senderName?: string }>
): Promise<Array<Doc<"messages"> & { senderName?: string; attachments: SupportAttachmentDescriptor[] }>> {
  const descriptorMap = await loadSupportAttachmentDescriptorMap(
    ctx,
    messages.flatMap((message) => message.attachmentIds ?? [])
  );

  return messages.map((message) => ({
    ...message,
    attachments: materializeSupportAttachmentDescriptors(message.attachmentIds, descriptorMap),
  }));
}

export const list = query({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      return [];
    }

    // Resolve visitor from session token if provided
    let resolvedVisitorId = args.visitorId;
    if (args.sessionToken && conversation.workspaceId) {
      try {
        const resolved = await resolveVisitorFromSession(ctx, {
          sessionToken: args.sessionToken,
          workspaceId: conversation.workspaceId,
        });
        resolvedVisitorId = resolved.visitorId;
      } catch (error) {
        console.error("Failed to resolve visitor session:", error);
      }
    }

    // Allow visitor access if they own this conversation
    if (resolvedVisitorId) {
      const visitor = await ctx.db.get(resolvedVisitorId);
      if (visitor && conversation.visitorId === resolvedVisitorId) {
        const messages = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
          .order("asc")
          .collect();
        return toVisitorMessages(
          await withMessageAttachments(ctx, await withSupportSenderNames(ctx, messages, "visitor"))
        );
      }
    }

    // Otherwise require authenticated agent with permission
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }

    const canRead = await hasPermission(
      ctx,
      user._id,
      conversation.workspaceId,
      "conversations.read"
    );
    if (!canRead) {
      return [];
    }

    const messages = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("asc")
      .collect();
    return await withMessageAttachments(
      ctx,
      await withSupportSenderNames(ctx, messages, "team")
    );
  },
});

type DeliverMessageInput = {
  conversation: Doc<"conversations">;
  senderId: string;
  senderType: "user" | "visitor" | "agent";
  content: string;
  attachmentIds?: Id<"supportAttachments">[];
  // Set once the caller has checked the visitor's session or the member's permission
  resolvedVisitorId?: Id<"visitors">;
  authenticatedUserId?: Id<"users">;
};

/**
 * Stores a message once its sender is authorized, then translates, notifies and assigns as
 * the inbox does. Shared by `send` and the public API's replies (#33).
 */
async function deliverMessage(ctx: MutationCtx, input: DeliverMessageInput): Promise<Id<"messages">> {
  const conversation = input.conversation;
  const now = Date.now();

  // A team reply on an e-mail conversation leaves as an e-mail, from the workspace address (#266).
  // Refused before anything is stored when the workspace cannot send it (channel off, address
  // no longer allowed), like `emailChannel:sendEmailReply`, or when the contact never wrote by
  // e-mail in this conversation.
  const emailSending =
    input.senderType === "agent" && isEmailConversation(conversation)
      ? await resolveEmailSending(ctx, conversation.workspaceId)
      : null;
  if (emailSending) {
    await resolveConversationEmailTarget(ctx, conversation);
  }

  // A team reply to a visitor who writes another language waits for its translation (#69)
  const outgoingTranslation =
    input.senderType === "agent"
      ? await getOutgoingTranslation(ctx, conversation, input.content)
      : null;

  const messageId = await ctx.db.insert("messages", {
    conversationId: conversation._id,
    workspaceId: conversation.workspaceId,
    senderId: input.senderId,
    senderType: input.senderType,
    content: input.content,
    ...(outgoingTranslation ? { translationStatus: "pending" as const } : {}),
    createdAt: now,
  });

  let attachedIds: Id<"supportAttachments">[] = [];
  if (input.senderType === "visitor" && input.resolvedVisitorId) {
    attachedIds = await bindStagedSupportAttachments(ctx, {
      workspaceId: conversation.workspaceId,
      attachmentIds: input.attachmentIds,
      actor: { accessType: "visitor", visitorId: input.resolvedVisitorId },
      binding: { kind: "message", messageId },
    });
  } else if (input.senderType === "agent" && input.authenticatedUserId) {
    attachedIds = await bindStagedSupportAttachments(ctx, {
      workspaceId: conversation.workspaceId,
      attachmentIds: input.attachmentIds,
      actor: { accessType: "agent", userId: input.authenticatedUserId },
      binding: { kind: "message", messageId },
    });
  }

  if (attachedIds.length > 0) {
    await ctx.db.patch(messageId, {
      attachmentIds: attachedIds,
    });
  }

  const updateData: {
    updatedAt: number;
    lastMessageAt: number;
    firstResponseAt?: number;
    unreadByAgent?: number;
    unreadByVisitor?: number;
  } = {
    updatedAt: now,
    lastMessageAt: now,
  };

  if (input.senderType === "visitor") {
    updateData.unreadByAgent = (conversation.unreadByAgent || 0) + 1;
  } else if (input.senderType === "agent" || input.senderType === "user") {
    if (!conversation.firstResponseAt) {
      updateData.firstResponseAt = now;
    }
    if (input.senderType === "agent" && !outgoingTranslation) {
      updateData.unreadByVisitor = (conversation.unreadByVisitor || 0) + 1;
    }
  }

  await ctx.db.patch(conversation._id, updateData);

  if (input.authenticatedUserId) {
    await assignOnAgentReply(ctx, conversation, input.authenticatedUserId);
  }

  if (outgoingTranslation) {
    // Sent to the visitor, with notifications, once translated (translation:completeOutgoing)
    await scheduleOutgoingTranslation(ctx, { messageId, ...outgoingTranslation });
    return messageId;
  }
  if (input.senderType === "visitor") {
    await scheduleIncomingTranslation(ctx, {
      workspaceId: conversation.workspaceId,
      messageId,
      content: input.content,
    });
  }
  // message.received or message.sent; a held reply is announced once translated and sent
  await emitMessageEvent(ctx, messageId);

  if (emailSending) {
    // The e-mail is the notification: nothing else goes to the visitor
    await sendConversationEmailReply(ctx, {
      conversation,
      message: (await ctx.db.get(messageId))!,
      text: input.content,
      sending: emailSending,
    });
    return messageId;
  }

  const messagePreview =
    input.content.trim().length > 0
      ? input.content
      : (describeSupportAttachmentSelection(attachedIds) ?? input.content);

  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, notifyNewMessageRef, {
    conversationId: conversation._id,
    messageContent: messagePreview,
    senderType: input.senderType,
    messageId,
    senderId: input.senderId,
    sentAt: now,
    channel: "chat",
  });

  return messageId;
}

/**
 * A reply of a member to a conversation, as the inbox sends it: translated for the visitor,
 * notified, and it assigns an unassigned conversation to its author. The caller checks that
 * the author may reply (`conversations.reply`).
 */
export async function sendTeamReply(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  authorId: Id<"users">,
  content: string
): Promise<Id<"messages">> {
  return await deliverMessage(ctx, {
    conversation,
    senderId: authorId,
    senderType: "agent",
    content,
    authenticatedUserId: authorId,
  });
}

export const send = mutation({
  args: {
    conversationId: v.id("conversations"),
    senderId: v.string(),
    senderType: v.union(
      v.literal("user"),
      v.literal("visitor"),
      v.literal("agent"),
      v.literal("bot")
    ),
    content: v.string(),
    attachmentIds: v.optional(supportAttachmentIdArrayValidator),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }

    // Bot messages are NOT allowed from external callers
    if (args.senderType === "bot") {
      throw createError("PERMISSION_DENIED", "Not authorized: bot messages can only be sent by internal system callers");
    }

    // Authorization: visitors can only send to their own conversations
    let resolvedVisitorId = args.visitorId;
    let authenticatedUserId: Id<"users"> | undefined;
    if (args.senderType === "visitor") {
      if (args.sessionToken) {
        const resolved = await resolveVisitorFromSession(ctx, {
          sessionToken: args.sessionToken,
          workspaceId: conversation.workspaceId,
        });
        resolvedVisitorId = resolved.visitorId;
      }
      if (!resolvedVisitorId || conversation.visitorId !== resolvedVisitorId) {
        throw createError("PERMISSION_DENIED", "Not authorized to send messages to this conversation");
      }
    } else if (args.senderType === "agent" || args.senderType === "user") {
      // Team members must be signed in with the reply permission. "user" is a legacy sender
      // type: without this check anyone could post as the team into any conversation.
      const user = await getAuthenticatedUserFromSession(ctx);
      if (!user) {
        throw createError("NOT_AUTHENTICATED", "Not authenticated");
      }
      await requirePermission(ctx, user._id, conversation.workspaceId, "conversations.reply");
      authenticatedUserId = user._id;
    }

    return await deliverMessage(ctx, {
      conversation,
      senderId: args.senderId,
      senderType: args.senderType,
      content: args.content,
      attachmentIds: args.attachmentIds,
      resolvedVisitorId,
      authenticatedUserId,
    });
  },
});

// Internal mutation for bot/system messages — only callable by scheduler/actions
export const internalSendBotMessage = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    content: v.string(),
    senderId: v.optional(v.string()),
    // Set only for an answer the AI agent generated: on an e-mail conversation, it leaves by
    // e-mail. Its fallback messages (generation failed) stay in the inbox (#266).
    sendByEmail: v.optional(v.boolean()),
    // Set for an answer the AI agent generated: the team reads it translated into its language
    translateForTeam: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }

    const now = Date.now();

    const messageId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      workspaceId: conversation.workspaceId,
      senderId: args.senderId ?? "system",
      senderType: "bot",
      content: args.content,
      createdAt: now,
    });
    if (args.translateForTeam) {
      await scheduleIncomingTranslation(ctx, {
        messageId,
        workspaceId: conversation.workspaceId,
        content: args.content,
      });
    }

    await ctx.db.patch(args.conversationId, {
      updatedAt: now,
      lastMessageAt: now,
      unreadByVisitor: (conversation.unreadByVisitor || 0) + 1,
    });
    await emitMessageEvent(ctx, messageId);

    // On an e-mail conversation, the AI agent answers by e-mail like the team (#266). Nothing
    // else goes to a visitor who writes by e-mail: no notification with a link to a chat.
    if (isEmailConversation(conversation)) {
      if (args.sendByEmail) {
        await sendEmailReplyOrMarkFailed(
          ctx,
          conversation,
          (await ctx.db.get(messageId))!,
          args.content,
          "markdown"
        );
      }
      return messageId;
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, notifyNewMessageRef, {
      conversationId: args.conversationId,
      messageContent: args.content,
      senderType: "bot",
      messageId,
      senderId: args.senderId ?? "system",
      sentAt: now,
      channel: "chat",
    });

    return messageId;
  },
});
