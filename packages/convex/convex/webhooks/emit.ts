// Emission of the webhook events (#34). Called from the shared functions that make the change
// (a message stored, a status changed...), whoever acts: app, widget, API or AI agent. The
// event is written in the same transaction as the change, with the object serialized as the
// API returns it at that moment, with one pending delivery per subscribed endpoint: no event
// can be lost between the two, and no external queue is needed. The dispatcher
// (webhooks/dispatcher.ts) then sends them, a few at a time.
//
// Every event goes to the journal (GET /v1/events), even without any endpoint. Nothing is
// delivered while the workspace is read-only (decision of 2026-12-09, #112).

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { getEffectiveWorkspaceAccess } from "../billing/access";
import {
  loadConversation,
  loadDefaultLanguage,
  loadMessages,
  loadTicket,
  loadTicketComments,
  serializeArticle,
  serializeArticleTranslation,
  serializeContact,
  serializeContactSummary,
  serializeSurvey,
  serializeSurveyResponse,
} from "../publicApi/serializers";
import {
  ALL_EVENTS,
  MAX_ENDPOINTS_PER_WORKSPACE,
  MAX_EVENT_DATA_BYTES,
  type WebhookEventType,
} from "./catalog";
import { laneOf, scheduleDispatch } from "./dispatcher";

export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

// Small fields kept when an event is too large to carry its objects
const KEPT_WHEN_TRUNCATED = ["previous", "language", "email", "reason"];

/**
 * The data as stored. Beyond 64 KB (a long e-mail or article), the event carries the ids of its
 * object only, with `truncated: true`: the full object can be read through the API.
 */
function encodeData(data: Record<string, unknown>): string {
  const json = JSON.stringify(data);
  if (utf8Length(json) <= MAX_EVENT_DATA_BYTES) {
    return json;
  }
  const object = data.object as { object?: unknown; id?: unknown } | null | undefined;
  const kept = Object.fromEntries(
    Object.entries(data).filter(([key]) => KEPT_WHEN_TRUNCATED.includes(key))
  );
  return JSON.stringify({
    object: object ? { object: object.object ?? null, id: object.id ?? null } : null,
    ...kept,
    truncated: true,
  });
}

function endpointWants(endpoint: Doc<"webhookEndpoints">, type: WebhookEventType): boolean {
  return endpoint.events.includes(ALL_EVENTS) || endpoint.events.includes(type);
}

export type EmitInput = {
  workspaceId: Id<"workspaces">;
  type: WebhookEventType;
  data: Record<string, unknown>;
  // The contact whose personal data the event carries
  contactId?: Id<"visitors">;
  // webhook.test: this endpoint only, even disabled
  endpointId?: Id<"webhookEndpoints">;
};

/** Records an event and schedules its deliveries. Returns its id, or null without workspace. */
export async function emitWebhookEvent(
  ctx: MutationCtx,
  input: EmitInput
): Promise<Id<"webhookEvents"> | null> {
  if (!(await ctx.db.get(input.workspaceId))) {
    return null;
  }
  const now = Date.now();
  const eventId = await ctx.db.insert("webhookEvents", {
    workspaceId: input.workspaceId,
    type: input.type,
    data: encodeData(input.data),
    ...(input.contactId ? { contactId: input.contactId } : {}),
    ...(input.endpointId ? { endpointId: input.endpointId } : {}),
    createdAt: now,
  });

  const { access } = await getEffectiveWorkspaceAccess(ctx, input.workspaceId, now);
  if (access === "read_only") {
    return eventId;
  }

  let endpoints: Doc<"webhookEndpoints">[];
  if (input.endpointId) {
    const endpoint = await ctx.db.get(input.endpointId);
    endpoints = endpoint && endpoint.workspaceId === input.workspaceId ? [endpoint] : [];
  } else {
    endpoints = (
      await ctx.db
        .query("webhookEndpoints")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", input.workspaceId))
        .take(MAX_ENDPOINTS_PER_WORKSPACE * 2)
    ).filter((endpoint) => endpoint.status === "enabled" && endpointWants(endpoint, input.type));
  }

  let queued = false;
  for (const endpoint of endpoints) {
    const base = {
      workspaceId: input.workspaceId,
      endpointId: endpoint._id,
      eventId,
      eventType: input.type,
      attempts: [],
      lane: laneOf(input.workspaceId),
      createdAt: now,
      updatedAt: now,
    };
    // A full queue (1,000 pending deliveries) takes no more events; a test is asked for by hand
    if (endpoint.queueFullSince !== undefined && !input.endpointId) {
      await ctx.db.insert("webhookDeliveries", {
        ...base,
        status: "canceled",
        canceledReason: "queue_full",
      });
      continue;
    }
    await ctx.db.insert("webhookDeliveries", { ...base, status: "pending", nextAttemptAt: now });
    queued = true;
  }
  if (queued) {
    await scheduleDispatch(ctx);
  }
  return eventId;
}

