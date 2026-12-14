// Serialization of answel's records into the objects of the public API (#33), shared with the
// webhooks (#34): a webhook carries the same object as the API returns. Each function maps a
// Convex document explicitly, field by field, never the raw document, so that a change of
// schema does not change the API (decision of 2026-12-13). The `load...` helpers read what an
// object embeds (its contact, tags, satisfaction rating...) and serialize several at once.

import type { z } from "zod";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { Role } from "../permissions";
import {
  loadSupportAttachmentDescriptorMap,
  materializeSupportAttachmentDescriptors,
} from "../supportAttachments";
import { getHelpCenterDefaultLanguage, isTranslationOutdated } from "../lib/helpCenterLanguages";
import { getArticleVisibility } from "../lib/unifiedArticles";
import { toIso, toIsoRequired } from "./route";
import type {
  articleSchema,
  articleStatsSchema,
  articleSummarySchema,
  articleTranslationSchema,
  carouselSchema,
  checklistSchema,
  collectionSchema,
  contactEventSchema,
  contactSchema,
  contactSummarySchema,
  conversationSchema,
  emailCampaignSchema,
  inAppMessageSchema,
  leadSchema,
  memberSchema,
  messageSchema,
  noteSchema,
  pushCampaignSchema,
  seriesSchema,
  snippetSchema,
  surveyResponseSchema,
  surveySchema,
  tagSchema,
  ticketCommentSchema,
  ticketFormSchema,
  ticketSchema,
  tooltipSchema,
  tourSchema,
  webhookDeliverySchema,
  webhookEndpointSchema,
  webhookEventSchema,
} from "./schemas";

type Reader = Pick<QueryCtx, "db" | "storage">;

export type ApiMember = z.infer<typeof memberSchema>;
export type ApiContact = z.infer<typeof contactSchema>;
export type ApiContactSummary = z.infer<typeof contactSummarySchema>;
export type ApiContactEvent = z.infer<typeof contactEventSchema>;
export type ApiConversation = z.infer<typeof conversationSchema>;
export type ApiMessage = z.infer<typeof messageSchema>;
export type ApiNote = z.infer<typeof noteSchema>;
export type ApiTicket = z.infer<typeof ticketSchema>;
export type ApiTicketComment = z.infer<typeof ticketCommentSchema>;
export type ApiTicketForm = z.infer<typeof ticketFormSchema>;
export type ApiCollection = z.infer<typeof collectionSchema>;
export type ApiArticle = z.infer<typeof articleSchema>;
export type ApiArticleSummary = z.infer<typeof articleSummarySchema>;
export type ApiArticleTranslation = z.infer<typeof articleTranslationSchema>;
export type ApiArticleStats = z.infer<typeof articleStatsSchema>;
export type ApiSnippet = z.infer<typeof snippetSchema>;
export type ApiTag = z.infer<typeof tagSchema>;
export type ApiSurvey = z.infer<typeof surveySchema>;
export type ApiSurveyResponse = z.infer<typeof surveyResponseSchema>;
export type ApiEmailCampaign = z.infer<typeof emailCampaignSchema>;
export type ApiPushCampaign = z.infer<typeof pushCampaignSchema>;
export type ApiSeries = z.infer<typeof seriesSchema>;
export type ApiInAppMessage = z.infer<typeof inAppMessageSchema>;
export type ApiCarousel = z.infer<typeof carouselSchema>;
export type ApiTour = z.infer<typeof tourSchema>;
export type ApiTooltip = z.infer<typeof tooltipSchema>;
export type ApiChecklist = z.infer<typeof checklistSchema>;
export type ApiLead = z.infer<typeof leadSchema>;
export type ApiWebhookEndpoint = z.infer<typeof webhookEndpointSchema>;
export type ApiWebhookEvent = z.infer<typeof webhookEventSchema>;
export type ApiWebhookDelivery = z.infer<typeof webhookDeliverySchema>;

function text(value: string | undefined | null): string | null {
  return value === undefined || value === null ? null : value;
}

