import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { resolveVisitorFromSession } from "./widgetSessions";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission, requirePermission } from "./permissions";
import {
  bindStagedSupportAttachments,
  loadSupportAttachmentDescriptorMap,
  materializeSupportAttachmentDescriptors,
  type SupportAttachmentDescriptor,
} from "./supportAttachments";
import { supportAttachmentIdArrayValidator } from "./supportAttachmentTypes";
import { formDataValidator } from "./validators";
import { authMutation, authQuery } from "./lib/authWrappers";
import { createError } from "./utils/errors";
import {
  loadMentionNames,
  scheduleMentionNotifications,
  toNoteMentions,
  validateMentionedUserIds,
} from "./lib/mentions";
import { resolutionSummaryForVisitor, toVisitorTicketComments } from "./lib/messageTranslation";
import { emitTicketCommented, emitTicketEvent } from "./webhooks/emit";
import {
  getTicketOutgoingTranslation,
  scheduleIncomingTranslation,
  scheduleOutgoingTranslation,
} from "./translation";

/** Subject of a ticket made from a conversation that has none; the widget words it itself. */
export const DEFAULT_TICKET_SUBJECT = "Ticket from conversation";

type TicketCreatedNotificationArgs = {
  ticketId: Id<"tickets">;
};

type TicketStatusChangedNotificationArgs = {
  ticketId: Id<"tickets">;
  oldStatus: string;
  newStatus: string;
  actorUserId?: Id<"users">;
  changedAt?: number;
};

type TicketAssignedNotificationArgs = {
  ticketId: Id<"tickets">;
  assigneeId: Id<"users">;
  actorUserId?: Id<"users">;
};

type TicketCommentNotificationArgs = {
  ticketId: Id<"tickets">;
  commentId: Id<"ticketComments">;
  actorUserId?: Id<"users">;
};

type TicketCustomerReplyNotificationArgs = {
  ticketId: Id<"tickets">;
  assigneeId: Id<"users">;
  commentId?: Id<"ticketComments">;
};

type TicketResolvedNotificationArgs = {
  ticketId: Id<"tickets">;
  resolutionSummary?: string;
  actorUserId?: Id<"users">;
};

type TicketNotificationRef<Args extends Record<string, unknown>> = FunctionReference<
  "mutation",
  "public" | "internal",
  Args,
  unknown
>;

const NOTIFY_TICKET_CREATED_REF = makeFunctionReference<
  "mutation",
  TicketCreatedNotificationArgs,
  unknown
>("notifications:notifyTicketCreated") as TicketNotificationRef<TicketCreatedNotificationArgs>;
const NOTIFY_TICKET_STATUS_CHANGED_REF = makeFunctionReference<
  "mutation",
  TicketStatusChangedNotificationArgs,
  unknown
>(
  "notifications:notifyTicketStatusChanged"
) as TicketNotificationRef<TicketStatusChangedNotificationArgs>;
const NOTIFY_TICKET_ASSIGNED_REF = makeFunctionReference<
  "mutation",
  TicketAssignedNotificationArgs,
  unknown
>("notifications:notifyTicketAssigned") as TicketNotificationRef<TicketAssignedNotificationArgs>;
const NOTIFY_TICKET_COMMENT_REF = makeFunctionReference<
  "mutation",
  TicketCommentNotificationArgs,
  unknown
>("notifications:notifyTicketComment") as TicketNotificationRef<TicketCommentNotificationArgs>;
const NOTIFY_TICKET_CUSTOMER_REPLY_REF = makeFunctionReference<
  "mutation",
  TicketCustomerReplyNotificationArgs,
  unknown
>(
  "notifications:notifyTicketCustomerReply"
) as TicketNotificationRef<TicketCustomerReplyNotificationArgs>;
const NOTIFY_TICKET_RESOLVED_REF = makeFunctionReference<
  "mutation",
  TicketResolvedNotificationArgs,
  unknown
>("notifications:notifyTicketResolved") as TicketNotificationRef<TicketResolvedNotificationArgs>;

function getShallowRunAfter(ctx: Pick<MutationCtx, "scheduler">) {
  return ctx.scheduler.runAfter as (
    delayMs: number,
    functionRef: TicketNotificationRef<Record<string, unknown>>,
    args: Record<string, unknown>
  ) => Promise<Id<"_scheduled_functions">>;
}

async function scheduleTicketCreatedNotification(
  ctx: MutationCtx,
  args: TicketCreatedNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_CREATED_REF, args);
}

async function scheduleTicketStatusChangedNotification(
  ctx: MutationCtx,
  args: TicketStatusChangedNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_STATUS_CHANGED_REF, args);
}