// Moved by batches: an event holds up to 64 KB
const REASSIGN_EVENTS_BATCH = 50;
const REASSIGN_CONTACT_EVENTS_REF = makeFunctionReference<
  "mutation",
  { fromContactId: Id<"visitors">; toContactId: Id<"visitors"> },
  null
>("webhooks/emit:reassignContactEvents") as unknown as FunctionReference<
  "mutation",
  "internal",
  { fromContactId: Id<"visitors">; toContactId: Id<"visitors"> },
  null
>;

async function moveContactEvents(
  ctx: MutationCtx,
  fromContactId: Id<"visitors">,
  toContactId: Id<"visitors">,
  batch: number
): Promise<void> {
  const events = await ctx.db
    .query("webhookEvents")
    .withIndex("by_contact_id", (q) => q.eq("contactId", fromContactId))
    .take(batch);
  for (const event of events) {
    await ctx.db.patch(event._id, { contactId: toContactId });
  }
  if (events.length === batch) {
    await ctx.scheduler.runAfter(0, REASSIGN_CONTACT_EVENTS_REF, { fromContactId, toContactId });
  }
}

/**
 * A visitor merged into a contact (visitors/mutations.ts): their events now belong to that
 * contact, so that erasing the contact erases them too (article 12.3 of the DPA). A first batch
 * moves in the merge itself, the rest right after.
 */
export async function reassignContactEventsOnMerge(
  ctx: MutationCtx,
  fromContactId: Id<"visitors">,
  toContactId: Id<"visitors">
): Promise<void> {
  await moveContactEvents(ctx, fromContactId, toContactId, 20);
}

export const reassignContactEvents = internalMutation({
  args: { fromContactId: v.id("visitors"), toContactId: v.id("visitors") },
  handler: async (ctx, args): Promise<null> => {
    await moveContactEvents(ctx, args.fromContactId, args.toContactId, REASSIGN_EVENTS_BATCH);
    return null;
  },
});

// ---- Conversations and messages ----

type ConversationEventType =
  | "conversation.created"
  | "conversation.assigned"
  | "conversation.status_changed"
  | "conversation.ai_handoff"
  | "conversation.rated";

/** A conversation event, with the conversation as it is now in the transaction. */
export async function emitConversationEvent(
  ctx: MutationCtx,
  type: ConversationEventType,
  conversationId: Id<"conversations">,
  previous?: Record<string, unknown>
): Promise<void> {
  const conversation = await ctx.db.get(conversationId);
  if (!conversation) {
    return;
  }
  const object = await loadConversation(ctx, conversation);
  await emitWebhookEvent(ctx, {
    workspaceId: conversation.workspaceId,
    type,
    data: previous ? { object, previous } : { object },
    contactId: conversation.visitorId,
  });
}

/** `conversation.status_changed`, when the status did change. */
export async function emitConversationStatusChanged(
  ctx: MutationCtx,
  conversationId: Id<"conversations">,
  previousStatus: Doc<"conversations">["status"],
  status: Doc<"conversations">["status"]
): Promise<void> {
  if (previousStatus !== status) {
    await emitConversationEvent(ctx, "conversation.status_changed", conversationId, {
      status: previousStatus,
    });
  }
}

