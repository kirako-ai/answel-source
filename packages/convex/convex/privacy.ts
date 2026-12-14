import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import { isWorkspaceOwner } from "./permissions";
import { startDataDeletion } from "./dataDeletion";
import { createError, throwNotFound } from "./utils/errors";

/**
 * Export and deletion of a visitor's data and of a workspace (#60), for the customer's GDPR
 * obligations (DPA, sections 8.2 and 12). Deletions run in the background: see `dataDeletion.ts`.
 */

// Caps that keep one visitor export within Convex's per-query read limits
const EXPORT_MAX_CONVERSATIONS = 200;
const EXPORT_MAX_MESSAGES_PER_CONVERSATION = 2000;
const EXPORT_MAX_ROWS = 2000;

async function visitorWorkspaceId(
  ctx: QueryCtx,
  args: { visitorId: Id<"visitors"> }
): Promise<Id<"workspaces"> | null> {
  return (await ctx.db.get(args.visitorId))?.workspaceId ?? null;
}

async function exportAttachments(ctx: QueryCtx, ids: Array<Id<"supportAttachments">> | undefined) {
  const files = [];
  for (const id of ids ?? []) {
    const attachment = await ctx.db.get(id);
    if (!attachment) continue;
    files.push({
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      size: attachment.size,
      url: await ctx.storage.getUrl(attachment.storageId),
    });
  }
  return files;
}

/** Everything answel holds about one visitor, as one JSON document. */
export const exportVisitorData = authQuery({
  args: { visitorId: v.id("visitors") },
  permission: "data.export",
  resolveWorkspaceId: visitorWorkspaceId,
  handler: async (ctx, args) => {
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      throwNotFound("Visitor");
    }
    return await buildVisitorExport(ctx, visitor);
  },
});

