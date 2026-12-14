// Tickets, their comments and forms (#33). Same rules as the app: a public comment is
// translated for the contact and notified, resolving with a summary sends it to the contact.

import { z } from "zod";
import type { Doc, Id } from "../../_generated/dataModel";
import {
  convertConversationToTicket,
  createTicketRecord,
  insertTicketComment,
  resolveTicketRecord,
  updateTicketRecord,
} from "../../tickets";
import { emitTicketEvent } from "../../webhooks/emit";
import { resolveAuthor } from "../authors";
import { apiError } from "../errors";
import {
  attributeKey,
  idParam,
  listOf,
  loadOwned,
  paginate,
  paginationQuery,
  readRoute,
  requireMember,
  writeRoute,
} from "../route";
import { loadTicket, loadTicketComments, loadTickets, serializeTicketForm } from "../serializers";

const ticketIdPath = z.object({ ticketId: idParam("Id of the ticket.") });
const ticketStatus = z.enum(["submitted", "in_progress", "waiting_on_customer", "resolved"]);
const ticketPriority = z.enum(["low", "normal", "high", "urgent"]);
const formData = z
  .record(
    attributeKey,
    z.union([
      z.string().max(10_000),
      z.number(),
      z.boolean(),
      z.null(),
      z.array(z.string()).max(100),
    ])
  )
  .describe("Answers to the form's fields, by field id.");
const MAX_FORMS = 100;