/** `conversation.assigned`, when the assignee did change. */
export async function emitConversationAssigned(
  ctx: MutationCtx,
  conversationId: Id<"conversations">,
  previousAssigneeId: Id<"users"> | undefined,
  assigneeId: Id<"users"> | undefined
): Promise<void> {
  if (previousAssigneeId !== assigneeId) {
    await emitConversationEvent(ctx, "conversation.assigned", conversationId, {
      assigneeId: previousAssigneeId ?? null,
    });
  }
}

/**
 * `message.received` for a contact's message, `message.sent` for a reply of the team, the AI
 * agent or the API. A reply held for its translation is announced once sent, translated.
 */
export async function emitMessageEvent(
  ctx: MutationCtx,
  messageId: Id<"messages">
): Promise<void> {
  const message = await ctx.db.get(messageId);
  const conversation = message ? await ctx.db.get(message.conversationId) : null;
  if (!message || !conversation) {
    return;
  }
  const [object] = await loadMessages(ctx, conversation, [message]);
  await emitWebhookEvent(ctx, {
    workspaceId: conversation.workspaceId,
    type: message.senderType === "visitor" ? "message.received" : "message.sent",
    data: { object, conversation: await loadConversation(ctx, conversation) },
    contactId: conversation.visitorId,
  });
}

// ---- Contacts ----

type IdentityFields = { email?: string | null; externalUserId?: string | null };

/** A contact is someone once they have an e-mail address or an id in the customer's system. */
export function isIdentifiedContact(contact: IdentityFields | null | undefined): boolean {
  return Boolean(contact?.email?.trim() || contact?.externalUserId?.trim());
}

/**
 * `contact.identified` when a contact that was not identified now is: a new contact created
 * with an e-mail address, or an anonymous visitor who gives one.
 */
export async function emitContactIdentifiedIfNew(
  ctx: MutationCtx,
  wasIdentified: boolean,
  visitorId: Id<"visitors">
): Promise<void> {
  if (wasIdentified) {
    return;
  }
  const visitor = await ctx.db.get(visitorId);
  if (!visitor || !isIdentifiedContact(visitor)) {
    return;
  }
  await emitWebhookEvent(ctx, {
    workspaceId: visitor.workspaceId,
    type: "contact.identified",
    data: { object: serializeContact(visitor) },
    contactId: visitor._id,
  });
}

/** `contact.deleted`: identifiers only, so it is kept and delivered after the erasure. */
export async function emitContactDeleted(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  visitorId: Id<"visitors">
): Promise<void> {
  await emitWebhookEvent(ctx, {
    workspaceId,
    type: "contact.deleted",
    data: { object: { object: "contact", id: visitorId, deleted: true } },
  });
}

// Contacts of a workspace sharing one address: rare (a visitor's lead form, an import)
const MAX_CONTACTS_PER_SUPPRESSED_EMAIL = 20;

/**
 * `contact.email_suppressed`, once for each contact who has this address (each event is erased
 * with its contact), or once with `object: null` when none has it.
 */
export async function emitContactEmailSuppressed(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string,
  reason: Doc<"emailSuppressions">["reason"]
): Promise<void> {
  const visitors = await ctx.db
    .query("visitors")
    .withIndex("by_email", (q) => q.eq("workspaceId", workspaceId).eq("email", email))
    .take(MAX_CONTACTS_PER_SUPPRESSED_EMAIL);
  if (visitors.length === 0) {
    await emitWebhookEvent(ctx, {
      workspaceId,
      type: "contact.email_suppressed",
      data: { object: null, email, reason },
    });
    return;
  }
  for (const visitor of visitors) {
    await emitWebhookEvent(ctx, {
      workspaceId,
      type: "contact.email_suppressed",
      data: { object: serializeContact(visitor), email, reason },
      contactId: visitor._id,
    });
  }
}

// ---- Tickets ----

type TicketEventType = "ticket.created" | "ticket.status_changed" | "ticket.assigned";

export async function emitTicketEvent(
  ctx: MutationCtx,
  type: TicketEventType,
  ticketId: Id<"tickets">,
  previous?: Record<string, unknown>
): Promise<void> {
  const ticket = await ctx.db.get(ticketId);
  if (!ticket) {
    return;
  }
  const object = await loadTicket(ctx, ticket);
  await emitWebhookEvent(ctx, {
    workspaceId: ticket.workspaceId,
    type,
    data: previous ? { object, previous } : { object },
    contactId: ticket.visitorId,
  });
}