async function scheduleTicketAssignedNotification(
  ctx: MutationCtx,
  args: TicketAssignedNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_ASSIGNED_REF, args);
}

async function scheduleTicketCommentNotification(
  ctx: MutationCtx,
  args: TicketCommentNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_COMMENT_REF, args);
}

async function scheduleTicketCustomerReplyNotification(
  ctx: MutationCtx,
  args: TicketCustomerReplyNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_CUSTOMER_REPLY_REF, args);
}

async function scheduleTicketResolvedNotification(
  ctx: MutationCtx,
  args: TicketResolvedNotificationArgs
): Promise<void> {
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, NOTIFY_TICKET_RESOLVED_REF, args);
}

const ticketStatusValidator = v.union(
  v.literal("submitted"),
  v.literal("in_progress"),
  v.literal("waiting_on_customer"),
  v.literal("resolved")
);

const ticketPriorityValidator = v.union(
  v.literal("low"),
  v.literal("normal"),
  v.literal("high"),
  v.literal("urgent")
);

type TicketAccessArgs = {
  visitorId?: Id<"visitors">;
  sessionToken?: string;
};

type TicketAccessResult =
  | { accessType: "agent"; userId: Id<"users"> }
  | { accessType: "visitor"; visitorId: Id<"visitors"> };

type WorkspaceTicketAccessArgs = {
  workspaceId: Id<"workspaces">;
  visitorId?: Id<"visitors">;
  sessionToken?: string;
  permission: "conversations.read" | "conversations.reply";
};

type WorkspaceTicketAccessResult =
  | { accessType: "agent"; userId: Id<"users">; visitorId?: Id<"visitors"> }
  | { accessType: "visitor"; visitorId: Id<"visitors"> };

async function requireWorkspaceTicketAccess(
  ctx: QueryCtx | MutationCtx,
  args: WorkspaceTicketAccessArgs
): Promise<WorkspaceTicketAccessResult> {
  const authUser = await getAuthenticatedUserFromSession(ctx);
  if (authUser) {
    await requirePermission(ctx, authUser._id, args.workspaceId, args.permission);
    return {
      accessType: "agent",
      userId: authUser._id,
      visitorId: args.visitorId,
    };
  }

  const resolved = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: args.workspaceId,
  });
  if (args.visitorId && args.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized to access this ticket");
  }

  return { accessType: "visitor", visitorId: resolved.visitorId };
}

async function getTicketDirectoryAccessStatus(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<{ status: "ok"; userId: Id<"users"> } | { status: "unauthenticated" | "forbidden" }> {
  const user = await getAuthenticatedUserFromSession(ctx);
  if (!user) {
    return { status: "unauthenticated" };
  }

  const canRead = await hasPermission(ctx, user._id, workspaceId, "conversations.read");
  if (!canRead) {
    return { status: "forbidden" };
  }

  return { status: "ok", userId: user._id };
}

type AttachmentCarrier = {
  attachmentIds?: readonly Id<"supportAttachments">[];
};

async function withSupportAttachments<T extends AttachmentCarrier>(
  ctx: Pick<QueryCtx, "db" | "storage">,
  records: readonly T[]
): Promise<Array<T & { attachments: SupportAttachmentDescriptor[] }>> {
  const descriptorMap = await loadSupportAttachmentDescriptorMap(
    ctx,
    records.flatMap((record) => record.attachmentIds ?? [])
  );

  return records.map((record) => ({
    ...record,
    attachments: materializeSupportAttachmentDescriptors(record.attachmentIds, descriptorMap),
  }));
}

function getSupportAttachmentActor(access: WorkspaceTicketAccessResult) {
  return access.accessType === "agent"
    ? { accessType: "agent" as const, userId: access.userId }
    : { accessType: "visitor" as const, visitorId: access.visitorId };
}

async function listTicketsWithEnrichment(
  ctx: QueryCtx,
  args: {
    workspaceId: Id<"workspaces">;
    status?: "submitted" | "in_progress" | "waiting_on_customer" | "resolved";
    assigneeId?: Id<"users">;
  }
) {
  let tickets;

  if (args.status) {
    tickets = await ctx.db
      .query("tickets")
      .withIndex("by_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", args.status!)
      )
      .order("desc")
      .collect();
  } else if (args.assigneeId) {
    tickets = await ctx.db
      .query("tickets")
      .withIndex("by_assignee", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("assigneeId", args.assigneeId!)
      )
      .order("desc")
      .collect();
  } else {
    tickets = await ctx.db
      .query("tickets")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .collect();
  }

  const visitorIds: Id<"visitors">[] = Array.from(
    new Set(
      tickets
        .map((ticket) => ticket.visitorId)
        .filter((id): id is Id<"visitors"> => typeof id === "string")
    )
  );
  const assigneeIds: Id<"users">[] = Array.from(
    new Set(
      tickets
        .map((ticket) => ticket.assigneeId)
        .filter((id): id is Id<"users"> => typeof id === "string")
    )
  );

  const [visitorEntries, assigneeEntries] = await Promise.all([
    Promise.all(
      visitorIds.map(async (id) => {
        const visitor = (await ctx.db.get(id)) as Doc<"visitors"> | null;
        return [id, visitor] as const;
      })
    ),
    Promise.all(
      assigneeIds.map(async (id) => {
        const assignee = (await ctx.db.get(id)) as Doc<"users"> | null;
        return [id, assignee] as const;
      })
    ),
  ]);

  const visitorsById = new Map(visitorEntries);
  const assigneesById = new Map(assigneeEntries);
  const ticketsWithAttachments = await withSupportAttachments(ctx, tickets);

  return ticketsWithAttachments.map((ticket) => ({
    ...ticket,
    visitor: ticket.visitorId ? (visitorsById.get(ticket.visitorId) ?? null) : null,
    assignee: ticket.assigneeId ? (assigneesById.get(ticket.assigneeId) ?? null) : null,
  }));
}

