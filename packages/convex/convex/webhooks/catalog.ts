// Events of the webhooks (#34): their names, what triggers them, and the limits of delivery.
// Shared by the backend, the public API (OpenAPI description) and the settings page.

import { v } from "convex/values";

export const WEBHOOK_EVENT_TYPES = [
  "conversation.created",
  "conversation.assigned",
  "conversation.status_changed",
  "conversation.ai_handoff",
  "conversation.rated",
  "message.received",
  "message.sent",
  "contact.identified",
  "contact.deleted",
  "contact.email_suppressed",
  "lead.captured",
  "lead.booking_clicked",
  "ticket.created",
  "ticket.status_changed",
  "ticket.assigned",
  "ticket.commented",
  "survey.response_completed",
  "article.published",
  "article.updated",
  "article.unpublished",
  "webhook.test",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

/** `webhook.test` is only sent by the test button, to the endpoint tested. */
export const SUBSCRIBABLE_EVENT_TYPES = WEBHOOK_EVENT_TYPES.filter(
  (type): type is Exclude<WebhookEventType, "webhook.test"> => type !== "webhook.test"
);

/** Subscribes an endpoint to every event, present and future. */
export const ALL_EVENTS = "*";

export const WEBHOOK_EVENT_DESCRIPTIONS: Record<WebhookEventType, string> = {
  "conversation.created": "A conversation starts: widget, inbound e-mail, app or API.",
  "conversation.assigned": "The assignee of a conversation changes or is removed.",
  "conversation.status_changed": "A conversation is closed, snoozed or reopened.",
  "conversation.ai_handoff": "The AI agent hands a conversation over to the team.",
  "conversation.rated": "A contact rates a conversation.",
  "message.received": "A contact writes in a conversation (chat or e-mail).",
  "message.sent": "The team, the AI agent or the API replies in a conversation.",
  "contact.identified": "A contact gets an e-mail address or an external user id for the first time.",
  "contact.deleted": "A contact and their data are deleted.",
  "contact.email_suppressed": "An e-mail address unsubscribes, bounces or complains.",
  "lead.captured":
    "The visitor agent captures a prospect: their details, their need and the public messages of the conversation.",
  "lead.booking_clicked": "A captured prospect opens the booking link, the first time.",
  "ticket.created": "A ticket is created.",
  "ticket.status_changed": "The status of a ticket changes.",
  "ticket.assigned": "The assignee of a ticket changes.",
  "ticket.commented": "A comment or an internal note is added to a ticket.",
  "survey.response_completed": "A contact completes a survey.",
  "article.published": "An article is published in a language.",
  "article.updated": "A published article is edited in a language.",
  "article.unpublished": "An article leaves the help center in a language: unpublished, archived or deleted.",
  "webhook.test": "Sent by the test button only.",
};

export const webhookEventTypeValidator = v.union(
  ...WEBHOOK_EVENT_TYPES.map((type) => v.literal(type))
);

export function isWebhookEventType(value: string): value is WebhookEventType {
  return (WEBHOOK_EVENT_TYPES as readonly string[]).includes(value);
}

export const API_VERSION = "v1";
export const MAX_ENDPOINTS_PER_WORKSPACE = 10;
export const MAX_URL_LENGTH = 2048;
export const MAX_DESCRIPTION_LENGTH = 200;
// 8 attempts over about 45 hours: at once, then after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h, 24 h
export const RETRY_DELAYS_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 3_600_000,
  6 * 3_600_000,
  12 * 3_600_000,
  24 * 3_600_000,
] as const;
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
// An endpoint whose every attempt fails for this long is disabled
export const DISABLE_AFTER_FAILING_MS = 3 * 24 * 3_600_000;
// Events and the delivery log are kept 30 days
export const RETENTION_MS = 30 * 24 * 3_600_000;
// After a rotation, the previous secret still signs for 24 hours
export const PREVIOUS_SECRET_TTL_MS = 24 * 3_600_000;
// 10 seconds in all for an attempt: the answer and the first kilobyte of its body
export const DELIVERY_TIMEOUT_MS = 10_000;
// First kilobyte of the response (UTF-8 bytes), kept to debug
export const MAX_RESPONSE_BODY_BYTES = 1024;
export const MAX_ERROR_BYTES = 300;
// Beyond this, an event carries the ids of its object only (`truncated: true`). With it, 100
// events (a page of GET /v1/events) stay well under the 16 MiB a Convex function may read.
export const MAX_EVENT_DATA_BYTES = 64 * 1024;

// ---- Dispatcher (webhooks/dispatcher.ts) ----

// Attempts running at once for the whole backend: the webhooks never take more than these
// places among the scheduled functions (AI agent, translations, notifications, e-mails...)
export const MAX_CONCURRENT_ATTEMPTS = 10;
// and for one workspace, so that a slow receiver does not hold all of them
export const MAX_CONCURRENT_ATTEMPTS_PER_WORKSPACE = 3;
// Deliveries are spread over lanes by workspace, read one by one: a workspace with a long
// queue only holds back the workspaces of its lane
export const DISPATCH_LANES = 8;
// Due deliveries read per lane and per passage
export const DISPATCH_LANE_SCAN = 10;
// An attempt that has not reported back after this long is taken as lost (failed action) and
// counted as a failed attempt; the delivery goes on with its next attempt
export const ATTEMPT_LEASE_MS = 2 * 60_000;
// A pending delivery overdue by this much is stuck: "Resend" is then allowed
export const STUCK_AFTER_MS = 10 * 60_000;
// Pending deliveries an endpoint may have. Beyond, the events that follow are not queued for it:
// their delivery is recorded as canceled ("queue_full"). Checked at most once a minute.
export const MAX_PENDING_DELIVERIES_PER_ENDPOINT = 1000;
export const BACKLOG_CHECK_INTERVAL_MS = 60_000;
