import { v } from "convex/values";
import {
  DEFAULT_WIDGET_LANGUAGE,
  ticketResolvedNotificationBody,
  ticketResolvedNotificationTitle,
  ticketSubjectForVisitor,
  ticketUpdateNotificationTitle,
  toWidgetLanguage,
  type WidgetLanguage,
} from "@answel/types";
import { internalMutation, type MutationCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { getEffectiveWorkspaceAccess } from "../../billing/access";
import { memberDisplayName } from "../../lib/mentions";
import {
  resolveMemberEventPreference,
  resolveWorkspaceEventDefaults,
} from "../../lib/notificationPreferences";
import { getWorkspaceMembership } from "../../permissions";
import { buildAdminAppUrl, buildAdminTicketUrl, truncatePreview } from "../helpers";
import { buildAssignmentEmail } from "../emails";
import { ticketCommentContentForVisitor } from "../../lib/messageTranslation";
import { getShallowRunAfter, routeEventRef, sendNotificationEmailRef } from "../functionRefs";

/**
 * Language of the fixed notification texts: the language detected in the visitor's messages
 * (on the ticket or the conversation it came from), otherwise their widget language (#22),
 * otherwise English.
 */
async function languageForVisitor(
  ctx: Pick<MutationCtx, "db">,
  ticket: Doc<"tickets">
): Promise<WidgetLanguage> {
  let detectedLanguage = ticket.visitorLanguage;
  if (!detectedLanguage && ticket.conversationId) {
    const conversation = (await ctx.db.get(ticket.conversationId)) as Doc<"conversations"> | null;
    detectedLanguage = conversation?.visitorLanguage;
  }
  const visitor = ticket.visitorId
    ? ((await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null)
    : null;
  return (
    toWidgetLanguage(detectedLanguage) ??
    toWidgetLanguage(visitor?.language) ??
    DEFAULT_WIDGET_LANGUAGE
  );
}

export const notifyTicketCreated = internalMutation({
  args: {
    ticketId: v.id("tickets"),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket) return;

    let visitorInfo = "A customer";
    if (ticket.visitorId) {
      const visitor = (await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null;
      if (visitor?.name) {
        visitorInfo = visitor.name;
      } else if (visitor?.email) {
        visitorInfo = visitor.email;
      }
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_created",
      domain: "ticket",
      audience: "agent",
      workspaceId: ticket.workspaceId,
      actorType: ticket.visitorId ? "visitor" : "system",
      actorVisitorId: ticket.visitorId ?? undefined,
      ticketId: args.ticketId,
      title: "New ticket created",
      body: `${visitorInfo} submitted: ${ticket.subject}`,
      data: {
        ticketId: args.ticketId,
        type: "ticket_created",
      },
      eventKey: `ticket_created:${args.ticketId}`,
    });
  },
});

export const notifyTicketStatusChanged = internalMutation({
  args: {
    ticketId: v.id("tickets"),
    oldStatus: v.string(),
    newStatus: v.string(),
    actorUserId: v.optional(v.id("users")),
    changedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket || !ticket.visitorId) return;

    const language = await languageForVisitor(ctx, ticket);
    const subject = ticketSubjectForVisitor(ticket, language);
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_status_changed",
      domain: "ticket",
      audience: "visitor",
      workspaceId: ticket.workspaceId,
      actorType: args.actorUserId ? "agent" : "system",
      actorUserId: args.actorUserId,
      ticketId: args.ticketId,
      title: ticketUpdateNotificationTitle(language),
      body: `Your ticket "${subject}" moved to ${args.newStatus.replaceAll("_", " ")}.`,
      data: {
        ticketId: args.ticketId,
        type: "ticket_status_changed",
        oldStatus: args.oldStatus,
        newStatus: args.newStatus,
      },
      recipientVisitorIds: [ticket.visitorId],
      eventKey: `ticket_status_changed:${args.ticketId}:${args.newStatus}:${args.changedAt ?? Date.now()}`,
    });
  },
});