/** True when the ticket still carries the automatic subject filled in on conversion. */
function hasDefaultTicketSubject(
  ticket: Pick<Doc<"tickets">, "defaultSubject" | "conversationId" | "subject">
): boolean {
  return Boolean(
    ticket.defaultSubject ||
      (ticket.conversationId && ticket.subject === DEFAULT_TICKET_SUBJECT)
  );
}

/** The latest resolution comment of a ticket, whose translation the visitor reads (#223). */
function findResolutionComment(
  comments: readonly Doc<"ticketComments">[]
): Doc<"ticketComments"> | null {
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    if (comments[index].systemEvent === "resolved") {
      return comments[index];
    }
  }
  return null;
}

async function loadResolutionComment(
  ctx: Pick<QueryCtx, "db">,
  ticketId: Id<"tickets">
): Promise<Doc<"ticketComments"> | null> {
  for await (const comment of ctx.db
    .query("ticketComments")
    .withIndex("by_ticket", (q) => q.eq("ticketId", ticketId))
    .order("desc")) {
    if (comment.systemEvent === "resolved") {
      return comment;
    }
  }
  return null;
}

async function requireTicketReadAccess(
  ctx: QueryCtx | MutationCtx,
  ticket: Doc<"tickets">,
  args: TicketAccessArgs
): Promise<TicketAccessResult> {
  const authUser = await getAuthenticatedUserFromSession(ctx);
  if (authUser) {
    await requirePermission(ctx, authUser._id, ticket.workspaceId, "conversations.read");
    return { accessType: "agent", userId: authUser._id };
  }

  const resolved = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: ticket.workspaceId,
  });
  if (args.visitorId && args.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized to access this ticket");
  }
  if (!ticket.visitorId || ticket.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized to access this ticket");
  }

  return { accessType: "visitor", visitorId: resolved.visitorId };
}

export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    subject: v.string(),
    description: v.optional(v.string()),
    attachmentIds: v.optional(supportAttachmentIdArrayValidator),
    priority: v.optional(ticketPriorityValidator),
    formId: v.optional(v.id("ticketForms")),
    formData: v.optional(formDataValidator),
  },
  handler: async (ctx, args) => {
    const access = await requireWorkspaceTicketAccess(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
      permission: "conversations.reply",
    });
    const resolvedVisitorId = access.visitorId;

    if (resolvedVisitorId) {
      const visitor = (await ctx.db.get(resolvedVisitorId)) as Doc<"visitors"> | null;
      if (!visitor || visitor.workspaceId !== args.workspaceId) {
        throw createError("NOT_FOUND", "Visitor not found in workspace");
      }
    }

    return await createTicketRecord(ctx, {
      workspaceId: args.workspaceId,
      visitorId: resolvedVisitorId,
      subject: args.subject,
      description: args.description,
      priority: args.priority,
      formId: args.formId,
      formData: args.formData,
      attachmentIds: args.attachmentIds,
      attachmentActor: getSupportAttachmentActor(access),
    });
  },
});

export const update = authMutation({
  args: {
    id: v.id("tickets"),
    status: v.optional(ticketStatusValidator),
    priority: v.optional(ticketPriorityValidator),
    assigneeId: v.optional(v.id("users")),
    teamId: v.optional(v.string()),
  },
  permission: "conversations.reply",
  resolveWorkspaceId: async (ctx, args) => {
    const ticket = await ctx.db.get(args.id);
    return ticket?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.id)) as Doc<"tickets"> | null;
    if (!ticket) {
      throw createError("NOT_FOUND", "Ticket not found");
    }

    await updateTicketRecord(ctx, ticket, args, ctx.user._id);
    return args.id;
  },
});

