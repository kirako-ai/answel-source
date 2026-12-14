import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { suppressEmail } from "../convex/emailDelivery";
import {
  addMember,
  call,
  insertContact,
  insertConversation,
  newTestConvex,
  seedWorkspace,
  type Member,
  type TestConvex,
  type Workspace,
} from "./helpers/publicApi";

/**
 * Each webhook event (#34) is emitted once, at the moment of the change, from the shared
 * functions: whoever acts (app, widget, inbound e-mail, API, AI agent), and with the object as
 * the API returns it at that moment.
 */

let t: TestConvex;
let previousStripeKey: string | undefined;
let previousAnthropicKey: string | undefined;

beforeEach(() => {
  // Scheduled jobs (notifications, translations) stay pending: nothing reaches a provider
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  previousAnthropicKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) process.env.STRIPE_SECRET_KEY = previousStripeKey;
  if (previousAnthropicKey !== undefined) process.env.ANTHROPIC_API_KEY = previousAnthropicKey;
  else delete process.env.ANTHROPIC_API_KEY;
});

type RecordedEvent = {
  id: Id<"webhookEvents">;
  type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
};

/** The events recorded since the last call, oldest first. */
function journal(workspaceId: Id<"workspaces">) {
  let seen = 0;
  return async (): Promise<RecordedEvent[]> => {
    const events = await t.run((ctx) =>
      ctx.db
        .query("webhookEvents")
        .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", workspaceId))
        .collect()
    );
    const fresh = events.slice(seen);
    seen = events.length;
    return fresh.map((event) => ({ id: event._id, type: event.type, data: JSON.parse(event.data) }));
  };
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

const types = (events: RecordedEvent[]) => events.map((event) => event.type);

describe("conversations and messages", () => {
  let acme: Workspace;
  let next: () => Promise<RecordedEvent[]>;

  beforeEach(async () => {
    acme = await seedWorkspace(t);
    next = journal(acme.workspaceId);
  });

  it("follows a conversation started and handled through the API", async () => {
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    await next();

    const created = await call(t, acme.writeKey, "POST", "/v1/conversations", {
      body: { contactId, body: "Your import is done" },
    });
    const conversationId = created.body.id;
    const started = await next();
    // Replying assigns the conversation to its author (#180)
    expect(types(started)).toEqual([
      "conversation.created",
      "conversation.assigned",
      "message.sent",
    ]);
    expect(started[0].data.object).toMatchObject({ object: "conversation", id: conversationId });
    expect(started[0].data.object.contact).toMatchObject({ id: contactId, name: "Ada" });
    expect(started[1].data.previous).toEqual({ assigneeId: null });
    expect(started[2].data.object).toMatchObject({
      object: "message",
      authorType: "member",
      body: "Your import is done",
    });
    expect(started[2].data.conversation.id).toBe(conversationId);

    // The contact answers from the widget
    await t.mutation(api.messages.send, {
      conversationId,
      senderId: contactId,
      senderType: "visitor",
      content: "Thanks!",
      visitorId: contactId,
    });
    const received = await next();
    expect(types(received)).toEqual(["message.received"]);
    expect(received[0].data.object).toMatchObject({ authorType: "contact", body: "Thanks!" });
    expect(received[0].data.conversation.unreadByTeam).toBe(1);

    const path = `/v1/conversations/${conversationId}`;
    await call(t, acme.writeKey, "PATCH", path, { body: { status: "closed" } });
    const closed = await next();
    expect(types(closed)).toEqual(["conversation.status_changed"]);
    expect(closed[0].data.previous).toEqual({ status: "open" });
    expect(closed[0].data.object.status).toBe("closed");
    // The same status again changes nothing
    await call(t, acme.writeKey, "PATCH", path, { body: { status: "closed" } });
    expect(await next()).toEqual([]);

    const agent = await addMember(t, acme.workspaceId, "agent", "Grace");
    await call(t, acme.writeKey, "PATCH", path, { body: { assigneeId: agent.userId } });
    const assigned = await next();
    expect(types(assigned)).toEqual(["conversation.assigned"]);
    expect(assigned[0].data.object.assigneeId).toBe(agent.userId);
    await call(t, acme.writeKey, "PATCH", path, { body: { assigneeId: null } });
    const unassigned = await next();
    expect(types(unassigned)).toEqual(["conversation.assigned"]);
    expect(unassigned[0].data).toMatchObject({
      previous: { assigneeId: agent.userId },
      object: { assigneeId: null },
    });
  });

  it("follows the same changes made in the app", async () => {
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    await next();
    const admin = as(acme.admin);

    await admin.mutation(api.conversations.updateStatus, { id: conversationId, status: "snoozed" });
    await admin.mutation(api.conversations.assign, {
      id: conversationId,
      agentId: acme.admin.userId,
    });
    await admin.mutation(api.messages.send, {
      conversationId,
      senderId: acme.admin.userId,
      senderType: "agent",
      content: "On it",
    });
    expect(types(await next())).toEqual([
      "conversation.status_changed",
      "conversation.assigned",
      "message.sent",
    ]);
  });

  it("announces a reply held for its translation once it is sent, translated", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key-not-called";
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId);
    await t.run((ctx) => ctx.db.patch(conversationId, { visitorLanguage: "fr" }));
    await next();

    const reply = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Hello" },
    });
    // Assigned at once; the reply waits for its translation
    expect(types(await next())).toEqual(["conversation.assigned"]);

    await t.mutation(internal.translation.completeOutgoing, {
      messageId: reply.body.id,
      translatedText: "Bonjour",
      sourceLanguage: "en",
      targetLanguage: "fr",
    });
    const sent = await next();
    expect(types(sent)).toEqual(["message.sent"]);
    expect(sent[0].data.object).toMatchObject({
      body: "Hello",
      translation: { body: "Bonjour", sourceLanguage: "en", targetLanguage: "fr" },
    });
    // A second completion finds nothing pending
    await t.mutation(internal.translation.completeOutgoing, { messageId: reply.body.id });
    expect(await next()).toEqual([]);
  });

  it("follows an inbound e-mail, and its answer reopening the conversation", async () => {
    const first = await t.mutation(internal.emailChannel.processInboundEmail, {
      workspaceId: acme.workspaceId,
      from: "Ada Lovelace <ada@example.com>",
      to: ["inbox@mail.answel.com"],
      subject: "Invoice",
      textBody: "My invoice is wrong",
      messageId: "<msg-1@example.com>",
    });
    const opened = await next();
    expect(types(opened)).toEqual(["contact.identified", "conversation.created", "message.received"]);
    expect(opened[0].data.object).toMatchObject({ object: "contact", email: "ada@example.com" });
    expect(opened[1].data.object).toMatchObject({ id: first.conversationId, channel: "email" });
    expect(opened[2].data.object).toMatchObject({ channel: "email", authorType: "contact" });

    await call(t, acme.writeKey, "PATCH", `/v1/conversations/${first.conversationId}`, {
      body: { status: "closed" },
    });
    await next();
    await t.mutation(internal.emailChannel.processInboundEmail, {
      workspaceId: acme.workspaceId,
      from: "ada@example.com",
      to: ["inbox@mail.answel.com"],
      subject: "Re: Invoice",
      textBody: "Any news?",
      messageId: "<msg-2@example.com>",
      inReplyTo: "<msg-1@example.com>",
    });
    const reopened = await next();
    expect(types(reopened)).toEqual(["conversation.status_changed", "message.received"]);
    expect(reopened[0].data).toMatchObject({ previous: { status: "closed" }, object: { status: "open" } });
  });

  it("follows a handoff of the AI agent and its replies", async () => {
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId, {
      status: "closed",
    });
    await next();

    await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId,
      senderId: "ai-agent",
      content: "Here is how to reset your password.",
    });
    const reply = await next();
    expect(types(reply)).toEqual(["message.sent"]);
    expect(reply[0].data.object).toMatchObject({ authorType: "bot", authorId: null });

    await as(acme.admin).mutation(api.aiAgent.handoffToHuman, {
      conversationId,
      reason: "Asked for a human",
    });
    const handoff = await next();
    expect(types(handoff)).toEqual([
      "message.sent",
      "conversation.status_changed",
      "conversation.ai_handoff",
    ]);
    expect(handoff[2].data.object.ai).toMatchObject({
      state: "handoff",
      handoffReason: "Asked for a human",
    });

    // Handed off already: no second message, so no event (#304)
    await as(acme.admin).mutation(api.aiAgent.handoffToHuman, { conversationId });
    expect(types(await next())).toEqual([]);
  });

  it("announces a rating", async () => {
    const contactId = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, contactId, {
      status: "closed",
    });
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("automationSettings", {
        workspaceId: acme.workspaceId,
        suggestArticlesEnabled: false,
        showReplyTimeEnabled: false,
        collectEmailEnabled: false,
        askForRatingEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
    });
    await next();
    await as(acme.admin).mutation(api.reporting.submitCsatResponse, {
      conversationId,
      rating: 5,
      feedback: "Great",
    });
    const rated = await next();
    expect(types(rated)).toEqual(["conversation.rated"]);
    expect(rated[0].data.object.satisfaction).toMatchObject({ rating: 5, comment: "Great" });
  });
});