function trimmedOrNull(value: string | undefined | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

// ---- Members ----

export function serializeMember(
  user: Pick<Doc<"users">, "_id" | "name" | "email" | "image" | "avatarUrl">,
  membership: Pick<Doc<"workspaceMembers">, "role" | "createdAt"> | null
): ApiMember {
  return {
    object: "member",
    id: user._id,
    name: trimmedOrNull(user.name),
    email: trimmedOrNull(user.email),
    role: (membership?.role ?? "agent") as Role,
    avatarUrl: user.image ?? user.avatarUrl ?? null,
    joinedAt: toIso(membership?.createdAt),
  };
}

// ---- Contacts ----

export function serializeContactSummary(visitor: Doc<"visitors">): ApiContactSummary {
  return {
    object: "contact",
    id: visitor._id,
    name: text(visitor.name),
    email: text(visitor.email),
    externalUserId: text(visitor.externalUserId),
  };
}

export function serializeContact(visitor: Doc<"visitors">): ApiContact {
  return {
    object: "contact",
    id: visitor._id,
    readableId: text(visitor.readableId),
    name: text(visitor.name),
    email: text(visitor.email),
    externalUserId: text(visitor.externalUserId),
    language: text(visitor.language),
    customAttributes: { ...(visitor.customAttributes ?? {}) },
    location: visitor.location
      ? {
          city: text(visitor.location.city),
          region: text(visitor.location.region),
          country: text(visitor.location.country),
          countryCode: text(visitor.location.countryCode),
        }
      : null,
    identityVerified: visitor.identityVerified === true,
    firstSeenAt: toIso(visitor.firstSeenAt),
    lastSeenAt: toIso(visitor.lastSeenAt),
    createdAt: toIsoRequired(visitor.createdAt),
  };
}

export function serializeContactEvent(event: Doc<"events">): ApiContactEvent {
  return {
    object: "event",
    id: event._id,
    contactId: event.visitorId,
    name: event.name,
    type: event.eventType ?? "manual",
    properties: event.properties ? { ...event.properties } : null,
    url: text(event.url),
    occurredAt: toIsoRequired(event.timestamp),
  };
}

// Date fields of the export document (privacy.ts), in milliseconds
const EXPORT_DATE_FIELDS = new Set([
  "exportedAt",
  "createdAt",
  "updatedAt",
  "firstSeenAt",
  "lastSeenAt",
]);
// Data written by the customer or the contact, kept exactly as stored: a custom attribute
// named "renewedAt" or an event property "paidAt" is not a date of ours
const EXPORT_OPAQUE_FIELDS = new Set(["customAttributes", "properties", "answers", "formData"]);

/**
 * The known date fields of an export document as ISO 8601. Custom attributes, event
 * properties, survey answers and form data are left as they are.
 */
export function withIsoDates(value: unknown, key = ""): unknown {
  if (EXPORT_OPAQUE_FIELDS.has(key)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => withIsoDates(item));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .map(([entryKey, entry]) => [entryKey, withIsoDates(entry, entryKey)])
    );
  }
  if (typeof value === "number" && EXPORT_DATE_FIELDS.has(key)) {
    return toIso(value);
  }
  return value;
}

// ---- Conversations ----

type ConversationRelations = {
  visitors: Map<string, Doc<"visitors">>;
  tags: Map<string, Array<{ id: string; name: string }>>;
  csat: Map<string, Doc<"csatResponses">>;
};