export const ticketRoutes = [
  readRoute({
    operationId: "listTickets",
    method: "GET",
    path: "/v1/tickets",
    tag: "Tickets",
    summary: "List tickets",
    description:
      "Most recently created first. A page can hold fewer items than limit when several filters apply. A contactId not found answers 404, an assigneeId that is not a member 422.",
    input: {
      query: z
        .object({
          ...paginationQuery,
          status: ticketStatus.optional(),
          priority: ticketPriority.optional(),
          assigneeId: z.string().min(1).max(64).optional(),
          contactId: z.string().min(1).max(64).optional(),
        })
        .strict(),
    },
    response: "TicketList",
    unprocessable: true,
    handler: async (ctx, api, input) => {
      const filters = input.query;
      const assigneeId = filters.assigneeId
        ? (await requireMember(ctx, api, filters.assigneeId, "assigneeId")).userId
        : undefined;
      const contactId = filters.contactId
        ? (await loadOwned(ctx, api, "visitors", filters.contactId, "Contact", "contactId"))._id
        : undefined;
      const query = contactId
        ? ctx.db.query("tickets").withIndex("by_visitor", (q) => q.eq("visitorId", contactId))
        : assigneeId
          ? ctx.db
              .query("tickets")
              .withIndex("by_assignee", (q) =>
                q.eq("workspaceId", api.workspaceId).eq("assigneeId", assigneeId)
              )
          : filters.status
            ? ctx.db
                .query("tickets")
                .withIndex("by_status", (q) =>
                  q.eq("workspaceId", api.workspaceId).eq("status", filters.status!)
                )
            : ctx.db
                .query("tickets")
                .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId));
      const { page, nextCursor } = await paginate(query.order("desc"), filters);
      const tickets = page.filter(
        (ticket) =>
          ticket.workspaceId === api.workspaceId &&
          (!filters.status || ticket.status === filters.status) &&
          (!filters.priority || ticket.priority === filters.priority) &&
          (!assigneeId || ticket.assigneeId === assigneeId)
      );
      return listOf(await loadTickets(ctx, tickets), nextCursor);
    },
  }),

  readRoute({
    operationId: "getTicket",
    method: "GET",
    path: "/v1/tickets/{ticketId}",
    tag: "Tickets",
    summary: "Get a ticket",
    input: { path: ticketIdPath },
    response: "Ticket",
    handler: async (ctx, api, input) =>
      await loadTicket(ctx, await loadOwned(ctx, api, "tickets", input.path.ticketId, "Ticket")),
  }),

  writeRoute({
    operationId: "createTicket",
    method: "POST",
    path: "/v1/tickets",
    tag: "Tickets",
    summary: "Create a ticket",
    description:
      "For a contact (contactId and subject), or from a conversation (conversationId; its contact, and its subject when none is given). A conversation has one ticket at most (409).",
    input: {
      body: z
        .object({
          contactId: z.string().min(1).max(64).optional(),
          conversationId: z.string().min(1).max(64).optional(),
          subject: z.string().trim().min(1).max(500).optional(),
          description: z.string().max(50_000).optional(),
          priority: ticketPriority.optional(),
          formId: z.string().min(1).max(64).optional(),
          formData: formData.optional(),
        })
        .strict()
        .refine((body) => Boolean(body.contactId) !== Boolean(body.conversationId), {
          message: "Give either contactId or conversationId",
          path: ["contactId"],
        })
        .refine((body) => Boolean(body.conversationId || body.subject), {
          message: "A ticket for a contact needs a subject",
          path: ["subject"],
        }),
    },
    response: "Ticket",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const body = input.body;
      const form = body.formId
        ? await loadOwned(ctx, api, "ticketForms", body.formId, "Ticket form", "formId")
        : null;
      let ticketId: Id<"tickets">;
      if (body.conversationId) {
        const conversation = await loadOwned(
          ctx,
          api,
          "conversations",
          body.conversationId,
          "Conversation",
          "conversationId"
        );
        ticketId = await convertConversationToTicket(ctx, conversation, {
          subject: body.subject,
          priority: body.priority,
        });
        if (body.description !== undefined || form || body.formData) {
          await ctx.db.patch(ticketId, {
            ...(body.description !== undefined ? { description: body.description } : {}),
            ...(form ? { formId: form._id } : {}),
            ...(body.formData ? { formData: body.formData } : {}),
          });
        }
      } else {
        const visitor = await loadOwned(
          ctx,
          api,
          "visitors",
          body.contactId!,
          "Contact",
          "contactId"
        );
        ticketId = await createTicketRecord(ctx, {
          workspaceId: api.workspaceId,
          visitorId: visitor._id,
          subject: body.subject!,
          description: body.description,
          priority: body.priority,
          formId: form?._id,
          formData: body.formData,
        });
      }
      return await loadTicket(ctx, (await ctx.db.get(ticketId))!);
    },
  }),

  writeRoute({
    operationId: "updateTicket",
    method: "PATCH",
    path: "/v1/tickets/{ticketId}",
    tag: "Tickets",
    summary: "Update a ticket",
    description:
      "Status, priority, assignee, subject, description. Resolving with a resolutionSummary sends the summary to the contact, as from the app. Changes of status and assignee are notified.",
    input: {
      path: ticketIdPath,
      body: z
        .object({
          status: ticketStatus.optional(),
          priority: ticketPriority.optional(),
          assigneeId: z.string().min(1).max(64).nullable().optional(),
          subject: z.string().trim().min(1).max(500).optional(),
          description: z.string().max(50_000).optional(),
          resolutionSummary: z
            .string()
            .trim()
            .min(1)
            .max(10_000)
            .optional()
            .describe("With status resolved only."),
        })
        .strict()
        .refine((body) => body.resolutionSummary === undefined || body.status === "resolved", {
          message: "resolutionSummary goes with status resolved",
          path: ["resolutionSummary"],
        }),
    },
    response: "Ticket",
    handler: async (ctx, api, input) => {
      const ticket = await loadOwned(ctx, api, "tickets", input.path.ticketId, "Ticket");
      const body = input.body;
      let assigneeId: Id<"users"> | undefined;
      if (body.assigneeId) {
        assigneeId = (await requireMember(ctx, api, body.assigneeId, "assigneeId")).userId;
      }
      if (
        body.subject !== undefined ||
        body.description !== undefined ||
        body.assigneeId === null
      ) {
        await ctx.db.patch(ticket._id, {
          ...(body.subject !== undefined
            ? { subject: body.subject, defaultSubject: undefined }
            : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.assigneeId === null ? { assigneeId: undefined } : {}),
          updatedAt: Date.now(),
        });
        if (body.assigneeId === null && ticket.assigneeId) {
          await emitTicketEvent(ctx, "ticket.assigned", ticket._id, {
            assigneeId: ticket.assigneeId,
          });
        }
      }
      const current = (await ctx.db.get(ticket._id))!;
      await updateTicketRecord(
        ctx,
        current,
        {
          status: body.status === "resolved" ? undefined : body.status,
          priority: body.priority,
          assigneeId,
        },
        api.actorId
      );
      if (body.status === "resolved") {
        await resolveTicketRecord(
          ctx,
          (await ctx.db.get(ticket._id))!,
          body.resolutionSummary,
          api.actorId
        );
      }
      return await loadTicket(ctx, (await ctx.db.get(ticket._id))!);
    },
  }),

  readRoute({
    operationId: "listTicketComments",
    method: "GET",
    path: "/v1/tickets/{ticketId}/comments",
    tag: "Tickets",
    summary: "List the comments of a ticket",
    description: "Most recent first, internal notes included (internal: true).",
    input: { path: ticketIdPath, query: z.object(paginationQuery).strict() },
    response: "TicketCommentList",
    handler: async (ctx, api, input) => {
      const ticket = await loadOwned(ctx, api, "tickets", input.path.ticketId, "Ticket");
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("ticketComments")
          .withIndex("by_ticket", (q) => q.eq("ticketId", ticket._id))
          .order("desc"),
        input.query
      );
      return listOf(await loadTicketComments(ctx, page), nextCursor);
    },
  }),

  writeRoute({
    operationId: "createTicketComment",
    method: "POST",
    path: "/v1/tickets/{ticketId}/comments",
    tag: "Tickets",
    summary: "Comment on a ticket",
    description:
      "A reply to the contact (translated into their language and notified), or an internal note for the team (internal: true). No mentions through the API.",
    input: {
      path: ticketIdPath,
      body: z
        .object({
          body: z.string().trim().min(1).max(50_000),
          internal: z.boolean().optional().describe("An internal note (default false)."),
          authorId: idParam(
            "Member who signs the comment. By default the key's creator, or the workspace owner."
          ).optional(),
        })
        .strict(),
    },
    response: "TicketComment",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const ticket = await loadOwned(ctx, api, "tickets", input.path.ticketId, "Ticket");
      const author = await resolveAuthor(ctx, api, input.body.authorId);
      const commentId = await insertTicketComment(ctx, ticket, {
        authorId: author,
        authorType: "agent",
        content: input.body.body,
        isInternal: input.body.internal ?? false,
        attachmentActor: { accessType: "agent", userId: author },
      });
      const comment = await ctx.db.get(commentId);
      if (!comment) {
        throw apiError(500, "internal_error", "The comment was not saved.");
      }
      return (await loadTicketComments(ctx, [comment]))[0];
    },
  }),

  readRoute({
    operationId: "listTicketForms",
    method: "GET",
    path: "/v1/ticket-forms",
    tag: "Tickets",
    summary: "List the ticket forms",
    description: `The fields to fill when creating a ticket with a form. ${MAX_FORMS} forms at most, no pagination.`,
    input: {},
    response: "TicketFormList",
    handler: async (ctx, api) => {
      const forms: Doc<"ticketForms">[] = await ctx.db
        .query("ticketForms")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId))
        .take(MAX_FORMS);
      return listOf(forms.map(serializeTicketForm));
    },
  }),
];
