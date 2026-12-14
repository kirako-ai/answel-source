// Objects of the public API (#33), as zod schemas. They type the serializers
// (serializers.ts) and describe the responses in the OpenAPI document: each schema is
// registered under its component name. Fields are camelCase, dates ISO 8601 (UTC), ids the
// Convex ids as they are (decision of 2026-12-13).

import { z } from "zod";
import { WEBHOOK_EVENT_TYPES } from "../webhooks/catalog";

export const apiSchemas = z.registry<{ id: string }>();

function component<T extends z.ZodType>(id: string, schema: T): T {
  apiSchemas.add(schema, { id });
  return schema;
}

const isoDateTime = z.string().describe("ISO 8601 date and time (UTC).");
const nullableDate = isoDateTime.nullable();
const jsonRecord = z.record(z.string(), z.unknown());

export const listEnvelope = <T extends z.ZodType>(item: T) =>
  z.object({
    object: z.literal("list"),
    data: z.array(item),
    nextCursor: z
      .string()
      .nullable()
      .describe("Cursor of the next page; null on the last page."),
    hasMore: z.boolean(),
  });

const deletedObject = (object: string) =>
  z.object({ object: z.literal(object), id: z.string(), deleted: z.literal(true) });

// ---- Workspace, key, members ----

export const memberSchema = component(
  "Member",
  z.object({
    object: z.literal("member"),
    id: z.string().describe("Id of the member (a user id)."),
    name: z.string().nullable(),
    email: z.string().nullable(),
    role: z.enum(["owner", "admin", "agent", "viewer"]),
    avatarUrl: z.string().nullable(),
    joinedAt: nullableDate,
  })
);

export const meSchema = component(
  "Me",
  z.object({
    object: z.literal("me"),
    workspace: z.object({
      object: z.literal("workspace"),
      id: z.string(),
      name: z.string(),
      createdAt: isoDateTime,
      access: z
        .enum(["full", "read_only"])
        .describe("read_only: writes are refused until the subscription is active."),
      subscriptionStatus: z.string().nullable(),
      trialEndsAt: nullableDate,
      helpCenterDefaultLanguage: z.string(),
    }),
    apiKey: z.object({
      object: z.literal("api_key"),
      id: z.string(),
      name: z.string(),
      prefix: z.string(),
      scope: z.enum(["read", "read_write"]),
      createdAt: isoDateTime,
    }),
    defaultAuthor: memberSchema
      .nullable()
      .describe("Member who signs replies sent without authorId."),
  })
);

// ---- Contacts ----

export const contactSummarySchema = component(
  "ContactSummary",
  z.object({
    object: z.literal("contact"),
    id: z.string(),
    name: z.string().nullable(),
    email: z.string().nullable(),
    externalUserId: z.string().nullable(),
  })
);

export const contactSchema = component(
  "Contact",
  z.object({
    object: z.literal("contact"),
    id: z.string(),
    readableId: z.string().nullable(),
    name: z.string().nullable(),
    email: z.string().nullable(),
    externalUserId: z.string().nullable().describe("Id of the user in your own system."),
    language: z.string().nullable(),
    customAttributes: jsonRecord,
    location: z
      .object({
        city: z.string().nullable(),
        region: z.string().nullable(),
        country: z.string().nullable(),
        countryCode: z.string().nullable(),
      })
      .nullable(),
    identityVerified: z.boolean(),
    firstSeenAt: nullableDate,
    lastSeenAt: nullableDate,
    createdAt: isoDateTime,
  })
);

export const contactEventSchema = component(
  "ContactEvent",
  z.object({
    object: z.literal("event"),
    id: z.string(),
    contactId: z.string(),
    name: z.string(),
    type: z.string().describe("manual for events you send, otherwise page_view, session_start..."),
    properties: jsonRecord.nullable(),
    url: z.string().nullable(),
    occurredAt: isoDateTime,
  })
);