export const list = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.optional(ticketStatusValidator),
    assigneeId: v.optional(v.id("users")),
  },
  permission: "conversations.read",
  handler: async (ctx, args) => {
    return listTicketsWithEnrichment(ctx, args);
  },
});

export const listForAdminView = query({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.optional(ticketStatusValidator),
    assigneeId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const access = await getTicketDirectoryAccessStatus(ctx, args.workspaceId);
    if (access.status !== "ok") {
      return {
        status: access.status,
        tickets: [],
      };
    }

    const tickets = await listTicketsWithEnrichment(ctx, args);
    return {
      status: "ok" as const,
      tickets,
    };
  },
});

export const get = query({
  args: {
    id: v.id("tickets"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.id)) as Doc<"tickets"> | null;
    if (!ticket) return null;

    const access = await requireTicketReadAccess(ctx, ticket, {
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    let visitor: Doc<"visitors"> | null = null;
    if (ticket.visitorId) {
      visitor = (await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null;
    }

    let assignee: Doc<"users"> | null = null;
    if (ticket.assigneeId) {
      assignee = (await ctx.db.get(ticket.assigneeId)) as Doc<"users"> | null;
    }

    let conversation: Doc<"conversations"> | null = null;
    if (ticket.conversationId) {
      conversation = (await ctx.db.get(ticket.conversationId)) as Doc<"conversations"> | null;
    }

    const comments = (await ctx.db
      .query("ticketComments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", args.id))
      .order("asc")
      .collect()) as Doc<"ticketComments">[];

    const [ticketWithAttachments] = await withSupportAttachments(ctx, [ticket]);
    const commentsWithAttachments = await withSupportAttachments(ctx, comments);

    if (access.accessType === "visitor") {
      const visitorLanguage = ticket.visitorLanguage ?? conversation?.visitorLanguage;
      // The visitor reads team comments in their language, once sent (#223, #386)
      return {
        ...ticketWithAttachments,
        ...(hasDefaultTicketSubject(ticket) ? { defaultSubject: true } : {}),
        ...(visitorLanguage ? { visitorLanguage } : {}),
        resolutionSummary: resolutionSummaryForVisitor(ticket, findResolutionComment(comments)),
        visitor,
        // Only what a visitor may see of the teammate: never their email, role or account fields
        assignee: assignee ? { name: assignee.name ?? null } : null,
        comments: toVisitorTicketComments(commentsWithAttachments),
      };
    }

    return {
      ...ticketWithAttachments,
      visitor,
      assignee,
      conversation,
      comments: commentsWithAttachments,
    };
  },
});

export const getForAdminView = query({
  args: {
    id: v.id("tickets"),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.id)) as Doc<"tickets"> | null;
    if (!ticket) {
      return {
        status: "not_found" as const,
        ticket: null,
      };
    }

    const access = await getTicketDirectoryAccessStatus(ctx, ticket.workspaceId);
    if (access.status !== "ok") {
      return {
        status: access.status,
        ticket: null,
      };
    }

    let visitor: Doc<"visitors"> | null = null;
    if (ticket.visitorId) {
      visitor = (await ctx.db.get(ticket.visitorId)) as Doc<"visitors"> | null;
    }

    let assignee: Doc<"users"> | null = null;
    if (ticket.assigneeId) {
      assignee = (await ctx.db.get(ticket.assigneeId)) as Doc<"users"> | null;
    }

    let conversation: Doc<"conversations"> | null = null;
    if (ticket.conversationId) {
      conversation = (await ctx.db.get(ticket.conversationId)) as Doc<"conversations"> | null;
    }

    const comments = (await ctx.db
      .query("ticketComments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", args.id))
      .order("asc")
      .collect()) as Doc<"ticketComments">[];
    const [ticketWithAttachments] = await withSupportAttachments(ctx, [ticket]);
    const commentsWithAttachments = await withSupportAttachments(ctx, comments);
    // Teammates mentioned in internal notes (#187); this view is for members only
    const mentionNames = await loadMentionNames(
      ctx,
      comments.map((comment) => comment.mentionedUserIds)
    );

    return {
      status: "ok" as const,
      ticket: {
        ...ticketWithAttachments,
        visitor,
        assignee,
        conversation,
        comments: commentsWithAttachments.map((comment) => ({
          ...comment,
          mentions: toNoteMentions(comment.mentionedUserIds, mentionNames),
        })),
      },
    };
  },
});