/** The export document of a visitor. Shared with the public API (#33). */
export async function buildVisitorExport(ctx: QueryCtx, visitor: Doc<"visitors">) {
  const visitorId = visitor._id;
  let truncated = false;

  const conversationDocs = await ctx.db
    .query("conversations")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_CONVERSATIONS + 1);
  truncated ||= conversationDocs.length > EXPORT_MAX_CONVERSATIONS;
  const conversations = [];
  for (const conversation of conversationDocs.slice(0, EXPORT_MAX_CONVERSATIONS)) {
    const messageDocs = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .take(EXPORT_MAX_MESSAGES_PER_CONVERSATION + 1);
    truncated ||= messageDocs.length > EXPORT_MAX_MESSAGES_PER_CONVERSATION;
    const messages = [];
    for (const message of messageDocs.slice(0, EXPORT_MAX_MESSAGES_PER_CONVERSATION)) {
      messages.push({
        id: message._id,
        createdAt: message.createdAt,
        senderType: message.senderType,
        channel: message.channel,
        content: message.content,
        email: message.emailMetadata
          ? {
              subject: message.emailMetadata.subject,
              from: message.emailMetadata.from,
              to: message.emailMetadata.to,
              cc: message.emailMetadata.cc,
            }
          : undefined,
        attachments: await exportAttachments(ctx, message.attachmentIds),
      });
    }
    const csat = await ctx.db
      .query("csatResponses")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .collect();
    conversations.push({
      id: conversation._id,
      createdAt: conversation.createdAt,
      status: conversation.status,
      channel: conversation.channel,
      subject: conversation.subject,
      messages,
      satisfactionRatings: csat.map((rating) => ({
        createdAt: rating.createdAt,
        rating: rating.rating,
        comment: rating.feedback,
      })),
    });
  }

  const ticketDocs = await ctx.db
    .query("tickets")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_ROWS);
  const tickets = [];
  for (const ticket of ticketDocs) {
    const comments = await ctx.db
      .query("ticketComments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", ticket._id))
      .take(EXPORT_MAX_ROWS);
    tickets.push({
      id: ticket._id,
      createdAt: ticket.createdAt,
      subject: ticket.subject,
      description: ticket.description,
      status: ticket.status,
      formData: ticket.formData,
      comments: await Promise.all(
        comments
          .filter((comment) => !comment.isInternal)
          .map(async (comment) => ({
            createdAt: comment.createdAt,
            authorType: comment.authorType,
            content: comment.content,
            attachments: await exportAttachments(ctx, comment.attachmentIds),
          }))
      ),
      attachments: await exportAttachments(ctx, ticket.attachmentIds),
    });
  }

  const events = await ctx.db
    .query("events")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_ROWS + 1);
  truncated ||= events.length > EXPORT_MAX_ROWS;
  const surveyResponses = await ctx.db
    .query("surveyResponses")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_ROWS);
  const articleFeedback = await ctx.db
    .query("articleFeedback")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_ROWS);
  // Contact details left with the visitor agent (#252)
  const leads = await ctx.db
    .query("visitorLeads")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .take(EXPORT_MAX_ROWS);

  return {
    exportedAt: Date.now(),
    // Some lists were cut at their cap: ask support for a complete export
    truncated,
    visitor: {
      id: visitor._id,
      readableId: visitor.readableId,
      createdAt: visitor.createdAt,
      firstSeenAt: visitor.firstSeenAt,
      lastSeenAt: visitor.lastSeenAt,
      name: visitor.name,
      email: visitor.email,
      externalUserId: visitor.externalUserId,
      location: visitor.location,
      device: visitor.device,
      referrer: visitor.referrer,
      currentUrl: visitor.currentUrl,
      customAttributes: visitor.customAttributes,
    },
    conversations,
    tickets,
    events: events.slice(0, EXPORT_MAX_ROWS).map((event) => ({
      createdAt: event.timestamp,
      name: event.name,
      type: event.eventType,
      url: event.url,
      properties: event.properties,
    })),
    surveyResponses: surveyResponses.map((response) => ({
      createdAt: response._creationTime,
      surveyId: response.surveyId,
      answers: response.answers,
      status: response.status,
    })),
    articleFeedback: articleFeedback.map((feedback) => ({
      createdAt: feedback.createdAt,
      updatedAt: feedback.updatedAt,
      articleId: feedback.articleId,
      helpful: feedback.helpful,
    })),
    leads: leads.map((lead) => ({
      createdAt: lead.createdAt,
      updatedAt: lead.updatedAt,
      conversationId: lead.conversationId,
      email: lead.email,
      name: lead.name,
      need: lead.need,
      bookingClickedAt: lead.bookingClickedAt,
    })),
  };
}

/** Delete a visitor and all their data, files included. Runs in the background. */
export const deleteVisitorData = authMutation({
  args: { visitorId: v.id("visitors") },
  permission: "data.delete",
  resolveWorkspaceId: visitorWorkspaceId,
  handler: async (ctx, args) => {
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      throwNotFound("Visitor");
    }
    const jobId = await startDataDeletion(ctx, {
      scope: "visitor",
      workspaceId: visitor.workspaceId,
      visitorId: visitor._id,
      reason: "visitor_request",
      requestedBy: ctx.user._id,
    });
    return { jobId };
  },
});

/**
 * Delete the workspace and everything in it, at its owner's request (terms, section 11.6).
 * The owner types the workspace name to confirm. Its Stripe subscription is canceled.
 */
export const deleteWorkspace = authMutation({
  args: { workspaceId: v.id("workspaces"), confirmName: v.string() },
  permission: "data.delete",
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throwNotFound("Workspace");
    }
    if (!(await isWorkspaceOwner(ctx, ctx.user._id, args.workspaceId))) {
      throw createError("PERMISSION_DENIED", "Only the workspace owner can delete it");
    }
    if (args.confirmName.trim() !== workspace.name.trim()) {
      throw createError("INVALID_INPUT", "The workspace name does not match");
    }
    const jobId = await startDataDeletion(ctx, {
      scope: "workspace",
      workspaceId: args.workspaceId,
      reason: "workspace_request",
      requestedBy: ctx.user._id,
    });
    return { jobId };
  },
});