export const contactDeletionSchema = component(
  "ContactDeletion",
  z.object({
    object: z.literal("contact"),
    id: z.string(),
    deleted: z.literal(true),
    deletionJobId: z
      .string()
      .describe("The contact is gone at once; its data is erased in the background."),
  })
);

export const contactExportSchema = component(
  "ContactExport",
  z
    .object({
      object: z.literal("contact_export"),
      exportedAt: isoDateTime,
      truncated: z.boolean(),
    })
    .catchall(z.unknown())
    .describe(
      "Everything answel holds about the contact, as the app's export: profile, conversations, tickets, events, survey answers."
    )
);

// ---- Conversations ----

const tagRefSchema = z.object({ id: z.string(), name: z.string() });

export const conversationSchema = component(
  "Conversation",
  z.object({
    object: z.literal("conversation"),
    id: z.string(),
    status: z.enum(["open", "closed", "snoozed"]),
    channel: z.enum(["chat", "email"]),
    subject: z.string().nullable(),
    contact: contactSummarySchema.nullable(),
    assigneeId: z.string().nullable(),
    tags: z.array(tagRefSchema),
    ai: z.object({
      state: z
        .enum(["none", "ai_handled", "handoff"])
        .describe("ai_handled: the AI agent answers; handoff: handed to the team."),
      handoffReason: z.string().nullable(),
      confidence: z.number().nullable(),
      lastResponseAt: nullableDate,
    }),
    satisfaction: z
      .object({
        rating: z.number(),
        comment: z.string().nullable(),
        createdAt: isoDateTime,
      })
      .nullable(),
    unreadByTeam: z.number(),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    lastMessageAt: nullableDate,
    firstResponseAt: nullableDate,
    resolvedAt: nullableDate,
  })
);

const attachmentSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number(),
  url: z.string().nullable().describe("Temporary link to the file."),
});

const translationSchema = z
  .object({
    body: z.string(),
    sourceLanguage: z.string(),
    targetLanguage: z.string(),
  })
  .nullable()
  .describe(
    "Automatic translation: the team's version of a contact message or of an AI answer, or the version sent to the contact of a team reply."
  );

export const messageSchema = component(
  "Message",
  z.object({
    object: z.literal("message"),
    id: z.string(),
    conversationId: z.string(),
    authorType: z.enum(["contact", "member", "bot"]),
    authorId: z.string().nullable(),
    body: z.string().describe("The text as written."),
    translation: translationSchema,
    translationStatus: z
      .enum(["pending", "failed"])
      .nullable()
      .describe("pending: a reply waiting for its translation before it is sent."),
    channel: z.enum(["chat", "email"]),
    attachments: z.array(attachmentSchema),
    createdAt: isoDateTime,
  })
);

export const noteSchema = component(
  "Note",
  z.object({
    object: z.literal("note"),
    id: z.string(),
    conversationId: z.string(),
    authorId: z.string(),
    body: z.string(),
    mentionedMemberIds: z.array(z.string()),
    createdAt: isoDateTime,
  })
);

export const conversationSearchResultSchema = component(
  "ConversationSearchResult",
  z.object({
    object: z.literal("conversation_search_result"),
    conversation: conversationSchema,
    matchedContact: z.boolean(),
    match: z
      .object({
        messageId: z.string(),
        snippet: z.string(),
        createdAt: isoDateTime,
      })
      .nullable(),
  })
);

// ---- Tickets ----

export const ticketSchema = component(
  "Ticket",
  z.object({
    object: z.literal("ticket"),
    id: z.string(),
    subject: z.string(),
    description: z.string().nullable(),
    status: z.enum(["submitted", "in_progress", "waiting_on_customer", "resolved"]),
    priority: z.enum(["low", "normal", "high", "urgent"]),
    contact: contactSummarySchema.nullable(),
    conversationId: z.string().nullable(),
    assigneeId: z.string().nullable(),
    formId: z.string().nullable(),
    formData: jsonRecord.nullable(),
    resolutionSummary: z.string().nullable(),
    attachments: z.array(attachmentSchema),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    resolvedAt: nullableDate,
  })
);

