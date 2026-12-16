import { v } from "convex/values";
import { getEffectiveWorkspaceAccess } from "../../billing/access";
import { internalMutation, type MutationCtx, type QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { EMAIL_DEBOUNCE_MS, MAX_THREAD_MESSAGES } from "../contracts";
import {
  buildAdminAppUrl,
  buildAdminConversationInboxUrl,
  buildDebouncedEmailBatch,
  buildEmailThread,
  buildVisitorWebsiteUrl,
  isSupportSenderType,
  truncatePreview,
} from "../helpers";
import {
  buildAssignmentEmail,
  buildNewVisitorMessageEmail,
  buildSupportReplyEmail,
} from "../emails";
import { memberDisplayName } from "../../lib/mentions";
import {
  resolveMemberEventPreference,
  resolveWorkspaceEventDefaults,
} from "../../lib/notificationPreferences";
import { getWorkspaceMembership } from "../../permissions";
import {
  getMemberRecipientsForNewVisitorMessageRef,
  getShallowRunAfter,
  getShallowRunQuery,
  getVisitorRecipientsForSupportReplyRef,
  notifyNewMessageRef,
  routeEventRef,
  sendNotificationEmailRef,
} from "../functionRefs";
import {
  contentForTeam,
  contentForVisitor,
  isHiddenFromVisitor,
} from "../../lib/messageTranslation";

type SenderLookupCtx = Pick<QueryCtx | MutationCtx, "db">;

async function resolveSupportSenderLabels(
  ctx: SenderLookupCtx,
  messages: Doc<"messages">[]
): Promise<Map<string, string>> {
  const supportSenderIds = Array.from(
    new Set(
      messages
        .filter((message) => message.senderType === "agent" || message.senderType === "user")
        .map((message) => message.senderId)
    )
  );

  const supportSenderEntries = await Promise.all(
    supportSenderIds.map(async (senderId) => {
      try {
        const sender = (await ctx.db.get(senderId as Id<"users">)) as Doc<"users"> | null;
        // The thread also goes to the visitor: never show a teammate's email address.
        return [senderId, sender?.name?.trim() || "Support"] as const;
      } catch {
        return [senderId, "Support"] as const;
      }
    })
  );

  return new Map(supportSenderEntries);
}

export const notifyNewMessage = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    messageContent: v.string(),
    senderType: v.string(),
    messageId: v.optional(v.id("messages")),
    senderId: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    channel: v.optional(v.union(v.literal("chat"), v.literal("email"))),
    mode: v.optional(v.union(v.literal("send_member_email"), v.literal("send_visitor_email"))),
  },
  handler: async (ctx, args) => {
    const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
    if (!conversation) return;
    // A read-only workspace sends no e-mail, to visitors or to its team (#112)
    const { access } = await getEffectiveWorkspaceAccess(ctx, conversation.workspaceId);
    if (access === "read_only") return;
    const triggerSentAt = args.sentAt ?? Date.now();
    const truncatedContent =
      args.messageContent.length > 100
        ? `${args.messageContent.slice(0, 100)}...`
        : args.messageContent;

    if (args.mode === "send_member_email" || args.mode === "send_visitor_email") {
      const storedMessagesDesc = (await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
        .order("desc")
        .take(200)) as Doc<"messages">[];
      // Each side reads the thread in its own language (#69); the visitor does not see replies
      // still being translated
      const recentMessagesDesc = storedMessagesDesc.flatMap((message) => {
        if (args.mode === "send_visitor_email") {
          return isHiddenFromVisitor(message)
            ? []
            : [{ ...message, content: contentForVisitor(message) }];
        }
        return [{ ...message, content: contentForTeam(message) }];
      });

      const batchMessages = buildDebouncedEmailBatch({
        recentMessagesDesc: recentMessagesDesc as Doc<"messages">[],
        mode: args.mode,
        triggerMessageId: args.messageId,
        triggerSentAt,
      });

      if (batchMessages.length === 0) {
        return;
      }

      const recentThreadMessages = recentMessagesDesc
        .slice(0, MAX_THREAD_MESSAGES)
        .reverse() as Doc<"messages">[];
      const newMessageIds = new Set(batchMessages.map((message) => message._id));
      const visitor = conversation.visitorId
        ? ((await ctx.db.get(conversation.visitorId)) as Doc<"visitors"> | null)
        : null;
      const visitorLabel = visitor?.name ?? visitor?.email ?? visitor?.readableId ?? "Visitor";
      const supportSenderLabels = await resolveSupportSenderLabels(ctx, recentThreadMessages);
      const workspace = await ctx.db.get(conversation.workspaceId);
      const workspaceName = workspace?.name?.trim() || "your workspace";

      if (args.mode === "send_member_email") {
        const runQuery = getShallowRunQuery(ctx);
        const recipients = await runQuery(getMemberRecipientsForNewVisitorMessageRef, {
          workspaceId: conversation.workspaceId,
        });

        const emailTargets = recipients.decisions.filter(
          (decision): decision is (typeof recipients.decisions)[number] & { emailAddress: string } =>
            decision.emailEnabled && Boolean(decision.emailAddress)
        );
        if (emailTargets.length === 0) {
          return;
        }

        const senderName = visitor?.name ?? visitor?.email ?? "Visitor";
        const email = buildNewVisitorMessageEmail({
          workspaceName,
          senderName,
          senderEmail: visitor?.email ?? null,
          channel: args.channel ?? conversation.channel ?? "chat",
          pageUrl: buildVisitorWebsiteUrl(visitor),
          newCount: batchMessages.length,
          thread: buildEmailThread({
            messages: recentThreadMessages,
            newMessageIds,
            visitorLabel,
            visitorDetail: visitor?.name && visitor.email ? visitor.email : null,
            supportSenderLabels,
          }),
          inboxUrl: buildAdminConversationInboxUrl(args.conversationId),
          settingsUrl: buildAdminAppUrl("/settings?section=notifications"),
        });

        const triggerMessageId = args.messageId ?? batchMessages[batchMessages.length - 1]?._id;
        const eventKey = triggerMessageId
          ? `chat_message:${triggerMessageId}`
          : `chat_message:${args.conversationId}:${triggerSentAt}`;

        const runAfter = getShallowRunAfter(ctx);
        for (const target of emailTargets) {
          await runAfter(0, sendNotificationEmailRef, {
            to: target.emailAddress,
            subject: email.subject,
            html: email.html,
            text: email.text,
            delivery: {
              workspaceId: conversation.workspaceId,
              eventKey,
              dedupeKey: `${eventKey}:agent:${target.userId}:email`,
              recipientType: "agent",
              userId: target.userId,
            },
          });
        }

        return;
      }

      if (!conversation.visitorId) {
        return;
      }

      const runQuery = getShallowRunQuery(ctx);
      const visitorRecipients = await runQuery(getVisitorRecipientsForSupportReplyRef, {
        conversationId: args.conversationId,
        channel: args.channel,
      });

      if (!visitorRecipients.emailRecipient) {
        return;
      }

      // Sent on behalf of the customer: its name and colors, never answel's (#391)
      const messenger = await ctx.db
        .query("messengerSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", conversation.workspaceId))
        .first();
      const brandName = workspace?.name?.trim() || "Support";
      const email = buildSupportReplyEmail({
        brand: {
          name: brandName,
          color: messenger?.primaryColor,
          logoUrl: messenger?.logo ?? workspace?.logoUrl ?? null,
        },
        newCount: batchMessages.length,
        thread: buildEmailThread({
          messages: recentThreadMessages,
          newMessageIds,
          visitorLabel: "You",
          supportSenderLabels,
        }),
        websiteUrl: buildVisitorWebsiteUrl(visitor),
      });

      const triggerMessageId = args.messageId ?? batchMessages[batchMessages.length - 1]?._id;
      const eventKey = triggerMessageId
        ? `chat_message:${triggerMessageId}`
        : `chat_message:${args.conversationId}:${triggerSentAt}`;

      const runAfter = getShallowRunAfter(ctx);
      await runAfter(0, sendNotificationEmailRef, {
        to: visitorRecipients.emailRecipient,
        subject: email.subject,
        html: email.html,
        text: email.text,
        fromName: brandName,
        delivery: {
          workspaceId: conversation.workspaceId,
          eventKey,
          dedupeKey: `${eventKey}:visitor:${conversation.visitorId}:email`,
          recipientType: "visitor",
          visitorId: conversation.visitorId,
        },
      });

      return;
    }

    if (args.senderType === "visitor") {
      const runQuery = getShallowRunQuery(ctx);
      const recipients = await runQuery(getMemberRecipientsForNewVisitorMessageRef, {
        workspaceId: conversation.workspaceId,
      });

      if (recipients.emailRecipients.length > 0 || recipients.pushRecipients.length > 0) {
        let visitor: Doc<"visitors"> | null = null;
        let senderName = "Visitor";
        if (conversation.visitorId) {
          visitor = (await ctx.db.get(conversation.visitorId)) as Doc<"visitors"> | null;
          if (visitor?.name) {
            senderName = visitor.name;
          } else if (visitor?.email) {
            senderName = visitor.email;
          }
        }

        const runAfter = getShallowRunAfter(ctx);
        await runAfter(0, routeEventRef, {
          eventType: "chat_message",
          domain: "chat",
          audience: "agent",
          workspaceId: conversation.workspaceId,
          actorType: "visitor",
          actorVisitorId: conversation.visitorId ?? undefined,
          conversationId: args.conversationId,
          title: `New message from ${senderName}`,
          body: truncatedContent,
          data: {
            conversationId: args.conversationId,
            type: "new_message",
          },
          ...(args.messageId ? { eventKey: `chat_message:${args.messageId}` } : {}),
        });

        if (recipients.emailRecipients.length > 0) {
          await runAfter(EMAIL_DEBOUNCE_MS, notifyNewMessageRef, {
            conversationId: args.conversationId,
            messageContent: args.messageContent,
            senderType: args.senderType,
            messageId: args.messageId,
            senderId: args.senderId,
            sentAt: triggerSentAt,
            channel: args.channel,
            mode: "send_member_email",
          });
        }
      }
    }

    if (isSupportSenderType(args.senderType)) {
      if (conversation.visitorId) {
        const runQuery = getShallowRunQuery(ctx);
        const visitorRecipients = await runQuery(getVisitorRecipientsForSupportReplyRef, {
          conversationId: args.conversationId,
          channel: args.channel,
        });

        const runAfter = getShallowRunAfter(ctx);
        await runAfter(0, routeEventRef, {
          eventType: "chat_message",
          domain: "chat",
          audience: "visitor",
          workspaceId: conversation.workspaceId,
          actorType: args.senderType === "bot" ? "bot" : "agent",
          ...(args.senderType === "agent" && args.senderId
            ? { actorUserId: args.senderId as Id<"users"> }
            : {}),
          conversationId: args.conversationId,
          title: "Support",
          body: truncatedContent,
          data: {
            conversationId: args.conversationId,
            type: "new_message",
          },
          recipientVisitorIds: conversation.visitorId ? [conversation.visitorId] : undefined,
          ...(args.messageId ? { eventKey: `chat_message:${args.messageId}` } : {}),
        });

        if (visitorRecipients.emailRecipient) {
          await runAfter(EMAIL_DEBOUNCE_MS, notifyNewMessageRef, {
            conversationId: args.conversationId,
            messageContent: args.messageContent,
            senderType: args.senderType,
            messageId: args.messageId,
            senderId: args.senderId,
            sentAt: triggerSentAt,
            channel: args.channel,
            mode: "send_visitor_email",
          });
        }
      }
    }
  },
});

