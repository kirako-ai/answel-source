import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { getEffectiveWorkspaceAccess } from "../../billing/access";
import {
  resolveMemberEventPreference,
  resolveWorkspaceEventDefaults,
} from "../../lib/notificationPreferences";
import { memberDisplayName } from "../../lib/mentions";
import { getWorkspaceMembership } from "../../permissions";
import { getShallowRunAfter, routeEventRef, sendNotificationEmailRef } from "../functionRefs";
import {
  buildAdminAppUrl,
  buildAdminConversationInboxUrl,
  buildAdminTicketUrl,
  truncatePreview,
} from "../helpers";
import { buildMentionEmail } from "../emails";

/**
 * A teammate mentioned members in an internal note (#187). Each mentioned member gets a push
 * (routed by routeEvent) and an e-mail, each per their "mention" notification settings, with a
 * link to the conversation or the ticket. The author is never notified.
 */
export const notifyMention = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    actorUserId: v.id("users"),
    recipientUserIds: v.array(v.id("users")),
    // The note or ticket comment the mention is in: one notification per member and note
    sourceKey: v.string(),
    content: v.string(),
    conversationId: v.optional(v.id("conversations")),
    ticketId: v.optional(v.id("tickets")),
  },
  handler: async (ctx, args) => {
    const recipientUserIds = [...new Set(args.recipientUserIds)].filter(
      (userId) => userId !== args.actorUserId
    );
    if (recipientUserIds.length === 0) {
      return;
    }

    const author = await ctx.db.get(args.actorUserId);
    const authorName = memberDisplayName(author);
    const title = `${authorName} mentioned you`;
    const preview = truncatePreview(args.content, 140);
    const runAfter = getShallowRunAfter(ctx);

    // Push, per member: routeEvent applies the "mention" setting, muting and the read-only rule
    await runAfter(0, routeEventRef, {
      eventType: "mention",
      domain: args.ticketId ? "ticket" : "chat",
      audience: "agent",
      workspaceId: args.workspaceId,
      actorType: "agent",
      actorUserId: args.actorUserId,
      ...(args.conversationId ? { conversationId: args.conversationId } : {}),
      ...(args.ticketId ? { ticketId: args.ticketId } : {}),
      title,
      body: preview,
      data: {
        type: "mention",
        ...(args.conversationId ? { conversationId: args.conversationId } : {}),
        ...(args.ticketId ? { ticketId: args.ticketId } : {}),
      },
      recipientUserIds,
      eventKey: `mention:${args.sourceKey}`,
    });

    // A read-only workspace sends no e-mail, to visitors or to its team (#112)
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    if (access === "read_only") {
      return;
    }

    const link = args.conversationId
      ? buildAdminConversationInboxUrl(args.conversationId)
      : args.ticketId
        ? buildAdminTicketUrl(args.ticketId)
        : null;
    const workspace = await ctx.db.get(args.workspaceId);
    const email = buildMentionEmail({
      workspaceName: workspace?.name?.trim() || "your workspace",
      authorName,
      where: args.conversationId ? "conversation" : "ticket",
      note: truncatePreview(args.content, 1000),
      link,
      settingsUrl: buildAdminAppUrl("/settings?section=notifications"),
    });

    const workspaceDefaults = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    const mentionDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "mention");

    for (const userId of recipientUserIds) {
      if (!(await getWorkspaceMembership(ctx, userId, args.workspaceId))) {
        continue;
      }
      const recipient = await ctx.db.get(userId);
      const address = recipient?.email?.trim();
      if (!address) {
        continue;
      }
      const preference = await ctx.db
        .query("notificationPreferences")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", userId).eq("workspaceId", args.workspaceId)
        )
        .first();
      if (!resolveMemberEventPreference(preference, mentionDefaults, "mention").email) {
        continue;
      }
      await runAfter(0, sendNotificationEmailRef, {
        to: address,
        subject: email.subject,
        html: email.html,
        text: email.text,
        delivery: {
          workspaceId: args.workspaceId,
          eventKey: `mention:${args.sourceKey}`,
          dedupeKey: `mention:${args.sourceKey}:agent:${userId}:email`,
          recipientType: "agent",
          userId,
        },
      });
    }
  },
});