async function loadConversationRelations(
  ctx: Reader,
  conversations: Doc<"conversations">[]
): Promise<ConversationRelations> {
  const visitors = new Map<string, Doc<"visitors">>();
  const tags = new Map<string, Array<{ id: string; name: string }>>();
  const csat = new Map<string, Doc<"csatResponses">>();
  const tagNames = new Map<string, string | null>();

  for (const visitorId of new Set(conversations.map((c) => c.visitorId).filter(Boolean))) {
    const visitor = await ctx.db.get(visitorId as Id<"visitors">);
    if (visitor) {
      visitors.set(visitor._id, visitor);
    }
  }
  for (const conversation of conversations) {
    const links = await ctx.db
      .query("conversationTags")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .take(50);
    const refs: Array<{ id: string; name: string }> = [];
    for (const link of links) {
      if (!tagNames.has(link.tagId)) {
        tagNames.set(link.tagId, (await ctx.db.get(link.tagId))?.name ?? null);
      }
      const name = tagNames.get(link.tagId);
      if (name) {
        refs.push({ id: link.tagId, name });
      }
    }
    tags.set(conversation._id, refs);
    if (conversation.csatResponseId) {
      const response = await ctx.db.get(conversation.csatResponseId);
      if (response) {
        csat.set(conversation._id, response);
      }
    }
  }
  return { visitors, tags, csat };
}

function serializeConversationWith(
  conversation: Doc<"conversations">,
  relations: ConversationRelations
): ApiConversation {
  const visitor = conversation.visitorId
    ? relations.visitors.get(conversation.visitorId)
    : undefined;
  const rating = relations.csat.get(conversation._id);
  return {
    object: "conversation",
    id: conversation._id,
    status: conversation.status,
    channel: conversation.channel ?? "chat",
    subject: text(conversation.subject),
    contact: visitor ? serializeContactSummary(visitor) : null,
    assigneeId: conversation.assignedAgentId ?? null,
    tags: relations.tags.get(conversation._id) ?? [],
    ai: {
      state: conversation.aiWorkflowState ?? "none",
      handoffReason: text(conversation.aiHandoffReason),
      confidence: conversation.aiLastConfidence ?? null,
      lastResponseAt: toIso(conversation.aiLastResponseAt),
    },
    satisfaction: rating
      ? {
          rating: rating.rating,
          comment: text(rating.feedback),
          createdAt: toIsoRequired(rating.createdAt),
        }
      : null,
    unreadByTeam: conversation.unreadByAgent ?? 0,
    createdAt: toIsoRequired(conversation.createdAt),
    updatedAt: toIsoRequired(conversation.updatedAt),
    lastMessageAt: toIso(conversation.lastMessageAt),
    firstResponseAt: toIso(conversation.firstResponseAt),
    resolvedAt: toIso(conversation.resolvedAt),
  };
}

export async function loadConversations(
  ctx: Reader,
  conversations: Doc<"conversations">[]
): Promise<ApiConversation[]> {
  const relations = await loadConversationRelations(ctx, conversations);
  return conversations.map((conversation) => serializeConversationWith(conversation, relations));
}

export async function loadConversation(
  ctx: Reader,
  conversation: Doc<"conversations">
): Promise<ApiConversation> {
  return (await loadConversations(ctx, [conversation]))[0];
}

type AttachmentDescriptor = {
  _id: Id<"supportAttachments">;
  fileName: string;
  mimeType: string;
  size: number;
  url?: string;
};

function serializeAttachments(descriptors: AttachmentDescriptor[]) {
  return descriptors.map((descriptor) => ({
    id: descriptor._id,
    fileName: descriptor.fileName,
    mimeType: descriptor.mimeType,
    size: descriptor.size,
    url: descriptor.url ?? null,
  }));
}

function messageAuthorType(senderType: Doc<"messages">["senderType"]): ApiMessage["authorType"] {
  if (senderType === "visitor") return "contact";
  if (senderType === "bot") return "bot";
  return "member";
}

function serializeTranslation(
  translation: Doc<"messages">["translation"]
): ApiMessage["translation"] {
  return translation
    ? {
        body: translation.text,
        sourceLanguage: translation.sourceLanguage,
        targetLanguage: translation.targetLanguage,
      }
    : null;
}