export const notifyTicketAssigned = internalMutation({
  args: {
    ticketId: v.id("tickets"),
    assigneeId: v.id("users"),
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    if (args.actorUserId && args.assigneeId === args.actorUserId) {
      return;
    }

    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket) return;

    let visitorInfo = "a customer";
    if (ticket.visitorId) {
      const visitor = (await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null;
      if (visitor?.name) {
        visitorInfo = visitor.name;
      } else if (visitor?.email) {
        visitorInfo = visitor.email;
      }
    }

    const eventKey = `ticket_assigned:${args.ticketId}:${args.assigneeId}`;
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_assigned",
      domain: "ticket",
      audience: "agent",
      workspaceId: ticket.workspaceId,
      actorType: args.actorUserId ? "agent" : "system",
      actorUserId: args.actorUserId,
      ticketId: args.ticketId,
      title: "Ticket assigned",
      body: `You've been assigned a ticket from ${visitorInfo}: ${ticket.subject}`,
      data: {
        ticketId: args.ticketId,
        type: "ticket_assigned",
      },
      recipientUserIds: [args.assigneeId],
      eventKey,
    });

    // A read-only workspace sends no e-mail, to visitors or to its team (#112)
    const { access } = await getEffectiveWorkspaceAccess(ctx, ticket.workspaceId);
    if (access === "read_only") {
      return;
    }

    if (!(await getWorkspaceMembership(ctx, args.assigneeId, ticket.workspaceId))) {
      return;
    }

    const assignee = await ctx.db.get(args.assigneeId);
    const address = assignee?.email?.trim();
    if (!address) {
      return;
    }

    const workspaceDefaults = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", ticket.workspaceId))
      .first();
    const assignmentDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "assignment");
    const preference = await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", args.assigneeId).eq("workspaceId", ticket.workspaceId)
      )
      .first();
    if (!resolveMemberEventPreference(preference, assignmentDefaults, "assignment").email) {
      return;
    }

    const assigner = args.actorUserId ? await ctx.db.get(args.actorUserId) : null;
    const assignerName = assigner ? memberDisplayName(assigner) : null;
    const workspace = await ctx.db.get(ticket.workspaceId);
    const subjectText = ticket.subject.trim();
    const email = buildAssignmentEmail({
      workspaceName: workspace?.name?.trim() || "your workspace",
      where: "ticket",
      assignerName,
      contactName: visitorInfo,
      preview: subjectText ? truncatePreview(subjectText, 300) : null,
      link: buildAdminTicketUrl(args.ticketId),
      settingsUrl: buildAdminAppUrl("/settings?section=notifications"),
    });

    await runAfter(0, sendNotificationEmailRef, {
      to: address,
      subject: email.subject,
      html: email.html,
      text: email.text,
      delivery: {
        workspaceId: ticket.workspaceId,
        eventKey,
        dedupeKey: `${eventKey}:agent:${args.assigneeId}:email`,
        recipientType: "agent",
        userId: args.assigneeId,
      },
    });
  },
});

export const notifyTicketComment = internalMutation({
  args: {
    ticketId: v.id("tickets"),
    commentId: v.id("ticketComments"),
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket || !ticket.visitorId) return;

    const comment = (await ctx.db.get(args.commentId)) as Doc<"ticketComments"> | null;
    if (!comment) return;

    const language = await languageForVisitor(ctx, ticket);
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_comment",
      domain: "ticket",
      audience: "visitor",
      workspaceId: ticket.workspaceId,
      actorType: args.actorUserId ? "agent" : "system",
      actorUserId: args.actorUserId,
      ticketId: args.ticketId,
      title: ticketUpdateNotificationTitle(language),
      // The version sent to the visitor when the reply was translated (#223)
      body: truncatePreview(ticketCommentContentForVisitor(comment), 120),
      data: {
        ticketId: args.ticketId,
        type: "ticket_comment",
        commentId: args.commentId,
      },
      recipientVisitorIds: [ticket.visitorId],
      eventKey: `ticket_comment:${args.commentId}`,
    });
  },
});

export const notifyTicketCustomerReply = internalMutation({
  args: {
    ticketId: v.id("tickets"),
    assigneeId: v.id("users"),
    commentId: v.optional(v.id("ticketComments")),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket) return;

    let visitorInfo = "Customer";
    if (ticket.visitorId) {
      const visitor = (await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null;
      if (visitor?.name) {
        visitorInfo = visitor.name;
      } else if (visitor?.email) {
        visitorInfo = visitor.email;
      }
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_customer_reply",
      domain: "ticket",
      audience: "agent",
      workspaceId: ticket.workspaceId,
      actorType: "visitor",
      actorVisitorId: ticket.visitorId ?? undefined,
      ticketId: args.ticketId,
      title: "Customer replied to ticket",
      body: `${visitorInfo} replied to: ${ticket.subject}`,
      data: {
        ticketId: args.ticketId,
        type: "ticket_customer_reply",
        ...(args.commentId ? { commentId: args.commentId } : {}),
      },
      recipientUserIds: [args.assigneeId],
      eventKey: args.commentId
        ? `ticket_customer_reply:${args.commentId}`
        : `ticket_customer_reply:${args.ticketId}:${args.assigneeId}`,
    });
  },
});

export const notifyTicketResolved = internalMutation({
  args: {
    ticketId: v.id("tickets"),
    resolutionSummary: v.optional(v.string()),
    actorUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket || !ticket.visitorId) return;
    // Reopened while the summary was being translated: the visitor is not told it was resolved.
    if (ticket.status !== "resolved") return;

    const language = await languageForVisitor(ctx, ticket);
    const subject = ticketSubjectForVisitor(ticket, language);
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "ticket_resolved",
      domain: "ticket",
      audience: "visitor",
      workspaceId: ticket.workspaceId,
      actorType: args.actorUserId ? "agent" : "system",
      actorUserId: args.actorUserId,
      ticketId: args.ticketId,
      title: ticketResolvedNotificationTitle(language),
      body: args.resolutionSummary
        ? truncatePreview(args.resolutionSummary, 140)
        : ticketResolvedNotificationBody(language, subject),
      data: {
        ticketId: args.ticketId,
        type: "ticket_resolved",
      },
      recipientVisitorIds: [ticket.visitorId],
      eventKey: `ticket_resolved:${args.ticketId}`,
    });
  },
});
