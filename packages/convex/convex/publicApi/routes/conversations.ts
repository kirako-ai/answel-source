// Conversations, messages and notes (#33). A reply sent by the API is recorded as a reply from
// the inbox: translated for the contact, notified, and it stops the built-in AI agent on that
// conversation (it only answers until a member replies). Like a reply from the inbox, it is
// not sent as an e-mail in the thread of an e-mail conversation.

import { z } from "zod";
import type { Doc, Id } from "../../_generated/dataModel";
import { addConversationNote } from "../../conversationNotes";
import { searchInbox } from "../../inboxSearch";
import {
  applyConversationAssignment,
  assertAssignableMember,
} from "../../lib/conversationAssignment";
import { applyConversationStatus } from "../../lib/conversationStatus";
import { applyConversationTag, removeConversationTag } from "../../lib/conversationTagging";
import { sendTeamReply } from "../../messages";
import { emitConversationEvent } from "../../webhooks/emit";
import { resolveAuthor } from "../authors";
import { notFound } from "../errors";
import {
  idParam,
  listOf,
  loadOwned,
  paginate,
  paginationQuery,
  readRoute,
  requireMember,
  toIsoRequired,
  writeRoute,
} from "../route";
import { loadConversation, loadConversations, loadMessages, serializeNote } from "../serializers";

export const MAX_MESSAGE_LENGTH = 50_000;

const conversationIdPath = z.object({ conversationId: idParam("Id of the conversation.") });
const status = z.enum(["open", "closed", "snoozed"]);
const channel = z.enum(["chat", "email"]);
const messageBody = z.string().trim().min(1).max(MAX_MESSAGE_LENGTH);
const authorId = idParam(
  "Member who signs the message. By default the key's creator, or the workspace owner if the creator has left."
).optional();