export async function loadMessages(
  ctx: Reader,
  conversation: Pick<Doc<"conversations">, "channel">,
  messages: Doc<"messages">[]
): Promise<ApiMessage[]> {
  const descriptors = await loadSupportAttachmentDescriptorMap(
    ctx,
    messages.flatMap((message) => message.attachmentIds ?? [])
  );
  return messages.map((message) => ({
    object: "message",
    id: message._id,
    conversationId: message.conversationId,
    authorType: messageAuthorType(message.senderType),
    authorId: message.senderType === "bot" ? null : message.senderId,
    body: message.content,
    translation: serializeTranslation(message.translation),
    translationStatus: message.translationStatus ?? null,
    channel: message.channel ?? conversation.channel ?? "chat",
    attachments: serializeAttachments(
      materializeSupportAttachmentDescriptors(message.attachmentIds, descriptors)
    ),
    createdAt: toIsoRequired(message.createdAt),
  }));
}

export function serializeNote(note: Doc<"conversationNotes">): ApiNote {
  return {
    object: "note",
    id: note._id,
    conversationId: note.conversationId,
    authorId: note.authorId,
    body: note.content,
    mentionedMemberIds: [...(note.mentionedUserIds ?? [])],
    createdAt: toIsoRequired(note.createdAt),
  };
}

// ---- Tickets ----

export async function loadTickets(ctx: Reader, tickets: Doc<"tickets">[]): Promise<ApiTicket[]> {
  const visitors = new Map<string, Doc<"visitors">>();
  for (const visitorId of new Set(tickets.map((t) => t.visitorId).filter(Boolean))) {
    const visitor = await ctx.db.get(visitorId as Id<"visitors">);
    if (visitor) {
      visitors.set(visitor._id, visitor);
    }
  }
  const descriptors = await loadSupportAttachmentDescriptorMap(
    ctx,
    tickets.flatMap((ticket) => ticket.attachmentIds ?? [])
  );
  return tickets.map((ticket) => {
    const visitor = ticket.visitorId ? visitors.get(ticket.visitorId) : undefined;
    return {
      object: "ticket",
      id: ticket._id,
      subject: ticket.subject,
      description: text(ticket.description),
      status: ticket.status,
      priority: ticket.priority,
      contact: visitor ? serializeContactSummary(visitor) : null,
      conversationId: ticket.conversationId ?? null,
      assigneeId: ticket.assigneeId ?? null,
      formId: ticket.formId ?? null,
      formData: ticket.formData ? { ...ticket.formData } : null,
      resolutionSummary: text(ticket.resolutionSummary),
      attachments: serializeAttachments(
        materializeSupportAttachmentDescriptors(ticket.attachmentIds, descriptors)
      ),
      createdAt: toIsoRequired(ticket.createdAt),
      updatedAt: toIsoRequired(ticket.updatedAt),
      resolvedAt: toIso(ticket.resolvedAt),
    };
  });
}

export async function loadTicket(ctx: Reader, ticket: Doc<"tickets">): Promise<ApiTicket> {
  return (await loadTickets(ctx, [ticket]))[0];
}

export async function loadTicketComments(
  ctx: Reader,
  comments: Doc<"ticketComments">[]
): Promise<ApiTicketComment[]> {
  const descriptors = await loadSupportAttachmentDescriptorMap(
    ctx,
    comments.flatMap((comment) => comment.attachmentIds ?? [])
  );
  return comments.map((comment) => ({
    object: "ticket_comment",
    id: comment._id,
    ticketId: comment.ticketId,
    authorType:
      comment.authorType === "agent"
        ? "member"
        : comment.authorType === "visitor"
          ? "contact"
          : "system",
    authorId: comment.authorType === "system" ? null : comment.authorId,
    body: comment.content,
    internal: comment.isInternal,
    translation: serializeTranslation(comment.translation),
    translationStatus: comment.translationStatus ?? null,
    attachments: serializeAttachments(
      materializeSupportAttachmentDescriptors(comment.attachmentIds, descriptors)
    ),
    createdAt: toIsoRequired(comment.createdAt),
  }));
}

