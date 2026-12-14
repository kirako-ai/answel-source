// Delivery of the webhooks (#34): each attempt runs in an action (the HTTP call), started by
// the dispatcher (webhooks/dispatcher.ts), between a query that reads what to send and a
// mutation that writes the outcome (applyAttemptOutcome) and lets the dispatcher start the next
// attempt. An endpoint whose every attempt has failed for 3 days is disabled, and the owner and
// admins are told by e-mail.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { getEffectiveWorkspaceAccess } from "../billing/access";
import { getWebAppBaseUrl } from "../billing/config";
import type { ReminderContext } from "../billing/subscriptions";
import { sendEmail } from "../email";
import { escapeHtml } from "../lib/emailDelivery";
import { buildWebhookEventJson } from "../publicApi/serializers";
import { RETENTION_MS } from "./catalog";
import { applyAttemptOutcome, scheduleDispatch } from "./dispatcher";
import { sendWebhook, type AttemptOutcome } from "./send";

type DeliveryJob =
  | { kind: "skip" }
  | { kind: "cancel"; reason: string }
  | { kind: "send"; url: string; eventId: string; body: string; secrets: string[] };

// `startedAt` identifies the attempt: an outcome that does not carry the one of the attempt
// running now (its lease ended, the dispatcher went on) is ignored
type AttemptArgs = { deliveryId: Id<"webhookDeliveries">; startedAt: number };
type CancelArgs = AttemptArgs & { reason: string };
type RecordArgs = AttemptArgs & AttemptOutcome;

const GET_JOB_REF = makeFunctionReference<"query", AttemptArgs, DeliveryJob>(
  "webhooks/delivery:getJob"
) as unknown as FunctionReference<"query", "internal", AttemptArgs, DeliveryJob>;

const CANCEL_REF = makeFunctionReference<"mutation", CancelArgs, null>(
  "webhooks/delivery:cancel"
) as unknown as FunctionReference<"mutation", "internal", CancelArgs, null>;

const RECORD_ATTEMPT_REF = makeFunctionReference<"mutation", RecordArgs, null>(
  "webhooks/delivery:recordAttempt"
) as unknown as FunctionReference<"mutation", "internal", RecordArgs, null>;

type EndpointArgs = { endpointId: Id<"webhookEndpoints"> };

const DISABLED_CONTEXT_REF = makeFunctionReference<
  "query",
  EndpointArgs,
  { workspaceId: Id<"workspaces">; url: string } | null
>("webhooks/delivery:getDisabledContext") as unknown as FunctionReference<
  "query",
  "internal",
  EndpointArgs,
  { workspaceId: Id<"workspaces">; url: string } | null
>;

const PURGE_REF = makeFunctionReference<"mutation", Record<string, never>, null>(
  "webhooks/delivery:purgeExpired"
) as unknown as FunctionReference<"mutation", "internal", Record<string, never>, null>;

/** The secrets that sign now: the current one, and the previous one for 24 h after a rotation. */
export function signingSecrets(endpoint: Doc<"webhookEndpoints">, now: number): string[] {
  const secrets = [endpoint.secret];
  if (
    endpoint.previousSecret &&
    endpoint.previousSecretExpiresAt !== undefined &&
    endpoint.previousSecretExpiresAt > now
  ) {
    secrets.push(endpoint.previousSecret);
  }
  return secrets;
}

function isCurrentAttempt(
  delivery: Doc<"webhookDeliveries"> | null,
  startedAt: number
): delivery is Doc<"webhookDeliveries"> {
  return delivery?.status === "pending" && delivery.attemptStartedAt === startedAt;
}

/** What one attempt sends, or why it is dropped. */
export const getJob = internalQuery({
  args: { deliveryId: v.id("webhookDeliveries"), startedAt: v.number() },
  handler: async (ctx, args): Promise<DeliveryJob> => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!isCurrentAttempt(delivery, args.startedAt)) {
      return { kind: "skip" };
    }
    const endpoint = await ctx.db.get(delivery.endpointId);
    if (!endpoint) {
      return { kind: "cancel", reason: "endpoint_deleted" };
    }
    // A test and a delivery sent again by hand reach a disabled endpoint: asked for explicitly
    const explicit = delivery.manual === true || delivery.eventType === "webhook.test";
    if (endpoint.status !== "enabled" && !explicit) {
      return { kind: "cancel", reason: "endpoint_disabled" };
    }
    const event = await ctx.db.get(delivery.eventId);
    if (!event) {
      return { kind: "cancel", reason: "event_expired" };
    }
    if (!(await ctx.db.get(delivery.workspaceId))) {
      return { kind: "cancel", reason: "workspace_deleted" };
    }
    const now = Date.now();
    const { access } = await getEffectiveWorkspaceAccess(ctx, delivery.workspaceId, now);
    if (access === "read_only") {
      return { kind: "cancel", reason: "workspace_read_only" };
    }
    return {
      kind: "send",
      url: endpoint.url,
      eventId: event._id,
      body: buildWebhookEventJson(event),
      secrets: signingSecrets(endpoint, now),
    };
  },
});

