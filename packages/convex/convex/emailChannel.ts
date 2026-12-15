import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import {
  mutation,
  query,
  internalQuery,
  internalMutation,
  internalAction,
  type MutationCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { Resend } from "resend";
import { getAuthenticatedUserFromSession } from "./auth";
import {
  getShallowRunAfter,
  getShallowRunMutation,
  notifyNewConversationRef,
  notifyNewMessageRef,
} from "./notifications/functionRefs";
import { hasPermission, requirePermission } from "./permissions";
import { formatReadableVisitorId } from "./visitorReadableId";
import { generateServerVisitorSessionId, hasTrustedEmail } from "./visitors/helpers";
import { createError } from "./utils/errors";
import { inboundEmailContent } from "./utils/strings";
import { scheduleIncomingTranslation } from "./translation";
import { assignOnAgentReply } from "./lib/conversationAssignment";
import {
  emitContactIdentifiedIfNew,
  emitConversationEvent,
  emitConversationStatusChanged,
  emitMessageEvent,
} from "./webhooks/emit";
import { authQuery } from "./lib/authWrappers";
import { WORKSPACE_TAG_NAME, formatFrom } from "./lib/emailDelivery";
import {
  listVerifiedSendingDomains,
  normalizeReplyAddress,
  workspaceForwardingAddress,
} from "./lib/replySender";
import {
  extractEmailAddress,
  findEmailThreadByMessageId,
  normalizeSubject,
  queueEmailDelivery,
  resolveEmailSending,
} from "./lib/emailReply";
import { getSesConfig, sendSesEmail } from "./lib/ses";

type InternalMutationRef<
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"mutation", "internal", Args, Return>;

type UpdateDeliveryStatusArgs = {
  messageId: Id<"messages">;
  status: "sent" | "delivered" | "bounced" | "failed";
};

const UPDATE_DELIVERY_STATUS_REF = makeFunctionReference<
  "mutation",
  UpdateDeliveryStatusArgs,
  unknown
>("emailChannel:updateDeliveryStatus") as unknown as InternalMutationRef<UpdateDeliveryStatusArgs>;

// Whether an e-mail with this Message-ID was already added to the workspace. Lets the inbound
// webhook skip downloading attachments again when Resend retries a delivery.
export const isInboundEmailAlreadyProcessed = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    messageId: v.string(),
  },
  handler: async (ctx, args) => {
    return (await findEmailThreadByMessageId(ctx, args.workspaceId, args.messageId)) !== null;
  },
});

// Also used by the inbound webhook (http.ts)
export { extractEmailAddress, normalizeSubject };

// Get email config for a workspace
export const getEmailConfig = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }

    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "settings.integrations");
    if (!canRead) {
      return null;
    }

    return await ctx.db
      .query("emailConfigs")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
  },
});

// Get email config by forwarding address. Only the inbound webhook (http.ts) calls it.
export const getEmailConfigByForwardingAddress = internalQuery({
  args: {
    forwardingAddress: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("emailConfigs")
      .withIndex("by_forwarding_address", (q) => q.eq("forwardingAddress", args.forwardingAddress))
      .first();
  },
});

// Addresses a workspace can send inbox replies from (#173): its answel address by default, or an
// address on one of its verified domains (#25). null without the permission, like getEmailConfig:
// the settings page loads it for every member.
export const getReplySenderOptions = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, "settings.integrations"))) {
      return null;
    }
    const config = await ctx.db
      .query("emailConfigs")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    return {
      defaultAddress: config?.forwardingAddress ?? workspaceForwardingAddress(args.workspaceId),
      verifiedDomains: await listVerifiedSendingDomains(ctx, args.workspaceId),
    };
  },
});

// Create or update email config for a workspace
export const upsertEmailConfig = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    fromName: v.optional(v.string()),
    fromEmail: v.optional(v.string()),
    signature: v.optional(v.string()),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, args.workspaceId, "settings.integrations");

    const existing = await ctx.db
      .query("emailConfigs")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    const fromName = args.fromName?.trim() || undefined;
    if (fromName && fromName.length > 100) {
      throw createError("INVALID_INPUT", "Enter a sender name of 100 characters at most.");
    }
    const fromEmail = await normalizeReplyAddress(ctx, args.workspaceId, existing, args.fromEmail);

    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        fromName,
        fromEmail,
        signature: args.signature,
        enabled: args.enabled,
        updatedAt: now,
      });
      return existing._id;
    }

    // Generate unique forwarding address
    return await ctx.db.insert("emailConfigs", {
      workspaceId: args.workspaceId,
      forwardingAddress: workspaceForwardingAddress(args.workspaceId),
      fromName,
      fromEmail,
      signature: args.signature,
      enabled: args.enabled,
      createdAt: now,
      updatedAt: now,
    });
  },
});