export const notifyNewConversation = internalMutation({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args) => {
    const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
    if (!conversation) return;

    let visitorInfo = "New visitor";
    if (conversation.visitorId) {
      const visitor = (await ctx.db.get(conversation.visitorId)) as Doc<"visitors"> | null;
      if (visitor?.name) {
        visitorInfo = visitor.name;
      } else if (visitor?.email) {
        visitorInfo = visitor.email;
      }
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "new_conversation",
      domain: "chat",
      audience: "agent",
      workspaceId: conversation.workspaceId,
      actorType: "visitor",
      actorVisitorId: conversation.visitorId ?? undefined,
      conversationId: args.conversationId,
      title: "New conversation",
      body: `${visitorInfo} started a conversation`,
      data: {
        conversationId: args.conversationId,
        type: "new_conversation",
      },
      eventKey: `new_conversation:${args.conversationId}`,
    });
  },
});

export const notifyAssignment = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    assignedAgentId: v.id("users"),
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    if (args.actorUserId && args.assignedAgentId === args.actorUserId) {
      return;
    }

    const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
    if (!conversation) return;

    let visitorInfo = "a visitor";
    if (conversation.visitorId) {
      const visitor = (await ctx.db.get(conversation.visitorId)) as Doc<"visitors"> | null;
      if (visitor?.name) {
        visitorInfo = visitor.name;
      } else if (visitor?.email) {
        visitorInfo = visitor.email;
      }
    }

    const eventKey = `assignment:${args.conversationId}:${args.assignedAgentId}`;
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "assignment",
      domain: "chat",
      audience: "agent",
      workspaceId: conversation.workspaceId,
      actorType: args.actorUserId ? "agent" : "system",
      actorUserId: args.actorUserId,
      conversationId: args.conversationId,
      title: "Conversation assigned",
      body: `You've been assigned a conversation with ${visitorInfo}`,
      data: {
        conversationId: args.conversationId,
        type: "assignment",
      },
      recipientUserIds: [args.assignedAgentId],
      eventKey,
    });

    // A read-only workspace sends no e-mail, to visitors or to its team (#112)
    const { access } = await getEffectiveWorkspaceAccess(ctx, conversation.workspaceId);
    if (access === "read_only") {
      return;
    }

    if (!(await getWorkspaceMembership(ctx, args.assignedAgentId, conversation.workspaceId))) {
      return;
    }

    const assignee = await ctx.db.get(args.assignedAgentId);
    const address = assignee?.email?.trim();
    if (!address) {
      return;
    }

    const workspaceDefaults = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", conversation.workspaceId))
      .first();
    const assignmentDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "assignment");
    const preference = await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", args.assignedAgentId).eq("workspaceId", conversation.workspaceId)
      )
      .first();
    if (!resolveMemberEventPreference(preference, assignmentDefaults, "assignment").email) {
      return;
    }

    const assigner = args.actorUserId ? await ctx.db.get(args.actorUserId) : null;
    const assignerName = assigner ? memberDisplayName(assigner) : null;
    const workspace = await ctx.db.get(conversation.workspaceId);
    const latestMessage = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .first();
    const latestText = latestMessage ? contentForTeam(latestMessage).trim() : "";
    const email = buildAssignmentEmail({
      workspaceName: workspace?.name?.trim() || "your workspace",
      where: "conversation",
      assignerName,
      contactName: visitorInfo,
      preview: latestText ? truncatePreview(latestText, 300) : null,
      link: buildAdminConversationInboxUrl(args.conversationId),
      settingsUrl: buildAdminAppUrl("/settings?section=notifications"),
    });

    await runAfter(0, sendNotificationEmailRef, {
      to: address,
      subject: email.subject,
      html: email.html,
      text: email.text,
      delivery: {
        workspaceId: conversation.workspaceId,
        eventKey,
        dedupeKey: `${eventKey}:agent:${args.assignedAgentId}:email`,
        recipientType: "agent",
        userId: args.assignedAgentId,
      },
    });
  },
});