export function serializeTicketForm(form: Doc<"ticketForms">): ApiTicketForm {
  return {
    object: "ticket_form",
    id: form._id,
    name: form.name,
    description: text(form.description),
    isDefault: form.isDefault,
    fields: form.fields.map((field) => ({
      id: field.id,
      type: field.type,
      label: field.label,
      placeholder: text(field.placeholder),
      required: field.required,
      options: field.options ? [...field.options] : null,
    })),
    createdAt: toIsoRequired(form.createdAt),
    updatedAt: toIsoRequired(form.updatedAt),
  };
}

// ---- Help center ----

export function serializeCollection(collection: Doc<"collections">): ApiCollection {
  return {
    object: "collection",
    id: collection._id,
    name: collection.name,
    slug: collection.slug,
    description: text(collection.description),
    icon: text(collection.icon),
    parentId: collection.parentId ?? null,
    order: collection.order,
    translations: (collection.translations ?? []).map((translation) => ({
      language: translation.language,
      name: translation.name,
      description: text(translation.description),
    })),
    createdAt: toIsoRequired(collection.createdAt),
    updatedAt: toIsoRequired(collection.updatedAt),
  };
}

export function serializeArticleSummary(
  article: Doc<"articles">,
  defaultLanguage: string
): ApiArticleSummary {
  return {
    object: "article",
    id: article._id,
    title: article.title,
    slug: article.slug,
    collectionId: article.collectionId ?? null,
    status: article.status,
    visibility: getArticleVisibility(article),
    language: defaultLanguage,
    tags: [...(article.tags ?? [])],
    authorId: article.authorId ?? null,
    order: article.order,
    createdAt: toIsoRequired(article.createdAt),
    updatedAt: toIsoRequired(article.updatedAt),
    publishedAt: toIso(article.publishedAt),
  };
}

export function serializeArticle(article: Doc<"articles">, defaultLanguage: string): ApiArticle {
  return { ...serializeArticleSummary(article, defaultLanguage), body: article.content };
}

/** The help center's default language of a workspace: the language articles are written in. */
export async function loadDefaultLanguage(
  ctx: Pick<QueryCtx, "db">,
  workspaceId: Id<"workspaces">
): Promise<string> {
  return getHelpCenterDefaultLanguage(await ctx.db.get(workspaceId));
}

export function serializeArticleTranslation(
  article: Doc<"articles">,
  translation: Doc<"articleTranslations">
): ApiArticleTranslation {
  return {
    object: "article_translation",
    articleId: article._id,
    language: translation.language,
    title: translation.title,
    slug: translation.slug,
    body: translation.content,
    status: translation.status,
    outdated: isTranslationOutdated(article, translation),
    updatedAt: toIsoRequired(translation.updatedAt),
    publishedAt: toIso(translation.publishedAt),
  };
}

export function serializeSnippet(snippet: Doc<"snippets">): ApiSnippet {
  return {
    object: "snippet",
    id: snippet._id,
    name: snippet.name,
    body: snippet.content,
    shortcut: text(snippet.shortcut),
    createdAt: toIsoRequired(snippet.createdAt),
    updatedAt: toIsoRequired(snippet.updatedAt),
  };
}

// ---- Tags ----

export function serializeTag(tag: Doc<"tags">): ApiTag {
  return {
    object: "tag",
    id: tag._id,
    name: tag.name,
    color: text(tag.color),
    createdAt: toIsoRequired(tag.createdAt),
    updatedAt: toIsoRequired(tag.updatedAt),
  };
}

// ---- Surveys ----

export function serializeSurvey(survey: Doc<"surveys">): ApiSurvey {
  return {
    object: "survey",
    id: survey._id,
    name: survey.name,
    description: text(survey.description),
    format: survey.format,
    status: survey.status,
    questions: survey.questions.map((question) => ({ ...question })),
    createdAt: toIsoRequired(survey.createdAt),
    updatedAt: toIsoRequired(survey.updatedAt),
  };
}