describe("contacts", () => {
  it("announces a contact once, when they first get an e-mail or an external id", async () => {
    const acme = await seedWorkspace(t);
    const next = journal(acme.workspaceId);

    const anonymous = await insertContact(t, acme.workspaceId, { name: "Anon" });
    await call(t, acme.writeKey, "PATCH", `/v1/contacts/${anonymous}`, { body: { name: "Anon 2" } });
    expect(await next()).toEqual([]);
    await call(t, acme.writeKey, "PATCH", `/v1/contacts/${anonymous}`, {
      body: { email: "anon@example.com" },
    });
    const identified = await next();
    expect(types(identified)).toEqual(["contact.identified"]);
    expect(identified[0].data.object).toMatchObject({ id: anonymous, email: "anon@example.com" });
    await call(t, acme.writeKey, "PATCH", `/v1/contacts/${anonymous}`, {
      body: { externalUserId: "user_42", name: "Anne" },
    });
    expect(await next()).toEqual([]);

    // Created by the upsert with an external id, then found again by it
    await call(t, acme.writeKey, "POST", "/v1/contacts", { body: { externalUserId: "user_43" } });
    expect(types(await next())).toEqual(["contact.identified"]);
    await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { externalUserId: "user_43", email: "u43@example.com" },
    });
    expect(await next()).toEqual([]);

    // From the widget and the SDK
    const boot = await t.mutation(api.widgetSessions.boot, {
      workspaceId: acme.workspaceId,
      sessionId: "session-widget-1",
    });
    expect(await next()).toEqual([]);
    await t.mutation(api.widgetSessions.boot, {
      workspaceId: acme.workspaceId,
      sessionId: "session-widget-1",
      existingVisitorId: boot.visitor._id,
      email: "widget@example.com",
    });
    expect(types(await next())).toEqual(["contact.identified"]);
    await t.mutation(api.widgetSessions.boot, {
      workspaceId: acme.workspaceId,
      sessionId: "session-widget-1",
      existingVisitorId: boot.visitor._id,
      email: "widget@example.com",
      name: "Widget user",
    });
    expect(await next()).toEqual([]);

    const sdk = await t.mutation(api.widgetSessions.boot, {
      workspaceId: acme.workspaceId,
      sessionId: "session-sdk-1",
    });
    await t.mutation(api.visitors.identify, {
      sessionToken: sdk.sessionToken,
      name: "Still anonymous",
    });
    expect(await next()).toEqual([]);
    await t.mutation(api.visitors.identify, {
      sessionToken: sdk.sessionToken,
      externalUserId: "user_44",
    });
    const sdkIdentified = await next();
    expect(types(sdkIdentified)).toEqual(["contact.identified"]);
    expect(sdkIdentified[0].data.object).toMatchObject({
      id: sdk.visitor._id,
      externalUserId: "user_44",
    });
  });

  it("announces a deletion with ids only, and a suppressed address once per contact", async () => {
    const acme = await seedWorkspace(t);
    const next = journal(acme.workspaceId);
    const ada = await insertContact(t, acme.workspaceId, { email: "ada@example.com", name: "Ada" });
    // A second profile with the same address (a lead form, an import)
    const adaLead = await insertContact(t, acme.workspaceId, { email: "ada@example.com" });

    await t.run((ctx) => suppressEmail(ctx, acme.workspaceId, "Ada@Example.com", "unsubscribed"));
    await t.run((ctx) => suppressEmail(ctx, acme.workspaceId, "ada@example.com", "bounced"));
    const suppressed = await next();
    expect(types(suppressed)).toEqual(["contact.email_suppressed", "contact.email_suppressed"]);
    expect(suppressed.map((event) => event.data.object.id).sort()).toEqual([ada, adaLead].sort());
    expect(suppressed[0].data).toMatchObject({
      email: "ada@example.com",
      reason: "unsubscribed",
    });
    // Each one is erased with its contact
    const contactIds = await t.run(async (ctx) =>
      Promise.all(suppressed.map(async (event) => (await ctx.db.get(event.id))?.contactId))
    );
    expect(contactIds.sort()).toEqual([ada, adaLead].sort());
    // An address no contact has: one event, without contact
    await t.run((ctx) => suppressEmail(ctx, acme.workspaceId, "nobody@example.com", "bounced"));
    const alone = await next();
    expect(alone.map((event) => event.data.object)).toEqual([null]);

    await as(acme.owner).mutation(api.privacy.deleteVisitorData, { visitorId: ada });
    const deleted = await next();
    expect(types(deleted)).toEqual(["contact.deleted"]);
    expect(deleted[0].data).toEqual({ object: { object: "contact", id: ada, deleted: true } });
  });
});