export const getByConversation = authQuery({
  args: {
    conversationId: v.id("conversations"),
  },
  permission: "conversations.read",
  resolveWorkspaceId: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    return conversation?.workspaceId ?? null;
  },
  allowMissingWorkspace: true,
  handler: async (
    ctx,
    args
  ): Promise<{
    _id: Id<"tickets">;
    subject: string;
    status: Doc<"tickets">["status"];
    priority: Doc<"tickets">["priority"];
  } | null> => {
    if (!(await ctx.db.get(args.conversationId))) {
      return null;
    }

    const ticket = await ctx.db
      .query("tickets")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .first();

    if (!ticket) {
      return null;
    }

    return {
      _id: ticket._id,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
    };
  },
});

export const convertFromConversation = authMutation({
  args: {
    conversationId: v.id("conversations"),
    subject: v.optional(v.string()),
    description: v.optional(v.string()),
    priority: v.optional(ticketPriorityValidator),
  },
  permission: "conversations.reply",
  resolveWorkspaceId: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    return conversation?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const conversation = (await ctx.db.get(args.conversationId)) as Doc<"conversations"> | null;
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }

    return await convertConversationToTicket(ctx, conversation, args);
  },
});

export const addComment = mutation({
  args: {
    ticketId: v.id("tickets"),
    visitorId: v.optional(v.id("visitors")),
    content: v.string(),
    attachmentIds: v.optional(supportAttachmentIdArrayValidator),
    isInternal: v.optional(v.boolean()),
    // Teammates mentioned with @ (#187): internal notes only
    mentionedUserIds: v.optional(v.array(v.id("users"))),
    authorId: v.optional(v.string()),
    authorType: v.optional(v.union(v.literal("agent"), v.literal("visitor"), v.literal("system"))),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket) {
      throw createError("NOT_FOUND", "Ticket not found");
    }

    const access = await requireWorkspaceTicketAccess(ctx, {
      workspaceId: ticket.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
      permission: "conversations.reply",
    });
    let authorId: string;
    let authorType: "agent" | "visitor";
    let isInternal: boolean;

    if (access.accessType === "agent") {
      authorId = access.userId;
      authorType = "agent";
      isInternal = args.isInternal ?? false;
    } else {
      if (!ticket.visitorId || ticket.visitorId !== access.visitorId) {
        throw createError("PERMISSION_DENIED", "Not authorized to comment on this ticket");
      }
      authorId = access.visitorId;
      authorType = "visitor";
      isInternal = false;
    }

    return await insertTicketComment(ctx, ticket, {
      authorId,
      authorType,
      content: args.content,
      isInternal,
      mentionedUserIds: args.mentionedUserIds,
      attachmentIds: args.attachmentIds,
      attachmentActor: getSupportAttachmentActor(access),
    });
  },
});

export const resolve = authMutation({
  args: {
    id: v.id("tickets"),
    resolutionSummary: v.optional(v.string()),
  },
  permission: "conversations.reply",
  resolveWorkspaceId: async (ctx, args) => {
    const ticket = await ctx.db.get(args.id);
    return ticket?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.id)) as Doc<"tickets"> | null;
    if (!ticket) {
      throw createError("NOT_FOUND", "Ticket not found");
    }

    await resolveTicketRecord(ctx, ticket, args.resolutionSummary, ctx.user._id);
    return args.id;
  },
});

export const listByVisitor = query({
  args: {
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const access = await requireWorkspaceTicketAccess(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
      permission: "conversations.read",
    });
    const resolvedVisitorId = access.visitorId;

    if (!resolvedVisitorId) {
      return [];
    }

    const visitor = (await ctx.db.get(resolvedVisitorId)) as Doc<"visitors"> | null;
    if (!visitor || visitor.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Visitor not found in workspace");
    }

    const tickets = (await ctx.db
      .query("tickets")
      .withIndex("by_visitor", (q) => q.eq("visitorId", resolvedVisitorId!))
      .order("desc")
      .collect()) as Doc<"tickets">[];

    const ticketsWithAttachments = await withSupportAttachments(ctx, tickets);
    if (access.accessType !== "visitor") {
      return ticketsWithAttachments;
    }
    const conversationIds = Array.from(
      new Set(
        ticketsWithAttachments
          .filter((ticket) => !ticket.visitorLanguage && ticket.conversationId)
          .map((ticket) => ticket.conversationId!)
      )
    );
    const conversationLanguages = new Map(
      await Promise.all(
        conversationIds.map(async (conversationId) => {
          const conversation = (await ctx.db.get(conversationId)) as Doc<"conversations"> | null;
          return [conversationId, conversation?.visitorLanguage] as const;
        })
      )
    );
    // The resolution summary and detected visitor language (#223, #386)
    return await Promise.all(
      ticketsWithAttachments.map(async (ticket) => {
        const visitorLanguage =
          ticket.visitorLanguage ??
          (ticket.conversationId ? conversationLanguages.get(ticket.conversationId) : undefined);
        const defaultSubject = hasDefaultTicketSubject(ticket) ? true : ticket.defaultSubject;
        const resolutionSummary = ticket.resolutionSummary
          ? resolutionSummaryForVisitor(ticket, await loadResolutionComment(ctx, ticket._id))
          : ticket.resolutionSummary;
        return {
          ...ticket,
          ...(defaultSubject !== undefined ? { defaultSubject } : {}),
          ...(visitorLanguage ? { visitorLanguage } : {}),
          ...(ticket.resolutionSummary ? { resolutionSummary } : {}),
        };
      })
    );
  },
});