export function serializeSurveyResponse(response: Doc<"surveyResponses">): ApiSurveyResponse {
  return {
    object: "survey_response",
    id: response._id,
    surveyId: response.surveyId,
    contactId: response.visitorId ?? null,
    status: response.status,
    answers: response.answers.map((answer) => ({
      questionId: answer.questionId,
      value: answer.value,
    })),
    startedAt: toIsoRequired(response.startedAt),
    completedAt: toIso(response.completedAt),
  };
}

// ---- Campaigns and product messages ----

function statsRecord(stats: object | undefined | null): Record<string, unknown> | null {
  return stats ? { ...(stats as Record<string, unknown>) } : null;
}

function scheduledAt(schedule: { type: string; scheduledAt?: number } | undefined): string | null {
  return schedule?.type === "scheduled" ? toIso(schedule.scheduledAt) : null;
}

export function serializeEmailCampaign(campaign: Doc<"emailCampaigns">): ApiEmailCampaign {
  return {
    object: "email_campaign",
    id: campaign._id,
    name: campaign.name,
    subject: campaign.subject,
    status: campaign.status,
    scheduledAt: scheduledAt(campaign.schedule),
    sentAt: toIso(campaign.sentAt),
    stats: statsRecord(campaign.stats),
    createdAt: toIsoRequired(campaign.createdAt),
    updatedAt: toIsoRequired(campaign.updatedAt),
  };
}

export function serializePushCampaign(campaign: Doc<"pushCampaigns">): ApiPushCampaign {
  return {
    object: "push_campaign",
    id: campaign._id,
    name: campaign.name,
    title: campaign.title,
    body: campaign.body,
    status: campaign.status,
    scheduledAt: scheduledAt(campaign.schedule),
    sentAt: toIso(campaign.sentAt),
    stats: statsRecord(campaign.stats),
    createdAt: toIsoRequired(campaign.createdAt),
    updatedAt: toIsoRequired(campaign.updatedAt),
  };
}

export function serializeSeries(series: Doc<"series">): ApiSeries {
  return {
    object: "series",
    id: series._id,
    name: series.name,
    description: text(series.description),
    status: series.status,
    stats: statsRecord(series.stats),
    createdAt: toIsoRequired(series.createdAt),
    updatedAt: toIsoRequired(series.updatedAt),
  };
}

export function serializeInAppMessage(message: Doc<"outboundMessages">): ApiInAppMessage {
  return {
    object: "in_app_message",
    id: message._id,
    name: message.name,
    type: message.type,
    status: message.status,
    createdAt: toIsoRequired(message.createdAt),
    updatedAt: toIsoRequired(message.updatedAt),
  };
}

export function serializeCarousel(carousel: Doc<"carousels">): ApiCarousel {
  return {
    object: "carousel",
    id: carousel._id,
    name: carousel.name,
    status: carousel.status,
    screenCount: carousel.screens.length,
    createdAt: toIsoRequired(carousel.createdAt),
    updatedAt: toIsoRequired(carousel.updatedAt),
  };
}

export function serializeTour(tour: Doc<"tours">): ApiTour {
  return {
    object: "tour",
    id: tour._id,
    name: tour.name,
    description: text(tour.description),
    status: tour.status,
    createdAt: toIsoRequired(tour.createdAt),
    updatedAt: toIsoRequired(tour.updatedAt),
  };
}

export function serializeTooltip(tooltip: Doc<"tooltips">): ApiTooltip {
  return {
    object: "tooltip",
    id: tooltip._id,
    name: tooltip.name,
    content: tooltip.content,
    elementSelector: tooltip.elementSelector,
    triggerType: tooltip.triggerType,
    // Tooltips saved before statuses existed have none: they are shown, so active
    status: tooltip.status ?? "active",
    createdAt: toIsoRequired(tooltip.createdAt),
    updatedAt: toIsoRequired(tooltip.updatedAt),
  };
}