describe("merged contacts", () => {
  it("moves a merged visitor's events to the contact they join, by batches", async () => {
    const acme = await seedWorkspace(t);
    const secret = "merge-secret";
    await t.run((ctx) =>
      ctx.db.patch(acme.workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: secret,
      })
    );
    const contactId = await t.run((ctx) =>
      ctx.db.insert("visitors", {
        sessionId: "session-known",
        workspaceId: acme.workspaceId,
        externalUserId: "user_77",
        identityVerified: true,
        createdAt: Date.now(),
      })
    );
    const boot = await t.mutation(api.widgetSessions.boot, {
      workspaceId: acme.workspaceId,
      sessionId: "session-anonymous",
    });
    const visitorId = boot.visitor._id;
    // An anonymous visitor's conversations and messages: more events than the first batch
    await t.run(async (ctx) => {
      for (let index = 0; index < 25; index += 1) {
        await ctx.db.insert("webhookEvents", {
          workspaceId: acme.workspaceId,
          type: "message.received",
          data: "{}",
          contactId: visitorId,
          createdAt: Date.now(),
        });
      }
    });

    const { createHmac } = await import("node:crypto");
    const merged = await t.mutation(api.visitors.identify, {
      visitorId,
      sessionToken: boot.sessionToken,
      externalUserId: "user_77",
      userHash: createHmac("sha256", secret).update("user_77").digest("hex"),
    });
    expect(merged?._id).toBe(contactId);

    const eventsOf = async (id: Id<"visitors">) =>
      (
        await t.run((ctx) =>
          ctx.db
            .query("webhookEvents")
            .withIndex("by_contact_id", (q) => q.eq("contactId", id))
            .collect()
        )
      ).length;
    // The first batch moves with the merge, the rest right after
    expect(await eventsOf(contactId)).toBe(20);
    await t.mutation(internal.webhooks.emit.reassignContactEvents, {
      fromContactId: visitorId,
      toContactId: contactId,
    });
    expect(await eventsOf(contactId)).toBe(25);
    expect(await eventsOf(visitorId)).toBe(0);
  });
});