// Tables exported with the workspace, read through their `by_workspace` index. Tables that
// hold secrets (sign-in tokens, e-mail provider settings) or only internal state are left out.
export const WORKSPACE_EXPORT_TABLES = [
  "visitors",
  "conversations",
  "tickets",
  "events",
  "surveyResponses",
  "csatResponses",
  "articles",
  "articleDailyStats",
  "articleStatsTotals",
  "helpCenterSearchDaily",
  "articleTranslations",
  "collections",
  "internalArticles",
  "snippets",
  "tags",
  "segments",
  "tours",
  "tourSteps",
  "tooltips",
  "surveys",
  "carousels",
  "outboundMessages",
  "checklists",
  "emailCampaigns",
  "emailTemplates",
  "emailSendingDomains",
  "emailSenders",
  "emailSuppressions",
  "pushCampaigns",
  "series",
  "ticketForms",
  "contentFolders",
  "workspaceMembers",
  "messengerSettings",
  "aiAgentSettings",
  "officeHours",
  "assignmentRules",
  "autoTagRules",
  "commonIssueButtons",
  "visitorAgentSettings",
  "websiteSources",
  "visitorLeads",
  "auditLogs",
] as const;

export type WorkspaceExportTable = (typeof WORKSPACE_EXPORT_TABLES)[number];

const workspaceExportTableValidator = v.union(
  ...WORKSPACE_EXPORT_TABLES.map((table) => v.literal(table))
);

const EXPORT_PAGE_SIZE = 50;

/**
 * One page of one table of the workspace export. The app starts without `table`, then follows
 * `continueCursor` and `nextTable` until `nextTable` is null, and assembles the JSON file in the
 * browser. Conversations carry their messages and internal notes, tickets their comments.
 */
export const exportWorkspaceDataPage = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    table: v.optional(workspaceExportTableValidator),
    paginationOpts: paginationOptsValidator,
  },
  permission: "data.export",
  handler: async (ctx, args) => {
    const table = args.table ?? WORKSPACE_EXPORT_TABLES[0];
    // Conversations and tickets carry their messages and comments: smaller pages
    const pageSize = table === "conversations" || table === "tickets" ? 10 : EXPORT_PAGE_SIZE;
    // Every table in WORKSPACE_EXPORT_TABLES has a `by_workspace` index on `workspaceId`
    // (covered by a test); TypeScript cannot check an index name over a union of tables.
    const result = await ctx.db
      .query(table as "tags")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, pageSize),
      });
    const nextTable = result.isDone
      ? (WORKSPACE_EXPORT_TABLES[WORKSPACE_EXPORT_TABLES.indexOf(table) + 1] ?? null)
      : table;

    let rows: unknown[] = result.page;
    if (table === "conversations") {
      rows = [];
      for (const doc of result.page as unknown as Array<Doc<"conversations">>) {
        const messages = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", doc._id))
          .take(EXPORT_MAX_MESSAGES_PER_CONVERSATION);
        const internalNotes = await ctx.db
          .query("conversationNotes")
          .withIndex("by_conversation", (q) => q.eq("conversationId", doc._id))
          .take(EXPORT_MAX_MESSAGES_PER_CONVERSATION);
        rows.push({ ...doc, messages, internalNotes });
      }
    } else if (table === "tickets") {
      rows = [];
      for (const doc of result.page as unknown as Array<Doc<"tickets">>) {
        const comments = await ctx.db
          .query("ticketComments")
          .withIndex("by_ticket", (q) => q.eq("ticketId", doc._id))
          .take(EXPORT_MAX_ROWS);
        rows.push({ ...doc, comments });
      }
    }
    return {
      table,
      rows,
      continueCursor: result.continueCursor,
      isDone: result.isDone,
      nextTable,
    };
  },
});