// Find existing conversation by email thread
export const findConversationByThread = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    messageId: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    subject: v.string(),
    senderEmail: v.string(),
  },
  handler: async (ctx, args) => {
    // 1. Try to match by In-Reply-To header (threads of this workspace only)
    if (args.inReplyTo) {
      const thread = await findEmailThreadByMessageId(ctx, args.workspaceId, args.inReplyTo);
      if (thread) {
        return (await ctx.db.get(thread.conversationId)) as Doc<"conversations"> | null;
      }
    }

    // 2. Try to match by References headers
    if (args.references && args.references.length > 0) {
      for (const ref of args.references) {
        const thread = await findEmailThreadByMessageId(ctx, args.workspaceId, ref);
        if (thread) {
          return (await ctx.db.get(thread.conversationId)) as Doc<"conversations"> | null;
        }
      }
    }

    // 3. Try to match by normalized subject and sender
    const normalizedSubject = normalizeSubject(args.subject);
    const senderEmail = extractEmailAddress(args.senderEmail);

    const threadBySubject = await ctx.db
      .query("emailThreads")
      .withIndex("by_subject_sender", (q) =>
        q
          .eq("workspaceId", args.workspaceId)
          .eq("normalizedSubject", normalizedSubject)
          .eq("senderEmail", senderEmail)
      )
      .first();

    if (threadBySubject) {
      return await ctx.db.get(threadBySubject.conversationId);
    }

    return null;
  },
});

/**
 * The contact an inbound e-mail from this address belongs to (#269): the oldest visitor whose
 * e-mail is trusted (set by the inbound e-mail channel or the API). An address typed in a widget,
 * even with a verified identity, never receives e-mail: a new e-mail contact is created instead,
 * and the team sees both.
 */
async function findOrCreateEmailVisitor(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string,
  now: number
): Promise<Doc<"visitors">> {
  let trusted: Doc<"visitors"> | null = null;
  for await (const candidate of ctx.db
    .query("visitors")
    .withIndex("by_email", (q) => q.eq("workspaceId", workspaceId).eq("email", email))) {
    if (hasTrustedEmail(candidate)) {
      trusted = candidate;
      break;
    }
  }

  if (trusted) {
    if (trusted.readableId) {
      return trusted;
    }
    await ctx.db.patch(trusted._id, { readableId: formatReadableVisitorId(trusted._id) });
    return (await ctx.db.get(trusted._id))!;
  }

  const visitorId = await ctx.db.insert("visitors", {
    sessionId: generateServerVisitorSessionId("email"),
    workspaceId,
    email,
    emailProvenance: { email, source: "email" },
    createdAt: now,
  });
  await ctx.db.patch(visitorId, { readableId: formatReadableVisitorId(visitorId) });
  await emitContactIdentifiedIfNew(ctx, false, visitorId);
  return (await ctx.db.get(visitorId))!;
}