describe("tickets", () => {
  it("follows a ticket from its creation to its resolution", async () => {
    const acme = await seedWorkspace(t);
    const next = journal(acme.workspaceId);
    const contactId = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const agent = await addMember(t, acme.workspaceId, "agent", "Grace");
    await next();

    const created = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId, subject: "Refund" },
    });
    const ticketId = created.body.id;
    const opened = await next();
    expect(types(opened)).toEqual(["ticket.created"]);
    expect(opened[0].data.object).toMatchObject({ object: "ticket", id: ticketId, subject: "Refund" });

    const path = `/v1/tickets/${ticketId}`;
    await call(t, acme.writeKey, "PATCH", path, { body: { status: "in_progress" } });
    const progressed = await next();
    expect(types(progressed)).toEqual(["ticket.status_changed"]);
    expect(progressed[0].data.previous).toEqual({ status: "submitted" });

    await call(t, acme.writeKey, "PATCH", path, { body: { assigneeId: agent.userId } });
    const assigned = await next();
    expect(types(assigned)).toEqual(["ticket.assigned"]);
    expect(assigned[0].data).toMatchObject({ previous: { assigneeId: null }, object: { assigneeId: agent.userId } });
    await call(t, acme.writeKey, "PATCH", path, { body: { assigneeId: null } });
    const unassigned = await next();
    expect(types(unassigned)).toEqual(["ticket.assigned"]);
    expect(unassigned[0].data.previous).toEqual({ assigneeId: agent.userId });

    await call(t, acme.writeKey, "POST", `${path}/comments`, { body: { body: "We are on it" } });
    await call(t, acme.writeKey, "POST", `${path}/comments`, {
      body: { body: "Check the invoice", internal: true },
    });
    const comments = await next();
    expect(types(comments)).toEqual(["ticket.commented", "ticket.commented"]);
    expect(comments[0].data.object).toMatchObject({ internal: false, body: "We are on it" });
    expect(comments[1].data.object).toMatchObject({ internal: true });
    expect(comments[1].data.ticket.id).toBe(ticketId);

    await call(t, acme.writeKey, "PATCH", path, {
      body: { status: "resolved", resolutionSummary: "Refunded" },
    });
    const resolved = await next();
    // The summary sent to the contact is part of the resolution, not a comment event
    expect(types(resolved)).toEqual(["ticket.status_changed"]);
    expect(resolved[0].data).toMatchObject({
      previous: { status: "in_progress" },
      object: { status: "resolved", resolutionSummary: "Refunded" },
    });
  });
});