/** One attempt of a delivery, started by the dispatcher. */
export const attempt = internalAction({
  args: { deliveryId: v.id("webhookDeliveries"), startedAt: v.number() },
  handler: async (ctx, args): Promise<null> => {
    const job = await ctx.runQuery(GET_JOB_REF, args);
    if (job.kind === "skip") {
      return null;
    }
    if (job.kind === "cancel") {
      await ctx.runMutation(CANCEL_REF, { ...args, reason: job.reason });
      return null;
    }
    const outcome = await sendWebhook({
      url: job.url,
      eventId: job.eventId,
      body: job.body,
      secrets: job.secrets,
    });
    await ctx.runMutation(RECORD_ATTEMPT_REF, { ...args, ...outcome });
    return null;
  },
});

export const cancel = internalMutation({
  args: { deliveryId: v.id("webhookDeliveries"), startedAt: v.number(), reason: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (isCurrentAttempt(delivery, args.startedAt)) {
      await ctx.db.patch(delivery._id, {
        status: "canceled",
        canceledReason: args.reason,
        nextAttemptAt: undefined,
        attemptStartedAt: undefined,
        updatedAt: Date.now(),
      });
      await scheduleDispatch(ctx);
    }
    return null;
  },
});

/** Writes the outcome of an attempt; a passage of the dispatcher takes the freed place. */
export const recordAttempt = internalMutation({
  args: {
    deliveryId: v.id("webhookDeliveries"),
    startedAt: v.number(),
    attemptedAt: v.number(),
    statusCode: v.optional(v.number()),
    durationMs: v.number(),
    error: v.optional(v.string()),
    responseBody: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<null> => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!isCurrentAttempt(delivery, args.startedAt)) {
      return null;
    }
    await applyAttemptOutcome(ctx, delivery, {
      attemptedAt: args.attemptedAt,
      durationMs: args.durationMs,
      ...(args.statusCode !== undefined ? { statusCode: args.statusCode } : {}),
      ...(args.error !== undefined ? { error: args.error } : {}),
      ...(args.responseBody !== undefined ? { responseBody: args.responseBody } : {}),
    });
    await scheduleDispatch(ctx);
    return null;
  },
});

export const getDisabledContext = internalQuery({
  args: { endpointId: v.id("webhookEndpoints") },
  handler: async (ctx, args) => {
    const endpoint = await ctx.db.get(args.endpointId);
    if (!endpoint || endpoint.status !== "disabled" || endpoint.disabledReason !== "failing") {
      return null;
    }
    return { workspaceId: endpoint.workspaceId, url: endpoint.url };
  },
});

// Draft text, to be validated by Gauthier (see the pull request).
export function buildEndpointDisabledEmail(
  workspaceName: string,
  url: string,
  settingsUrl: string | null
): { subject: string; html: string } {
  const subject = `A webhook of "${workspaceName}" was disabled`;
  const button = settingsUrl
    ? `<a href="${escapeHtml(settingsUrl)}" style="display: inline-block; background: #111; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500;">Open webhook settings</a>`
    : "";
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px 20px; background-color: #f5f5f5;">
        <div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 8px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 16px; color: #555; line-height: 1.5;">Every delivery to <strong>${escapeHtml(url)}</strong> has failed for 3 days, so <strong>${escapeHtml(workspaceName)}</strong> stopped sending events to it.</p>
          <p style="margin: 0 0 24px; color: #555; line-height: 1.5;">Fix the endpoint, then enable it again in Settings &gt; Webhooks. The events it missed stay in the event journal for 30 days (GET /v1/events), and each delivery can be sent again, one by one, from the delivery log.</p>
          ${button}
        </div>
      </body>
    </html>
  `;
  return { subject, html };
}

/** Tells the owner and the admins that an endpoint was disabled. */
export const notifyDisabled = internalAction({
  args: { endpointId: v.id("webhookEndpoints") },
  handler: async (ctx, args): Promise<null> => {
    const endpoint = await ctx.runQuery(DISABLED_CONTEXT_REF, args);
    if (!endpoint) {
      return null;
    }
    const context: ReminderContext | null = await ctx.runQuery(
      internal.billing.subscriptions.getReminderContext,
      { workspaceId: endpoint.workspaceId }
    );
    if (!context) {
      return null;
    }
    const baseUrl = getWebAppBaseUrl();
    const email = buildEndpointDisabledEmail(
      context.workspaceName,
      endpoint.url,
      baseUrl ? `${baseUrl}/settings?section=webhooks` : null
    );
    for (const recipient of context.recipients) {
      await sendEmail(recipient, email.subject, email.html);
    }
    return null;
  },
});

// Lots small enough to stay well under the 16 MiB a mutation may read: a delivery is 12 KB
// at most (8 attempts with the first kilobyte of each response), an event 65 KB
const PURGE_DELIVERIES_BATCH = 300;
const PURGE_EVENTS_BATCH = 100;

/** Deletes the events and deliveries older than 30 days, a batch at a time. Run by a cron. */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const cutoff = Date.now() - RETENTION_MS;
    const deliveries = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_created_at", (q) => q.lt("createdAt", cutoff))
      .take(PURGE_DELIVERIES_BATCH);
    for (const delivery of deliveries) {
      await ctx.db.delete(delivery._id);
    }
    const events = await ctx.db
      .query("webhookEvents")
      .withIndex("by_created_at", (q) => q.lt("createdAt", cutoff))
      .take(PURGE_EVENTS_BATCH);
    for (const event of events) {
      await ctx.db.delete(event._id);
    }
    if (deliveries.length === PURGE_DELIVERIES_BATCH || events.length === PURGE_EVENTS_BATCH) {
      await ctx.scheduler.runAfter(0, PURGE_REF, {});
    }
    return null;
  },
});