// Process inbound email - creates or updates conversation
export const processInboundEmail = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    from: v.string(),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    subject: v.string(),
    textBody: v.optional(v.string()),
    htmlBody: v.optional(v.string()),
    messageId: v.string(),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    attachments: v.optional(
      v.array(
        v.object({
          filename: v.string(),
          contentType: v.string(),
          size: v.number(),
          storageId: v.optional(v.id("_storage")),
          url: v.optional(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    // Resend retries a webhook it could not deliver: the same e-mail must not be added twice.
    const duplicate = await findEmailThreadByMessageId(ctx, args.workspaceId, args.messageId);
    if (duplicate) {
      return {
        conversationId: duplicate.conversationId,
        messageId: null,
        duplicate: true,
      };
    }

    const now = Date.now();
    const senderEmail = extractEmailAddress(args.from);
    const normalizedSubject = normalizeSubject(args.subject);

    const visitor = await findOrCreateEmailVisitor(ctx, args.workspaceId, senderEmail, now);

    // Try to find existing conversation by thread
    let conversation: Doc<"conversations"> | null = null;

    // Check by In-Reply-To. Threads of this workspace only: an e-mail sent to another workspace
    // with a Message-ID of this thread must not land in this conversation.
    if (args.inReplyTo) {
      const thread = await findEmailThreadByMessageId(ctx, args.workspaceId, args.inReplyTo);
      if (thread) {
        conversation = (await ctx.db.get(thread.conversationId)) as Doc<"conversations"> | null;
      }
    }

    // Check by References
    if (!conversation && args.references && args.references.length > 0) {
      for (const ref of args.references) {
        const thread = await findEmailThreadByMessageId(ctx, args.workspaceId, ref);
        if (thread) {
          conversation = (await ctx.db.get(thread.conversationId)) as Doc<"conversations"> | null;
          break;
        }
      }
    }

    // Check by subject and sender
    if (!conversation) {
      const threadBySubject = await ctx.db
        .query("emailThreads")
        .withIndex("by_subject_sender", (q) =>
          q
            .eq("workspaceId", args.workspaceId)
            .eq("normalizedSubject", normalizedSubject)
            .eq("senderEmail", senderEmail)
        )
        .first();

      if (threadBySubject) {
        conversation = await ctx.db.get(threadBySubject.conversationId);
      }
    }

    // A conversation of another visitor is joined only if that visitor's e-mail is trusted (a
    // person in copy replying to a contact's thread). One created before #269 for an address typed
    // in a widget is left alone: its visitor would read this e-mail in the widget.
    if (conversation && conversation.visitorId !== visitor._id) {
      const owner = conversation.visitorId ? await ctx.db.get(conversation.visitorId) : null;
      if (!owner || !hasTrustedEmail(owner)) {
        conversation = null;
      }
    }

    let conversationId: Id<"conversations">;

    if (conversation) {
      conversationId = conversation._id;
      // Reopen if closed
      if (conversation.status === "closed") {
        await ctx.db.patch(conversationId, {
          status: "open",
          updatedAt: now,
        });
        await emitConversationStatusChanged(ctx, conversationId, "closed", "open");
      }
    } else {
      // Create new conversation
      conversationId = await ctx.db.insert("conversations", {
        workspaceId: args.workspaceId,
        visitorId: visitor._id,
        status: "open",
        channel: "email",
        subject: args.subject,
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now,
        unreadByAgent: 1,
      });
      await emitConversationEvent(ctx, "conversation.created", conversationId);
    }

    // Create message
    const content = inboundEmailContent(args.textBody, args.htmlBody);
    const messageDbId = await ctx.db.insert("messages", {
      conversationId,
      workspaceId: args.workspaceId,
      senderId: visitor._id,
      senderType: "visitor",
      content,
      channel: "email",
      emailMetadata: {
        subject: args.subject,
        from: args.from,
        to: args.to,
        cc: args.cc,
        messageId: args.messageId,
        inReplyTo: args.inReplyTo,
        references: args.references,
        attachments: args.attachments,
      },
      createdAt: now,
    });

    // Create email thread record for future matching
    await ctx.db.insert("emailThreads", {
      workspaceId: args.workspaceId,
      conversationId,
      messageId: args.messageId,
      inReplyTo: args.inReplyTo,
      references: args.references,
      subject: args.subject,
      normalizedSubject,
      senderEmail,
      createdAt: now,
    });

    // Update conversation
    await ctx.db.patch(conversationId, {
      lastMessageAt: now,
      updatedAt: now,
      unreadByAgent: (conversation?.status === "open" ? 1 : 0) + 1,
    });

    await scheduleIncomingTranslation(ctx, {
      workspaceId: args.workspaceId,
      messageId: messageDbId,
      content,
    });
    await emitMessageEvent(ctx, messageDbId);

    // Notify about new message
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, notifyNewMessageRef, {
      conversationId,
      messageContent: content,
      senderType: "visitor",
      messageId: messageDbId,
      senderId: visitor._id,
      sentAt: now,
      channel: "email",
    });

    return { conversationId, messageId: messageDbId };
  },
});

// Handle forwarded email - extract original sender
export const processForwardedEmail = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    forwarderEmail: v.string(),
    originalFrom: v.string(),
    to: v.array(v.string()),
    subject: v.string(),
    textBody: v.optional(v.string()),
    htmlBody: v.optional(v.string()),
    messageId: v.string(),
    attachments: v.optional(
      v.array(
        v.object({
          filename: v.string(),
          contentType: v.string(),
          size: v.number(),
          storageId: v.optional(v.id("_storage")),
          url: v.optional(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    // Resend retries a webhook it could not deliver: the same e-mail must not be added twice.
    const duplicate = await findEmailThreadByMessageId(ctx, args.workspaceId, args.messageId);
    if (duplicate) {
      return {
        conversationId: duplicate.conversationId,
        messageId: null,
        duplicate: true,
      };
    }

    const now = Date.now();
    const originalSenderEmail = extractEmailAddress(args.originalFrom);
    const normalizedSubject = normalizeSubject(args.subject.replace(/^fwd?:\s*/i, ""));

    const visitor = await findOrCreateEmailVisitor(ctx, args.workspaceId, originalSenderEmail, now);

    // Create new conversation for forwarded email
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId: args.workspaceId,
      visitorId: visitor._id,
      status: "open",
      channel: "email",
      subject: args.subject,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      unreadByAgent: 1,
    });

    // Create message
    const content = inboundEmailContent(args.textBody, args.htmlBody);
    const messageDbId = await ctx.db.insert("messages", {
      conversationId,
      workspaceId: args.workspaceId,
      senderId: visitor._id,
      senderType: "visitor",
      content,
      channel: "email",
      emailMetadata: {
        subject: args.subject,
        from: args.originalFrom,
        to: args.to,
        messageId: args.messageId,
        attachments: args.attachments,
      },
      createdAt: now,
    });

    await scheduleIncomingTranslation(ctx, {
      workspaceId: args.workspaceId,
      messageId: messageDbId,
      content,
    });

    // Create email thread record
    await ctx.db.insert("emailThreads", {
      workspaceId: args.workspaceId,
      conversationId,
      messageId: args.messageId,
      subject: args.subject,
      normalizedSubject,
      senderEmail: originalSenderEmail,
      createdAt: now,
    });

    await emitConversationEvent(ctx, "conversation.created", conversationId);
    await emitMessageEvent(ctx, messageDbId);

    // Notify about new conversation
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, notifyNewConversationRef, {
      conversationId,
    });

    return { conversationId, messageId: messageDbId };
  },
});