export const getComments = query({
  args: {
    ticketId: v.id("tickets"),
    includeInternal: v.optional(v.boolean()),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const ticket = (await ctx.db.get(args.ticketId)) as Doc<"tickets"> | null;
    if (!ticket) {
      throw createError("NOT_FOUND", "Ticket not found");
    }
    const access = await requireTicketReadAccess(ctx, ticket, {
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const comments = (await ctx.db
      .query("ticketComments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", args.ticketId))
      .order("asc")
      .collect()) as Doc<"ticketComments">[];

    if (access.accessType === "visitor") {
      // Team comments in the visitor's language, once sent (#223)
      return toVisitorTicketComments(await withSupportAttachments(ctx, comments));
    }

    const visibleComments = args.includeInternal
      ? comments
      : comments.filter((comment) => !comment.isInternal);

    return await withSupportAttachments(ctx, visibleComments);
  },
});

// Shared by the functions above and the public API (#33). The caller checks the access.

type AttachmentActor = ReturnType<typeof getSupportAttachmentActor>;

export async function createTicketRecord(
  ctx: MutationCtx,
  input: {
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    subject: string;
    description?: string;
    priority?: Doc<"tickets">["priority"];
    formId?: Id<"ticketForms">;
    formData?: Doc<"tickets">["formData"];
    attachmentIds?: Id<"supportAttachments">[];
    attachmentActor?: AttachmentActor;
  }
): Promise<Id<"tickets">> {
  const now = Date.now();

  const ticketId = await ctx.db.insert("tickets", {
    workspaceId: input.workspaceId,
    visitorId: input.visitorId,
    subject: input.subject,
    description: input.description,
    status: "submitted",
    priority: input.priority || "normal",
    formId: input.formId,
    formData: input.formData,
    createdAt: now,
    updatedAt: now,
  });

  if (input.attachmentActor) {
    const attachedIds = await bindStagedSupportAttachments(ctx, {
      workspaceId: input.workspaceId,
      attachmentIds: input.attachmentIds,
      actor: input.attachmentActor,
      binding: { kind: "ticket", ticketId },
    });

    if (attachedIds.length > 0) {
      await ctx.db.patch(ticketId, {
        attachmentIds: attachedIds,
      });
    }
  }

  await scheduleTicketCreatedNotification(ctx, {
    ticketId,
  });
  await emitTicketEvent(ctx, "ticket.created", ticketId);

  return ticketId;
}

/** Changes the status, priority, assignee or team of a ticket and notifies the changes. */
export async function updateTicketRecord(
  ctx: MutationCtx,
  ticket: Doc<"tickets">,
  input: {
    status?: Doc<"tickets">["status"];
    priority?: Doc<"tickets">["priority"];
    assigneeId?: Id<"users">;
    teamId?: string;
  },
  actorUserId: Id<"users">
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {
    updatedAt: now,
  };

  if (input.status !== undefined) {
    updates.status = input.status;
    if (input.status === "resolved") {
      updates.resolvedAt = now;
    }
  }
  if (input.priority !== undefined) {
    updates.priority = input.priority;
  }
  if (input.assigneeId !== undefined) {
    updates.assigneeId = input.assigneeId;
  }
  if (input.teamId !== undefined) {
    updates.teamId = input.teamId;
  }

  await ctx.db.patch(ticket._id, updates);

  if (input.status !== undefined && input.status !== ticket.status) {
    await scheduleTicketStatusChangedNotification(ctx, {
      ticketId: ticket._id,
      oldStatus: ticket.status,
      newStatus: input.status,
      actorUserId,
      changedAt: now,
    });
  }

  if (
    input.assigneeId !== undefined &&
    input.assigneeId !== ticket.assigneeId &&
    input.assigneeId !== actorUserId
  ) {
    await scheduleTicketAssignedNotification(ctx, {
      ticketId: ticket._id,
      assigneeId: input.assigneeId,
      actorUserId,
    });
  }

  if (input.status !== undefined && input.status !== ticket.status) {
    await emitTicketEvent(ctx, "ticket.status_changed", ticket._id, { status: ticket.status });
  }
  if (input.assigneeId !== undefined && input.assigneeId !== ticket.assigneeId) {
    await emitTicketEvent(ctx, "ticket.assigned", ticket._id, {
      assigneeId: ticket.assigneeId ?? null,
    });
  }
}

const MAX_CONVERSATION_CONTEXT_MESSAGES = 20;
const MAX_CONVERSATION_CONTEXT_CHARS = 4000;
const MAX_DERIVED_SUBJECT_CHARS = 80;

function formatTicketContextSender(senderType: Doc<"messages">["senderType"]): string {
  switch (senderType) {
    case "visitor":
    case "user":
      return "Customer";
    case "agent":
      return "Agent";
    case "bot":
      return "Assistant";
  }
}

function deriveTicketSubjectFromMessages(
  messages: ReadonlyArray<Pick<Doc<"messages">, "senderType" | "content" | "translationStatus">>
): string | undefined {
  const usable = messages.filter(
    (message) => message.translationStatus !== "pending" && message.content.trim().length > 0
  );
  const candidate =
    usable.find((message) => message.senderType === "visitor" || message.senderType === "user") ??
    usable[0];
  if (!candidate) {
    return undefined;
  }

  const firstLine = candidate.content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return undefined;
  }

  const normalized = firstLine.replace(/\s+/g, " ");
  if (normalized.length <= MAX_DERIVED_SUBJECT_CHARS) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_DERIVED_SUBJECT_CHARS - 3).trimEnd()}...`;
}

function formatConversationContextForTicket(
  messages: ReadonlyArray<Pick<Doc<"messages">, "senderType" | "content" | "translationStatus">>
): string | undefined {
  const lines = messages
    .filter(
      (message) => message.translationStatus !== "pending" && message.content.trim().length > 0
    )
    .map((message) => `${formatTicketContextSender(message.senderType)}: ${message.content.trim()}`);

  if (lines.length === 0) {
    return undefined;
  }

  const joined = lines.join("\n\n");
  if (joined.length <= MAX_CONVERSATION_CONTEXT_CHARS) {
    return joined;
  }
  return `${joined.slice(0, MAX_CONVERSATION_CONTEXT_CHARS - 3).trimEnd()}...`;
}

/** A ticket for a conversation; refused when the conversation already has one. */
export async function convertConversationToTicket(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  input: {
    subject?: string;
    description?: string;
    priority?: Doc<"tickets">["priority"];
  }
): Promise<Id<"tickets">> {
  const existingTicket = await ctx.db
    .query("tickets")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
    .first();

  if (existingTicket) {
    throw createError("ALREADY_EXISTS", "A ticket already exists for this conversation");
  }

  const now = Date.now();
  const explicitSubject = input.subject?.trim() || conversation.subject?.trim();
  const needsMessages = !explicitSubject || input.description === undefined;
  const recentMessages = needsMessages
    ? (
        await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .order("desc")
          .take(MAX_CONVERSATION_CONTEXT_MESSAGES)
      ).reverse()
    : [];

  const givenSubject = explicitSubject || deriveTicketSubjectFromMessages(recentMessages);
  const resolvedDescription =
    input.description !== undefined
      ? input.description.trim() || undefined
      : formatConversationContextForTicket(recentMessages);

  const ticketId = await ctx.db.insert("tickets", {
    workspaceId: conversation.workspaceId,
    conversationId: conversation._id,
    visitorId: conversation.visitorId,
    subject: givenSubject || DEFAULT_TICKET_SUBJECT,
    ...(resolvedDescription ? { description: resolvedDescription } : {}),
    ...(givenSubject ? {} : { defaultSubject: true }),
    ...(conversation.visitorLanguage ? { visitorLanguage: conversation.visitorLanguage } : {}),
    status: "submitted",
    priority: input.priority || "normal",
    createdAt: now,
    updatedAt: now,
  });

  await scheduleTicketCreatedNotification(ctx, {
    ticketId,
  });
  await emitTicketEvent(ctx, "ticket.created", ticketId);

  return ticketId;
}

/** Adds a comment (public reply or internal note) to a ticket, translated and notified. */
export async function insertTicketComment(
  ctx: MutationCtx,
  ticket: Doc<"tickets">,
  input: {
    authorId: string;
    authorType: "agent" | "visitor";
    content: string;
    isInternal: boolean;
    mentionedUserIds?: Id<"users">[];
    attachmentIds?: Id<"supportAttachments">[];
    attachmentActor: AttachmentActor;
  }
): Promise<Id<"ticketComments">> {
  // A mention never reaches the visitor: only a member's internal note can carry one
  if (input.mentionedUserIds && input.mentionedUserIds.length > 0 && !input.isInternal) {
    throw createError("INVALID_INPUT", "Mentions are only allowed in internal notes");
  }
  const mentionedUserIds = await validateMentionedUserIds(
    ctx,
    ticket.workspaceId,
    input.mentionedUserIds
  );

  const now = Date.now();

  // A team reply to a visitor who writes another language waits for its translation (#223)
  const outgoingTranslation =
    input.authorType === "agent" && !input.isInternal
      ? await getTicketOutgoingTranslation(ctx, ticket, input.content)
      : null;

  const commentId = await ctx.db.insert("ticketComments", {
    ticketId: ticket._id,
    authorId: input.authorId,
    authorType: input.authorType,
    content: input.content,
    isInternal: input.isInternal,
    ...(mentionedUserIds.length > 0 ? { mentionedUserIds } : {}),
    ...(outgoingTranslation ? { translationStatus: "pending" as const } : {}),
    createdAt: now,
  });

  const attachedIds = await bindStagedSupportAttachments(ctx, {
    workspaceId: ticket.workspaceId,
    attachmentIds: input.attachmentIds,
    actor: input.attachmentActor,
    binding: { kind: "ticketComment", ticketCommentId: commentId },
  });

  if (attachedIds.length > 0) {
    await ctx.db.patch(commentId, {
      attachmentIds: attachedIds,
    });
  }

  await ctx.db.patch(ticket._id, { updatedAt: now });

  if (outgoingTranslation) {
    // The visitor is notified once translated (translation:completeOutgoing)
    await scheduleOutgoingTranslation(ctx, {
      ticketCommentId: commentId,
      ...outgoingTranslation,
    });
  } else if (!input.isInternal && input.authorType === "agent") {
    await scheduleTicketCommentNotification(ctx, {
      ticketId: ticket._id,
      commentId,
      actorUserId: input.authorId as Id<"users">,
    });
  }

  if (mentionedUserIds.length > 0) {
    await scheduleMentionNotifications(ctx, {
      workspaceId: ticket.workspaceId,
      authorUserId: input.authorId as Id<"users">,
      mentionedUserIds,
      sourceKey: commentId,
      content: input.content,
      ticketId: ticket._id,
    });
  }

  if (input.authorType === "visitor") {
    await scheduleIncomingTranslation(ctx, {
      workspaceId: ticket.workspaceId,
      ticketCommentId: commentId,
      content: input.content,
    });
  }

  if (input.authorType === "visitor" && ticket.assigneeId) {
    await scheduleTicketCustomerReplyNotification(ctx, {
      ticketId: ticket._id,
      assigneeId: ticket.assigneeId,
      commentId,
    });
  }

  // A reply held for its translation is announced once translated and sent
  if (!outgoingTranslation) {
    await emitTicketCommented(ctx, commentId);
  }

  return commentId;
}

/** Resolves a ticket; a resolution summary is sent to the visitor like a reply. */
export async function resolveTicketRecord(
  ctx: MutationCtx,
  ticket: Doc<"tickets">,
  resolutionSummary: string | undefined,
  actorUserId: Id<"users">
): Promise<void> {
  const now = Date.now();

  await ctx.db.patch(ticket._id, {
    status: "resolved",
    resolutionSummary,
    resolvedAt: now,
    updatedAt: now,
  });
  if (ticket.status !== "resolved") {
    await emitTicketEvent(ctx, "ticket.status_changed", ticket._id, { status: ticket.status });
  }

  if (resolutionSummary) {
    // The widget words the comment itself; the summary is translated like a reply (#223)
    const outgoingTranslation = await getTicketOutgoingTranslation(
      ctx,
      ticket,
      resolutionSummary
    );
    const commentId = await ctx.db.insert("ticketComments", {
      ticketId: ticket._id,
      // The widget still shows this as a system line (authorType). The id is the agent who
      // resolved, so the notification sent after translation names them (#249).
      authorId: actorUserId,
      authorType: "system",
      content: resolutionSummary,
      isInternal: false,
      systemEvent: "resolved",
      ...(outgoingTranslation ? { translationStatus: "pending" as const } : {}),
      createdAt: now,
    });
    if (outgoingTranslation) {
      // The visitor is notified once translated (translation:completeOutgoing)
      await scheduleOutgoingTranslation(ctx, {
        ticketCommentId: commentId,
        ...outgoingTranslation,
      });
      return;
    }
  }

  await scheduleTicketResolvedNotification(ctx, {
    ticketId: ticket._id,
    resolutionSummary,
    actorUserId: actorUserId,
  });

}