export const ticketCommentSchema = component(
  "TicketComment",
  z.object({
    object: z.literal("ticket_comment"),
    id: z.string(),
    ticketId: z.string(),
    authorType: z.enum(["member", "contact", "system"]),
    authorId: z.string().nullable(),
    body: z.string(),
    internal: z.boolean().describe("An internal note, never shown to the contact."),
    translation: translationSchema,
    translationStatus: z.enum(["pending", "failed"]).nullable(),
    attachments: z.array(attachmentSchema),
    createdAt: isoDateTime,
  })
);

export const ticketFormSchema = component(
  "TicketForm",
  z.object({
    object: z.literal("ticket_form"),
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    isDefault: z.boolean(),
    fields: z.array(
      z.object({
        id: z.string(),
        type: z.enum(["text", "textarea", "select", "multi-select", "number", "date"]),
        label: z.string(),
        placeholder: z.string().nullable(),
        required: z.boolean(),
        options: z.array(z.string()).nullable(),
      })
    ),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

// ---- Help center ----

export const collectionSchema = component(
  "Collection",
  z.object({
    object: z.literal("collection"),
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    icon: z.string().nullable(),
    parentId: z.string().nullable(),
    order: z.number(),
    translations: z.array(
      z.object({
        language: z.string(),
        name: z.string(),
        description: z.string().nullable(),
      })
    ),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

const articleFields = {
  object: z.literal("article"),
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  collectionId: z.string().nullable(),
  status: z.enum(["draft", "published", "archived"]),
  visibility: z.enum(["public", "internal"]).describe("internal: for the team and the AI agent."),
  language: z.string().describe("The help center's default language, in which the article is written."),
  tags: z.array(z.string()),
  authorId: z.string().nullable(),
  order: z.number(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  publishedAt: nullableDate,
};

export const articleSummarySchema = component(
  "ArticleSummary",
  z.object(articleFields).describe("An article without its body, as lists return it.")
);

export const articleSchema = component(
  "Article",
  z.object({ ...articleFields, body: z.string().describe("Markdown.") })
);

export const articleTranslationSchema = component(
  "ArticleTranslation",
  z.object({
    object: z.literal("article_translation"),
    articleId: z.string(),
    language: z.string(),
    title: z.string(),
    slug: z.string(),
    body: z.string(),
    status: z
      .enum(["draft", "published"])
      .describe("A published translation is visible once the article itself is published."),
    outdated: z
      .boolean()
      .describe("The article changed after this translation was last edited."),
    updatedAt: isoDateTime,
    publishedAt: nullableDate,
  })
);

export const articleStatsSchema = component(
  "ArticleStats",
  z.object({
    object: z.literal("article_stats"),
    articleId: z.string(),
    days: z.number().describe("Period: the last 7, 30 or 90 days, today included (UTC)."),
    views: z.number().describe("One view per reader, article and day."),
    helpful: z.number(),
    notHelpful: z.number(),
    helpfulRatio: z.number().nullable(),
    daily: z.array(
      z.object({
        day: z.string().describe("YYYY-MM-DD (UTC)."),
        views: z.number(),
        helpful: z.number(),
        notHelpful: z.number(),
      })
    ),
  })
);

export const snippetSchema = component(
  "Snippet",
  z.object({
    object: z.literal("snippet"),
    id: z.string(),
    name: z.string(),
    body: z.string(),
    shortcut: z.string().nullable(),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

// ---- Tags ----

export const tagSchema = component(
  "Tag",
  z.object({
    object: z.literal("tag"),
    id: z.string(),
    name: z.string(),
    color: z.string().nullable(),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

// ---- Surveys ----

export const surveySchema = component(
  "Survey",
  z.object({
    object: z.literal("survey"),
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    format: z.enum(["small", "large"]),
    status: z.enum(["draft", "active", "paused", "archived"]),
    questions: z.array(jsonRecord),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

export const surveyResponseSchema = component(
  "SurveyResponse",
  z.object({
    object: z.literal("survey_response"),
    id: z.string(),
    surveyId: z.string(),
    contactId: z.string().nullable(),
    status: z.enum(["partial", "completed"]),
    answers: z.array(z.object({ questionId: z.string(), value: z.unknown() })),
    startedAt: isoDateTime,
    completedAt: nullableDate,
  })
);

// ---- Campaigns and product messages: read and status only ----

const outboundFields = {
  id: z.string(),
  name: z.string(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
};

export const emailCampaignSchema = component(
  "EmailCampaign",
  z.object({
    object: z.literal("email_campaign"),
    ...outboundFields,
    subject: z.string(),
    status: z.enum(["draft", "scheduled", "sending", "sent", "paused"]),
    scheduledAt: nullableDate,
    sentAt: nullableDate,
    stats: jsonRecord.nullable().describe("Sent, delivered, bounced, complained, unsubscribed."),
  })
);

export const pushCampaignSchema = component(
  "PushCampaign",
  z.object({
    object: z.literal("push_campaign"),
    ...outboundFields,
    title: z.string(),
    body: z.string(),
    status: z.enum(["draft", "scheduled", "sending", "sent", "paused"]),
    scheduledAt: nullableDate,
    sentAt: nullableDate,
    stats: jsonRecord.nullable(),
  })
);

export const seriesSchema = component(
  "Series",
  z.object({
    object: z.literal("series"),
    ...outboundFields,
    description: z.string().nullable(),
    status: z.enum(["draft", "active", "paused", "archived"]),
    stats: jsonRecord.nullable(),
  })
);

export const inAppMessageSchema = component(
  "InAppMessage",
  z.object({
    object: z.literal("in_app_message"),
    ...outboundFields,
    type: z.string().describe("chat, post or banner."),
    status: z.string(),
  })
);

export const carouselSchema = component(
  "Carousel",
  z.object({
    object: z.literal("carousel"),
    ...outboundFields,
    status: z.enum(["draft", "active", "paused", "archived"]),
    screenCount: z.number(),
  })
);

export const tourSchema = component(
  "Tour",
  z.object({
    object: z.literal("tour"),
    ...outboundFields,
    description: z.string().nullable(),
    status: z.enum(["draft", "active", "archived"]),
  })
);

export const tooltipSchema = component(
  "Tooltip",
  z.object({
    object: z.literal("tooltip"),
    ...outboundFields,
    content: z.string(),
    elementSelector: z.string(),
    triggerType: z.enum(["hover", "click", "auto"]),
    status: z.enum(["draft", "active"]).describe("A draft is never shown to visitors."),
  })
);

export const checklistSchema = component(
  "Checklist",
  z.object({
    object: z.literal("checklist"),
    ...outboundFields,
    description: z.string().nullable(),
    status: z.enum(["draft", "active", "archived"]),
    taskCount: z.number(),
  })
);

// ---- Leads (#254) ----

export const leadSchema = component(
  "Lead",
  z.object({
    object: z.literal("lead"),
    id: z.string(),
    contactId: z.string(),
    conversationId: z.string(),
    email: z.string(),
    name: z.string().nullable(),
    need: z.string().describe("What the prospect asked for, in their words."),
    bookingClickedAt: nullableDate.describe(
      "When the prospect last opened the booking link; null if they never did."
    ),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

export const leadCapturedEventDataSchema = component(
  "LeadCapturedEventData",
  z.object({
    object: leadSchema,
    contact: contactSummarySchema,
    conversation: conversationSchema,
    transcript: z
      .object({
        messages: z
          .array(messageSchema)
          .describe(
            "Oldest first. The messages the visitor could see: the team's internal notes, a reply still waiting for its translation and answel's own record of the lead are never included."
          ),
        truncated: z
          .boolean()
          .describe(
            "true when older messages were left out so the event stays under 64 KB. The most recent messages are kept, whole. Read the rest with GET /v1/conversations/{id}/messages."
          ),
      })
      .describe("The conversation the prospect was in when they left their details."),
  })
);

export const leadBookingClickedEventDataSchema = component(
  "LeadBookingClickedEventData",
  z.object({
    object: leadSchema,
    contact: contactSummarySchema,
    conversation: conversationSchema,
  })
);

// ---- Webhooks (#34) ----

export const webhookEndpointSchema = component(
  "WebhookEndpoint",
  z.object({
    object: z.literal("webhook_endpoint"),
    id: z.string(),
    url: z.string().describe("Public https address that receives the events."),
    description: z.string().nullable(),
    events: z
      .array(z.string())
      .describe('Event types sent to this endpoint, or ["*"] for every event.'),
    status: z
      .enum(["enabled", "disabled"])
      .describe("A disabled endpoint receives nothing, except a test."),
    disabledReason: z
      .enum(["manual", "failing"])
      .nullable()
      .describe("failing: every delivery failed for 3 days; manual: disabled by your team."),
    disabledAt: nullableDate,
    failingSince: nullableDate.describe("First failed delivery since the last success."),
    previousSecretExpiresAt: nullableDate.describe(
      "After a rotation, the previous secret also signs until this date."
    ),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

export const webhookEndpointWithSecretSchema = component(
  "WebhookEndpointWithSecret",
  webhookEndpointSchema.extend({
    secret: z
      .string()
      .describe("Signing secret (whsec_...). Returned once: store it now."),
  })
);

export const webhookEventSchema = component(
  "WebhookEvent",
  z.object({
    object: z.literal("webhook_event"),
    id: z.string().describe("Id of the event, sent as the webhook-id header."),
    type: z.enum(WEBHOOK_EVENT_TYPES),
    createdAt: isoDateTime,
    workspaceId: z.string(),
    apiVersion: z.literal("v1"),
    data: jsonRecord.describe(
      "data.object is the object as the API returns it (ids only for a deletion). Some events add data.previous (status, assigneeId), data.conversation, data.ticket, data.language..."
    ),
  })
);

export const webhookDeliverySchema = component(
  "WebhookDelivery",
  z.object({
    object: z.literal("webhook_delivery"),
    id: z.string(),
    endpointId: z.string(),
    eventId: z.string(),
    eventType: z.string(),
    status: z.enum(["pending", "succeeded", "failed", "canceled"]),
    attempts: z.array(
      z.object({
        attemptedAt: isoDateTime,
        statusCode: z.number().nullable(),
        durationMs: z.number(),
        error: z.string().nullable(),
        responseBody: z.string().nullable().describe("First kilobyte of the response."),
      })
    ),
    nextAttemptAt: nullableDate,
    canceledReason: z.string().nullable(),
    manual: z.boolean().describe("Sent again by hand: a single attempt."),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
);

// ---- Lists and deletions ----

function registerList(id: string, item: z.ZodType) {
  return component(id, listEnvelope(item));
}

export const LIST_SCHEMAS = {
  MemberList: registerList("MemberList", memberSchema),
  ContactList: registerList("ContactList", contactSchema),
  ContactEventList: registerList("ContactEventList", contactEventSchema),
  ConversationList: registerList("ConversationList", conversationSchema),
  ConversationSearchResultList: registerList(
    "ConversationSearchResultList",
    conversationSearchResultSchema
  ),
  MessageList: registerList("MessageList", messageSchema),
  NoteList: registerList("NoteList", noteSchema),
  TicketList: registerList("TicketList", ticketSchema),
  TicketCommentList: registerList("TicketCommentList", ticketCommentSchema),
  TicketFormList: registerList("TicketFormList", ticketFormSchema),
  CollectionList: registerList("CollectionList", collectionSchema),
  ArticleSummaryList: registerList("ArticleSummaryList", articleSummarySchema),
  ArticleTranslationList: registerList("ArticleTranslationList", articleTranslationSchema),
  SnippetList: registerList("SnippetList", snippetSchema),
  TagList: registerList("TagList", tagSchema),
  SurveyList: registerList("SurveyList", surveySchema),
  SurveyResponseList: registerList("SurveyResponseList", surveyResponseSchema),
  EmailCampaignList: registerList("EmailCampaignList", emailCampaignSchema),
  PushCampaignList: registerList("PushCampaignList", pushCampaignSchema),
  SeriesList: registerList("SeriesList", seriesSchema),
  InAppMessageList: registerList("InAppMessageList", inAppMessageSchema),
  CarouselList: registerList("CarouselList", carouselSchema),
  TourList: registerList("TourList", tourSchema),
  TooltipList: registerList("TooltipList", tooltipSchema),
  ChecklistList: registerList("ChecklistList", checklistSchema),
  WebhookEndpointList: registerList("WebhookEndpointList", webhookEndpointSchema),
  WebhookEventList: registerList("WebhookEventList", webhookEventSchema),
  WebhookDeliveryList: registerList("WebhookDeliveryList", webhookDeliverySchema),
};

export const DELETED_SCHEMAS = {
  DeletedCollection: component("DeletedCollection", deletedObject("collection")),
  DeletedArticle: component("DeletedArticle", deletedObject("article")),
  DeletedSnippet: component("DeletedSnippet", deletedObject("snippet")),
  DeletedTag: component("DeletedTag", deletedObject("tag")),
  DeletedWebhookEndpoint: component("DeletedWebhookEndpoint", deletedObject("webhook_endpoint")),
};

export const errorSchema = component(
  "Error",
  z.object({
    error: z.object({
      type: z.enum([
        "invalid_request_error",
        "authentication_error",
        "permission_error",
        "not_found_error",
        "conflict_error",
        "unprocessable_error",
        "rate_limit_error",
        "api_error",
      ]),
      code: z.string().describe("Stable code, for example workspace_read_only."),
      message: z.string(),
      param: z.string().nullable().describe("The parameter at fault, if any."),
      requestId: z.string(),
    }),
  })
);

/** The schema registered under a component name. */
export function responseSchema(id: string): z.ZodType | null {
  for (const schema of allRegisteredSchemas()) {
    if (apiSchemas.get(schema)?.id === id) {
      return schema;
    }
  }
  return null;
}

function allRegisteredSchemas(): z.ZodType[] {
  return [
    memberSchema,
    meSchema,
    contactSummarySchema,
    contactSchema,
    contactEventSchema,
    contactDeletionSchema,
    contactExportSchema,
    conversationSchema,
    messageSchema,
    noteSchema,
    conversationSearchResultSchema,
    ticketSchema,
    ticketCommentSchema,
    ticketFormSchema,
    collectionSchema,
    articleSummarySchema,
    articleSchema,
    articleTranslationSchema,
    articleStatsSchema,
    snippetSchema,
    tagSchema,
    surveySchema,
    surveyResponseSchema,
    emailCampaignSchema,
    pushCampaignSchema,
    seriesSchema,
    inAppMessageSchema,
    carouselSchema,
    tourSchema,
    tooltipSchema,
    checklistSchema,
    leadSchema,
    leadCapturedEventDataSchema,
    leadBookingClickedEventDataSchema,
    webhookEndpointSchema,
    webhookEndpointWithSecretSchema,
    webhookEventSchema,
    webhookDeliverySchema,
    ...Object.values(LIST_SCHEMAS),
    ...Object.values(DELETED_SCHEMAS),
    errorSchema,
  ];
}