// List email threads for a conversation
export const listEmailThreads = query({
  args: {
    conversationId: v.id("conversations"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      return [];
    }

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

    const limit = Math.max(1, Math.min(args.limit ?? 100, 500));

    return await ctx.db
      .query("emailThreads")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .take(limit);
  },
});

// Send email reply from agent
export const sendEmailReply = mutation({
  args: {
    conversationId: v.id("conversations"),
    agentId: v.id("users"),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    htmlBody: v.string(),
    textBody: v.optional(v.string()),
    replyToMessageId: v.optional(v.string()),
    attachments: v.optional(
      v.array(
        v.object({
          filename: v.string(),
          contentType: v.string(),
          size: v.number(),
          storageId: v.optional(v.id("_storage")),
          url: v.optional(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    if (user._id !== args.agentId) {
      throw createError("CONFLICT", "Cannot send email as another agent");
    }

    // Get conversation
    const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }
    await requirePermission(ctx, user._id, conversation.workspaceId, "conversations.reply");

    // Get agent info
    const agent = (await ctx.db.get(args.agentId)) as Doc<"users"> | null;
    if (!agent) {
      throw createError("NOT_FOUND", "Agent not found");
    }
    if (agent.workspaceId !== conversation.workspaceId) {
      throw createError("PERMISSION_DENIED", "Agent does not belong to this workspace");
    }

    // Email config of the workspace, and the address to send from (checked again now: the
    // domain may have been removed since the address was saved)
    const sending = await resolveEmailSending(ctx, conversation.workspaceId);

    // Create message record with pending status
    const dbMessageId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      workspaceId: conversation.workspaceId,
      senderId: args.agentId,
      senderType: "agent",
      content: args.htmlBody,
      channel: "email",
      deliveryStatus: "pending",
      createdAt: now,
    });
    const messageId = await queueEmailDelivery(ctx, {
      conversation,
      messageId: dbMessageId,
      sending,
      authorName: agent.name,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      subject: args.subject,
      htmlBody: args.htmlBody,
      textBody: args.textBody,
      replyToMessageId: args.replyToMessageId,
      attachments: args.attachments,
    });

    // Update conversation
    await ctx.db.patch(args.conversationId, {
      lastMessageAt: now,
      updatedAt: now,
      ...(conversation.firstResponseAt ? {} : { firstResponseAt: now }),
      unreadByVisitor: (conversation.unreadByVisitor || 0) + 1,
    });
    await assignOnAgentReply(ctx, conversation, user._id);
    await emitMessageEvent(ctx, dbMessageId);

    return { messageId: dbMessageId, emailMessageId: messageId };
  },
});

// Internal mutation to update message delivery status
export const updateDeliveryStatus = internalMutation({
  args: {
    messageId: v.id("messages"),
    status: v.union(
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("bounced"),
      v.literal("failed")
    ),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.messageId, {
      deliveryStatus: args.status,
    });
  },
});

// Internal mutation to update message delivery status by external email ID (for webhooks)
export const updateDeliveryStatusByExternalId = internalMutation({
  args: {
    externalEmailId: v.string(),
    status: v.union(v.literal("delivered"), v.literal("bounced")),
  },
  handler: async (ctx, args) => {
    // Look up the email thread by the external message ID
    const emailThread = await ctx.db
      .query("emailThreads")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.externalEmailId))
      .first();

    const message = await ctx.db
      .query("messages")
      .withIndex("by_email_message_id", (q) =>
        q.eq("emailMetadata.messageId", args.externalEmailId)
      )
      .first();

    if (!message) {
      return { updated: false, reason: "Message not found" };
    }

    if (emailThread && message.conversationId !== emailThread.conversationId) {
      return { updated: false, reason: "Message not found in conversation" };
    }

    await ctx.db.patch(message._id, {
      deliveryStatus: args.status,
    });
    return { updated: true, messageId: message._id };
  },
});

