import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Trials that ended, read-only reminder e-mails and data retention (billing, #47)
crons.interval("billing lifecycle", { hours: 1 }, internal.billing.subscriptions.runLifecycle, {});

// Expired view marks and searches of the help center statistics (#192)
crons.interval(
  "help center statistics cleanup",
  { hours: 6 },
  internal.articleStats.purgeExpired,
  {}
);

// Website and documentation pages of the visitor agent, read again each week (#250)
crons.interval(
  "visitor agent website recrawl",
  { hours: 24 },
  internal.websiteSources.scheduleDueRecrawls,
  {}
);
// Counters of past windows and Idempotency-Key responses older than 24 hours (public API, #33)
crons.interval(
  "public API cleanup",
  { minutes: 10 },
  internal.publicApi.rateLimit.purgeExpired,
  {}
);
crons.interval(
  "public API idempotency cleanup",
  { hours: 1 },
  internal.publicApi.idempotency.purgeExpired,
  {}
);

// Webhook events and delivery log older than 30 days (#34)
crons.interval("webhooks cleanup", { hours: 1 }, internal.webhooks.delivery.purgeExpired, {});
// Passage of the webhook dispatcher, in case one was missed (#34)
crons.interval("webhooks dispatch", { minutes: 1 }, internal.webhooks.dispatcher.dispatch, {});
// Expired OAuth tokens, codes and authorization requests, and clients unused for long (#270)
crons.interval("MCP OAuth cleanup", { hours: 1 }, internal.oauth.purgeExpired, {});

// Snoozed conversations whose wake-up time has passed go back to open
crons.interval(
  "reopen due snoozed conversations",
  { minutes: 5 },
  internal.conversations.reopenDueSnoozed,
  {}
);

export default crons;