export function serializeChecklist(checklist: Doc<"checklists">): ApiChecklist {
  return {
    object: "checklist",
    id: checklist._id,
    name: checklist.name,
    description: text(checklist.description),
    status: checklist.status,
    taskCount: checklist.tasks.length,
    createdAt: toIsoRequired(checklist.createdAt),
    updatedAt: toIsoRequired(checklist.updatedAt),
  };
}

// ---- Leads (#254) ----

export function serializeLead(lead: Doc<"visitorLeads">): ApiLead {
  return {
    object: "lead",
    id: lead._id,
    contactId: lead.visitorId,
    conversationId: lead.conversationId,
    email: lead.email,
    name: text(lead.name),
    need: lead.need,
    bookingClickedAt: toIso(lead.bookingClickedAt),
    createdAt: toIsoRequired(lead.createdAt),
    updatedAt: toIsoRequired(lead.updatedAt),
  };
}

// ---- Webhooks (#34) ----

/** An endpoint as the API and the settings page show it: never its secret. */
export function serializeWebhookEndpoint(
  endpoint: Doc<"webhookEndpoints">,
  now: number = Date.now()
): ApiWebhookEndpoint {
  const previousSecretActive =
    endpoint.previousSecret !== undefined &&
    endpoint.previousSecretExpiresAt !== undefined &&
    endpoint.previousSecretExpiresAt > now;
  return {
    object: "webhook_endpoint",
    id: endpoint._id,
    url: endpoint.url,
    description: text(endpoint.description),
    events: [...endpoint.events],
    status: endpoint.status,
    disabledReason: endpoint.status === "disabled" ? (endpoint.disabledReason ?? "manual") : null,
    disabledAt: endpoint.status === "disabled" ? toIso(endpoint.disabledAt) : null,
    failingSince: toIso(endpoint.failingSince),
    previousSecretExpiresAt: previousSecretActive ? toIso(endpoint.previousSecretExpiresAt) : null,
    createdAt: toIsoRequired(endpoint.createdAt),
    updatedAt: toIsoRequired(endpoint.updatedAt),
  };
}

/**
 * The body of an event, as sent to the endpoints and returned by GET /v1/events. Built the
 * same way at each attempt from the stored data, so the signed bytes never change.
 */
export function buildWebhookEventJson(
  event: Pick<Doc<"webhookEvents">, "_id" | "type" | "createdAt" | "workspaceId" | "data">
): string {
  return [
    `{"object":"webhook_event"`,
    `"id":${JSON.stringify(event._id)}`,
    `"type":${JSON.stringify(event.type)}`,
    `"createdAt":${JSON.stringify(toIsoRequired(event.createdAt))}`,
    `"workspaceId":${JSON.stringify(event.workspaceId)}`,
    `"apiVersion":"v1"`,
    `"data":${event.data}}`,
  ].join(",");
}

export function serializeWebhookEvent(event: Doc<"webhookEvents">): ApiWebhookEvent {
  return JSON.parse(buildWebhookEventJson(event)) as ApiWebhookEvent;
}

export function serializeWebhookDelivery(delivery: Doc<"webhookDeliveries">): ApiWebhookDelivery {
  return {
    object: "webhook_delivery",
    id: delivery._id,
    endpointId: delivery.endpointId,
    eventId: delivery.eventId,
    eventType: delivery.eventType,
    status: delivery.status,
    attempts: delivery.attempts.map((attempt) => ({
      attemptedAt: toIsoRequired(attempt.attemptedAt),
      statusCode: attempt.statusCode ?? null,
      durationMs: attempt.durationMs,
      error: text(attempt.error),
      responseBody: text(attempt.responseBody),
    })),
    // While an attempt runs, its start (nextAttemptAt then holds the end of its lease)
    nextAttemptAt:
      delivery.status === "pending"
        ? toIso(delivery.attemptStartedAt ?? delivery.nextAttemptAt)
        : null,
    canceledReason: text(delivery.canceledReason),
    manual: delivery.manual === true,
    createdAt: toIsoRequired(delivery.createdAt),
    updatedAt: toIsoRequired(delivery.updatedAt),
  };
}