describe("surveys", () => {
  it("announces a completed response only", async () => {
    const acme = await seedWorkspace(t);
    const next = journal(acme.workspaceId);
    const surveyId = await t.run(async (ctx) => {
      const now = Date.now();
      return await ctx.db.insert("surveys", {
        workspaceId: acme.workspaceId,
        name: "NPS",
        format: "small",
        status: "active",
        questions: [{ id: "q1", type: "nps", title: "How likely?", required: true }],
        createdAt: now,
        updatedAt: now,
      });
    });
    await next();

    await as(acme.admin).mutation(api.surveys.submitResponse, {
      surveyId,
      answers: [{ questionId: "q1", value: 9 }],
      isComplete: false,
    });
    expect(await next()).toEqual([]);
    await as(acme.admin).mutation(api.surveys.submitResponse, {
      surveyId,
      answers: [{ questionId: "q1", value: 10 }],
      isComplete: true,
    });
    const completed = await next();
    expect(types(completed)).toEqual(["survey.response_completed"]);
    expect(completed[0].data).toMatchObject({
      object: { object: "survey_response", status: "completed", answers: [{ questionId: "q1", value: 10 }] },
      survey: { id: surveyId, name: "NPS" },
    });
  });
});

describe("help center articles", () => {
  it("announces each language of an article as it is published, edited and removed", async () => {
    const acme = await seedWorkspace(t);
    const next = journal(acme.workspaceId);
    const created = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Reset your password", body: "Open the settings." },
    });
    const articleId = created.body.id;
    const path = `/v1/articles/${articleId}`;
    await call(t, acme.writeKey, "PATCH", path, { body: { body: "Draft edit" } });
    // A draft is not announced
    expect(await next()).toEqual([]);

    await call(t, acme.writeKey, "POST", `${path}/publish`);
    const published = await next();
    expect(types(published)).toEqual(["article.published"]);
    expect(published[0].data).toMatchObject({
      object: { object: "article", id: articleId, status: "published", body: "Draft edit" },
      language: "en",
      translation: null,
    });

    await call(t, acme.writeKey, "PUT", `${path}/translations/fr`, {
      body: { title: "Réinitialiser", body: "Ouvrez les réglages." },
    });
    expect(await next()).toEqual([]);
    await call(t, acme.writeKey, "POST", `${path}/translations/fr/publish`);
    const translated = await next();
    expect(types(translated)).toEqual(["article.published"]);
    expect(translated[0].data).toMatchObject({
      language: "fr",
      translation: { object: "article_translation", language: "fr", title: "Réinitialiser" },
    });

    await call(t, acme.writeKey, "PATCH", path, { body: { body: "Open Settings > Security." } });
    await call(t, acme.writeKey, "PUT", `${path}/translations/fr`, {
      body: { title: "Réinitialiser", body: "Ouvrez Réglages > Sécurité." },
    });
    await call(t, acme.writeKey, "PUT", `${path}/translations/fr`, {
      body: { title: "Réinitialiser", body: "Ouvrez Réglages > Sécurité." },
    });
    const edited = await next();
    expect(edited.map((e) => [e.type, e.data.language])).toEqual([
      ["article.updated", "en"],
      ["article.updated", "fr"],
    ]);

    await call(t, acme.writeKey, "POST", `${path}/unpublish`);
    const unpublished = await next();
    expect(unpublished.map((e) => [e.type, e.data.language])).toEqual([
      ["article.unpublished", "en"],
      ["article.unpublished", "fr"],
    ]);

    await call(t, acme.writeKey, "POST", `${path}/publish`);
    expect((await next()).map((e) => [e.type, e.data.language])).toEqual([
      ["article.published", "en"],
      ["article.published", "fr"],
    ]);

    await call(t, acme.writeKey, "DELETE", path);
    const deleted = await next();
    expect(deleted.map((e) => [e.type, e.data.language])).toEqual([
      ["article.unpublished", "en"],
      ["article.unpublished", "fr"],
    ]);
    expect(deleted[0].data.object).toEqual({ object: "article", id: articleId, deleted: true });
  });
});