/** `ticket.commented`, for a public reply or an internal note (`internal` in the object). */
export async function emitTicketCommented(
  ctx: MutationCtx,
  commentId: Id<"ticketComments">
): Promise<void> {
  const comment = await ctx.db.get(commentId);
  const ticket = comment ? await ctx.db.get(comment.ticketId) : null;
  if (!comment || !ticket) {
    return;
  }
  const [object] = await loadTicketComments(ctx, [comment]);
  await emitWebhookEvent(ctx, {
    workspaceId: ticket.workspaceId,
    type: "ticket.commented",
    data: { object, ticket: await loadTicket(ctx, ticket) },
    contactId: ticket.visitorId,
  });
}

// ---- Surveys ----

export async function emitSurveyResponseCompleted(
  ctx: MutationCtx,
  responseId: Id<"surveyResponses">
): Promise<void> {
  const response = await ctx.db.get(responseId);
  const survey = response ? await ctx.db.get(response.surveyId) : null;
  if (!response || !survey || response.status !== "completed") {
    return;
  }
  const visitor = response.visitorId ? await ctx.db.get(response.visitorId) : null;
  await emitWebhookEvent(ctx, {
    workspaceId: survey.workspaceId,
    type: "survey.response_completed",
    data: {
      object: serializeSurveyResponse(response),
      survey: serializeSurvey(survey),
      contact: visitor ? serializeContactSummary(visitor) : null,
    },
    ...(visitor ? { contactId: visitor._id } : {}),
  });
}

// ---- Help center articles ----

type ArticleEventType = "article.published" | "article.updated" | "article.unpublished";

/**
 * An article event for one language: the help center's default language (the article itself)
 * or a translation. The article is sent in full, with the translation concerned.
 */
export async function emitArticleEvent(
  ctx: MutationCtx,
  type: ArticleEventType,
  articleId: Id<"articles">,
  language?: string
): Promise<void> {
  const article = await ctx.db.get(articleId);
  if (!article) {
    return;
  }
  const defaultLanguage = await loadDefaultLanguage(ctx, article.workspaceId);
  const eventLanguage = language ?? defaultLanguage;
  let translation: Doc<"articleTranslations"> | null = null;
  if (eventLanguage !== defaultLanguage) {
    translation = await ctx.db
      .query("articleTranslations")
      .withIndex("by_article_and_language", (q) =>
        q
          .eq("articleId", article._id)
          .eq("language", eventLanguage as Doc<"articleTranslations">["language"])
      )
      .first();
  }
  await emitWebhookEvent(ctx, {
    workspaceId: article.workspaceId,
    type,
    data: {
      object: serializeArticle(article, defaultLanguage),
      language: eventLanguage,
      translation: translation ? serializeArticleTranslation(article, translation) : null,
    },
  });
}

/** Languages of an article visible in the help center: its own, and its published translations. */
export async function publishedArticleLanguages(
  ctx: MutationCtx,
  article: Doc<"articles">
): Promise<string[]> {
  const translations = await ctx.db
    .query("articleTranslations")
    .withIndex("by_article_and_language", (q) => q.eq("articleId", article._id))
    .take(100);
  return [
    await loadDefaultLanguage(ctx, article.workspaceId),
    ...translations.filter((t) => t.status === "published").map((t) => t.language),
  ];
}

/** The same event for every language of a published article. */
export async function emitArticleEventForLanguages(
  ctx: MutationCtx,
  type: ArticleEventType,
  articleId: Id<"articles">,
  languages: string[]
): Promise<void> {
  for (const language of languages) {
    await emitArticleEvent(ctx, type, articleId, language);
  }
}

/** `article.unpublished` for a deleted article: identifiers only. */
export async function emitArticleDeleted(
  ctx: MutationCtx,
  article: Pick<Doc<"articles">, "_id" | "workspaceId">,
  languages: string[]
): Promise<void> {
  for (const language of languages) {
    await emitWebhookEvent(ctx, {
      workspaceId: article.workspaceId,
      type: "article.unpublished",
      data: {
        object: { object: "article", id: article._id, deleted: true },
        language,
        translation: null,
      },
    });
  }
}