// Internal action to send email via Resend
export const sendEmailViaProvider = internalAction({
  args: {
    messageId: v.id("messages"),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    htmlBody: v.string(),
    textBody: v.optional(v.string()),
    fromName: v.string(),
    fromEmail: v.string(),
    // Jobs scheduled before #173 carry neither: they were sent through Resend
    provider: v.optional(v.union(v.literal("resend"), v.literal("ses"))),
    replyTo: v.optional(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
    emailMessageId: v.string(),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    signature: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const sesConfig = args.provider === "ses" ? getSesConfig() : null;
    const apiKey = process.env.RESEND_API_KEY;
    if (args.provider === "ses" ? !sesConfig || !args.workspaceId : !apiKey) {
      console.error(
        args.provider === "ses" ? "SES not configured" : "RESEND_API_KEY not configured"
      );
      const runMutation = getShallowRunMutation(ctx);
      await runMutation(UPDATE_DELIVERY_STATUS_REF, {
        messageId: args.messageId,
        status: "failed",
      });
      return { success: false, error: "Email service not configured" };
    }

    // Append signature if configured
    let htmlContent = args.htmlBody;
    if (args.signature) {
      htmlContent += `<br><br>--<br>${args.signature}`;
    }

    // Build headers for threading
    const headers: Record<string, string> = {
      "Message-ID": args.emailMessageId,
    };
    if (args.inReplyTo) {
      headers["In-Reply-To"] = args.inReplyTo;
    }
    if (args.references && args.references.length > 0) {
      headers["References"] = args.references.join(" ");
    }

    try {
      const from = formatFrom(args.fromName, args.fromEmail);
      if (sesConfig && args.workspaceId) {
        await sendSesEmail(sesConfig, args.workspaceId, {
          from,
          to: args.to,
          cc: args.cc,
          bcc: args.bcc,
          subject: args.subject,
          html: htmlContent,
          text: args.textBody,
          replyTo: args.replyTo ? [args.replyTo] : undefined,
          headers,
          tags: [{ name: WORKSPACE_TAG_NAME, value: args.workspaceId }],
        });
      } else {
        await new Resend(apiKey).emails.send({
          from,
          to: args.to,
          cc: args.cc,
          bcc: args.bcc,
          subject: args.subject,
          html: htmlContent,
          text: args.textBody,
          headers,
        });
      }

      const runMutation = getShallowRunMutation(ctx);
      await runMutation(UPDATE_DELIVERY_STATUS_REF, {
        messageId: args.messageId,
        status: "sent",
      });

      return { success: true };
    } catch (error) {
      console.error("Failed to send email:", error);
      const runMutation = getShallowRunMutation(ctx);
      await runMutation(UPDATE_DELIVERY_STATUS_REF, {
        messageId: args.messageId,
        status: "failed",
      });
      return { success: false, error: "Failed to send email" };
    }
  },
});