export const conversationRoutes = [
  readRoute({
    operationId: "listConversations",
    method: "GET",
    path: "/v1/conversations",
    tag: "Conversations",
    summary: "List conversations",
    description:
      "Most recently created first. Filters combine; a page can hold fewer items than limit when several filters apply. A tagId or contactId not found answers 404, an assigneeId that is not a member 422.",
    input: {
      query: z
        .object({
          ...paginationQuery,
          status: status.optional(),
          assigneeId: z
            .string()
            .min(1)
            .max(64)
            .optional()
            .describe("A member's id, or unassigned."),
          channel: channel.optional(),
          tagId: z.string().min(1).max(64).optional(),
          contactId: z.string().min(1).max(64).optional(),
        })
        .strict(),
    },
    response: "ConversationList",
    unprocessable: true,
    handler: async (ctx, api, input) => {
      const filters = input.query;
      // A member of another workspace answers 422, a contact of another workspace 404, as
      // tagId: an id from elsewhere is an error, not an empty list
      const assignee =
        filters.assigneeId === undefined
          ? undefined
          : filters.assigneeId === "unassigned"
            ? null
            : (await requireMember(ctx, api, filters.assigneeId, "assigneeId")).userId;
      const contactId = filters.contactId
        ? (await loadOwned(ctx, api, "visitors", filters.contactId, "Contact", "contactId"))._id
        : undefined;
      const matches = (
        conversation: Doc<"conversations"> | null
      ): conversation is Doc<"conversations"> =>
        conversation !== null &&
        conversation.workspaceId === api.workspaceId &&
        (!filters.status || conversation.status === filters.status) &&
        (assignee === undefined || (conversation.assignedAgentId ?? null) === assignee) &&
        (!filters.channel || (conversation.channel ?? "chat") === filters.channel) &&
        (!contactId || conversation.visitorId === contactId);

      let page: Doc<"conversations">[];
      let nextCursor: string | null;
      if (filters.tagId) {
        const tag = await loadOwned(ctx, api, "tags", filters.tagId, "Tag", "tagId");
        const links = await paginate(
          ctx.db
            .query("conversationTags")
            .withIndex("by_tag", (q) => q.eq("tagId", tag._id))
            .order("desc"),
          filters
        );
        page = (
          await Promise.all(links.page.map((link) => ctx.db.get(link.conversationId)))
        ).filter(matches);
        nextCursor = links.nextCursor;
      } else {
        // Each index ends with the creation time: the pages stay in date order
        const query = contactId
          ? ctx.db
              .query("conversations")
              .withIndex("by_visitor", (q) => q.eq("visitorId", contactId))
          : assignee !== undefined && filters.status
            ? ctx.db.query("conversations").withIndex("by_workspace_assignee_status", (q) =>
                q
                  .eq("workspaceId", api.workspaceId)
                  .eq("assignedAgentId", assignee ?? undefined)
                  .eq("status", filters.status!)
              )
            : assignee !== undefined
              ? ctx.db
                  .query("conversations")
                  .withIndex("by_workspace_id_and_assigned_agent_id", (q) =>
                    q
                      .eq("workspaceId", api.workspaceId)
                      .eq("assignedAgentId", assignee ?? undefined)
                  )
              : filters.status
                ? ctx.db
                    .query("conversations")
                    .withIndex("by_status", (q) =>
                      q.eq("workspaceId", api.workspaceId).eq("status", filters.status!)
                    )
                : filters.channel === "email"
                  ? ctx.db
                      .query("conversations")
                      .withIndex("by_channel", (q) =>
                        q.eq("workspaceId", api.workspaceId).eq("channel", "email")
                      )
                  : ctx.db
                      .query("conversations")
                      .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId));
        const result = await paginate(query.order("desc"), filters);
        page = result.page.filter(matches);
        nextCursor = result.nextCursor;
      }
      return listOf(await loadConversations(ctx, page), nextCursor);
    },
  }),

  readRoute({
    operationId: "searchConversations",
    method: "GET",
    path: "/v1/conversations/search",
    tag: "Conversations",
    summary: "Search conversations",
    description:
      "The inbox search: message text and the contact's name and e-mail, with the inbox filters. Conversations whose contact matches come first, then those whose messages match. 100 results at most, no pagination. Counts against the search rate limit.",
    input: {
      query: z
        .object({
          q: z.string().trim().max(200).optional(),
          status: status.optional(),
          assigneeId: z
            .string()
            .min(1)
            .max(64)
            .optional()
            .describe("A member's id, or unassigned."),
          channel: channel.optional(),
          tagId: z.string().min(1).max(64).optional(),
          limit: z.coerce.number().int().min(1).max(100).optional(),
        })
        .strict(),
    },
    response: "ConversationSearchResultList",
    unprocessable: true,
    rateLimit: "search",
    handler: async (ctx, api, input) => {
      const filters = input.query;
      const tagId = filters.tagId
        ? (await loadOwned(ctx, api, "tags", filters.tagId, "Tag", "tagId"))._id
        : undefined;
      let assignee: "unassigned" | Id<"users"> | undefined;
      if (filters.assigneeId === "unassigned") {
        assignee = "unassigned";
      } else if (filters.assigneeId !== undefined) {
        assignee = (await requireMember(ctx, api, filters.assigneeId, "assigneeId")).userId;
      }
      const result = await searchInbox(ctx, api.workspaceId, api.actorId, {
        text: filters.q,
        status: filters.status,
        assignee,
        channel: filters.channel,
        tagId,
        limit: filters.limit,
      });
      const found = result.conversations as Array<
        Doc<"conversations"> & {
          matchedContact: boolean;
          match:
            | {
                kind: "message";
                messageId: Id<"messages">;
                snippet: string;
                createdAt: number;
              }
            | {
                kind: "note";
                noteId: Id<"conversationNotes">;
                snippet: string;
                createdAt: number;
              }
            | null;
        }
      >;
      const conversations = await loadConversations(ctx, found);
      return listOf(
        conversations.map((conversation, index) => {
          const hit = found[index].match;
          return {
            object: "conversation_search_result",
            conversation,
            matchedContact: found[index].matchedContact,
            match:
              hit && hit.kind === "message"
                ? {
                    messageId: hit.messageId,
                    snippet: hit.snippet,
                    createdAt: toIsoRequired(hit.createdAt),
                  }
                : null,
          };
        })
      );
    },
  }),

  readRoute({
    operationId: "getConversation",
    method: "GET",
    path: "/v1/conversations/{conversationId}",
    tag: "Conversations",
    summary: "Get a conversation",
    description: "With its contact, tags, AI agent state and satisfaction rating.",
    input: { path: conversationIdPath },
    response: "Conversation",
    handler: async (ctx, api, input) =>
      await loadConversation(
        ctx,
        await loadOwned(ctx, api, "conversations", input.path.conversationId, "Conversation")
      ),
  }),

  writeRoute({
    operationId: "createConversation",
    method: "POST",
    path: "/v1/conversations",
    tag: "Conversations",
    summary: "Start a conversation with a contact",
    description:
      'A chat conversation opened by your team, for a proactive message ("your import is done"). The contact sees it in the widget and is notified as for any reply. Chat only: a conversation by e-mail cannot be started by the API.',
    input: {
      body: z
        .object({
          contactId: idParam("Id of the contact."),
          body: messageBody.describe("The first message."),
          subject: z.string().trim().min(1).max(200).optional(),
          authorId,
        })
        .strict(),
    },
    response: "Conversation",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const visitor = await loadOwned(
        ctx,
        api,
        "visitors",
        input.body.contactId,
        "Contact",
        "contactId"
      );
      const author = await resolveAuthor(ctx, api, input.body.authorId);
      const now = Date.now();
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId: api.workspaceId,
        visitorId: visitor._id,
        status: "open",
        channel: "chat",
        ...(input.body.subject ? { subject: input.body.subject } : {}),
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now,
        aiWorkflowState: "none",
      });
      await emitConversationEvent(ctx, "conversation.created", conversationId);
      await sendTeamReply(ctx, (await ctx.db.get(conversationId))!, author, input.body.body);
      return await loadConversation(ctx, (await ctx.db.get(conversationId))!);
    },
  }),

  writeRoute({
    operationId: "updateConversation",
    method: "PATCH",
    path: "/v1/conversations/{conversationId}",
    tag: "Conversations",
    summary: "Change the status or the assignee of a conversation",
    description:
      "Same rules as the inbox: the assignee is notified, and a read-only member (viewer) cannot be assigned (422 assignee_cannot_reply).",
    input: {
      path: conversationIdPath,
      body: z
        .object({
          status: status.optional(),
          assigneeId: z
            .string()
            .min(1)
            .max(64)
            .nullable()
            .optional()
            .describe("A member's id, or null to unassign."),
        })
        .strict(),
    },
    response: "Conversation",
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      if (input.body.assigneeId !== undefined) {
        let assignee: Id<"users"> | undefined;
        if (input.body.assigneeId !== null) {
          assignee = (await requireMember(ctx, api, input.body.assigneeId, "assigneeId")).userId;
          await assertAssignableMember(ctx, assignee, api.workspaceId);
        }
        await applyConversationAssignment(ctx, conversation, assignee, api.actorId);
      }
      if (input.body.status !== undefined) {
        await applyConversationStatus(
          ctx,
          (await ctx.db.get(conversation._id))!,
          input.body.status
        );
      }
      return await loadConversation(ctx, (await ctx.db.get(conversation._id))!);
    },
  }),

  readRoute({
    operationId: "listMessages",
    method: "GET",
    path: "/v1/conversations/{conversationId}/messages",
    tag: "Conversations",
    summary: "List the messages of a conversation",
    description:
      "Most recent first. Each message has its text as written and its automatic translation; attachments come as temporary links.",
    input: { path: conversationIdPath, query: z.object(paginationQuery).strict() },
    response: "MessageList",
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .order("desc"),
        input.query
      );
      return listOf(await loadMessages(ctx, conversation, page), nextCursor);
    },
  }),

  writeRoute({
    operationId: "createMessage",
    method: "POST",
    path: "/v1/conversations/{conversationId}/messages",
    tag: "Conversations",
    summary: "Reply to a conversation",
    description:
      'Recorded in the conversation as a reply from the inbox: translated into the contact\'s language, shown in the widget, and the contact is notified as for a reply from the inbox (mobile push, and a "New message from support" e-mail to their address, if any). On an e-mail conversation (channel email), the reply is instead sent as an e-mail in the thread of the contact\'s last e-mail (In-Reply-To and References set), from the workspace\'s reply address, in the contact\'s language when translation applies, and nothing else is sent: the message then has the channel email. It answers 409 when the workspace cannot send it (e-mail channel off, or reply address no longer allowed). It stops the AI agent on this conversation, and assigns an unassigned conversation to its author. Send an Idempotency-Key to retry safely.',
    input: {
      path: conversationIdPath,
      body: z.object({ body: messageBody, authorId }).strict(),
    },
    response: "Message",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const author = await resolveAuthor(ctx, api, input.body.authorId);
      const messageId = await sendTeamReply(ctx, conversation, author, input.body.body);
      const message = await ctx.db.get(messageId);
      if (!message) {
        throw notFound("Message");
      }
      return (await loadMessages(ctx, conversation, [message]))[0];
    },
  }),

  readRoute({
    operationId: "listNotes",
    method: "GET",
    path: "/v1/conversations/{conversationId}/notes",
    tag: "Conversations",
    summary: "List the internal notes of a conversation",
    description: "Most recent first. Notes are for the team: the contact never sees them.",
    input: { path: conversationIdPath, query: z.object(paginationQuery).strict() },
    response: "NoteList",
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("conversationNotes")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .order("desc"),
        input.query
      );
      return listOf(page.map(serializeNote), nextCursor);
    },
  }),

  writeRoute({
    operationId: "createNote",
    method: "POST",
    path: "/v1/conversations/{conversationId}/notes",
    tag: "Conversations",
    summary: "Add an internal note to a conversation",
    description: "For the team only (a summary, a lead). No mentions through the API.",
    input: {
      path: conversationIdPath,
      body: z.object({ body: z.string().trim().min(1).max(10_000), authorId }).strict(),
    },
    response: "Note",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const author = await resolveAuthor(ctx, api, input.body.authorId);
      const noteId = await addConversationNote(ctx, conversation, {
        authorId: author,
        content: input.body.body,
      });
      return serializeNote((await ctx.db.get(noteId))!);
    },
  }),

  writeRoute({
    operationId: "addConversationTag",
    method: "POST",
    path: "/v1/conversations/{conversationId}/tags/{tagId}",
    tag: "Conversations",
    summary: "Tag a conversation",
    description: "Does nothing if the conversation already has the tag.",
    input: {
      path: z.object({
        conversationId: idParam("Id of the conversation."),
        tagId: idParam("Id of the tag."),
      }),
    },
    response: "Conversation",
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const tag = await loadOwned(ctx, api, "tags", input.path.tagId, "Tag", "tagId");
      await applyConversationTag(ctx, {
        conversationId: conversation._id,
        tagId: tag._id,
        appliedBy: "manual",
        appliedByUserId: api.actorId,
      });
      return await loadConversation(ctx, (await ctx.db.get(conversation._id))!);
    },
  }),

  writeRoute({
    operationId: "removeConversationTag",
    method: "DELETE",
    path: "/v1/conversations/{conversationId}/tags/{tagId}",
    tag: "Conversations",
    summary: "Remove a tag from a conversation",
    input: {
      path: z.object({
        conversationId: idParam("Id of the conversation."),
        tagId: idParam("Id of the tag."),
      }),
    },
    response: "Conversation",
    handler: async (ctx, api, input) => {
      const conversation = await loadOwned(
        ctx,
        api,
        "conversations",
        input.path.conversationId,
        "Conversation"
      );
      const tag = await loadOwned(ctx, api, "tags", input.path.tagId, "Tag", "tagId");
      await removeConversationTag(ctx, conversation._id, tag._id);
      return await loadConversation(ctx, (await ctx.db.get(conversation._id))!);
    },
  }),
];
