import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  addMember,
  call,
  insertContact,
  insertConversation,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
} from "./helpers/publicApi";

/** Public API (#33): conversations, messages, notes, tags, tickets. */

let t: TestConvex;
let previousStripeKey: string | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

async function messagesOf(conversationId: Id<"conversations">) {
  return await t.run((ctx) =>
    ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .collect()
  );
}

describe("conversations", () => {
  it("lists conversations with the inbox filters", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const grace = await insertContact(t, acme.workspaceId, { name: "Grace" });
    const open = await insertConversation(t, acme.workspaceId, ada);
    const closed = await insertConversation(t, acme.workspaceId, ada, { status: "closed" });
    const assigned = await insertConversation(t, acme.workspaceId, grace, {
      assignedAgentId: agent.userId,
    });
    const email = await insertConversation(t, acme.workspaceId, grace, { channel: "email" });
    const tag = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "billing" } });
    await call(t, acme.writeKey, "POST", `/v1/conversations/${closed}/tags/${tag.body.id}`);

    const ids = async (query: string) =>
      (await call(t, acme.readKey, "GET", `/v1/conversations${query}`)).body.data
        .map((conversation: { id: string }) => conversation.id)
        .sort();

    expect(await ids("")).toEqual([open, closed, assigned, email].sort());
    expect(await ids("?status=closed")).toEqual([closed]);
    expect(await ids(`?assigneeId=${agent.userId}`)).toEqual([assigned]);
    expect(await ids("?assigneeId=unassigned&status=open")).toEqual([open, email].sort());
    expect(await ids("?channel=email")).toEqual([email]);
    expect(await ids("?channel=chat")).toEqual([open, closed, assigned].sort());
    expect(await ids(`?tagId=${tag.body.id}`)).toEqual([closed]);
    expect(await ids(`?contactId=${grace}`)).toEqual([assigned, email].sort());

    const one = await call(t, acme.readKey, "GET", `/v1/conversations/${closed}`);
    expect(one.body).toMatchObject({
      object: "conversation",
      status: "closed",
      channel: "chat",
      contact: { object: "contact", id: ada, name: "Ada" },
      tags: [{ id: tag.body.id, name: "billing" }],
      ai: { state: "none", handoffReason: null },
      satisfaction: null,
    });
  });

  it("lists a member's conversations by date, whatever their status", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    // Oldest first: sorted by status, the oldest (snoozed) would come first
    const oldest = await insertConversation(t, acme.workspaceId, ada, {
      status: "snoozed",
      assignedAgentId: agent.userId,
    });
    const middle = await insertConversation(t, acme.workspaceId, ada, {
      status: "closed",
      assignedAgentId: agent.userId,
    });
    const newest = await insertConversation(t, acme.workspaceId, ada, {
      status: "open",
      assignedAgentId: agent.userId,
    });
    const list = await call(t, acme.readKey, "GET", `/v1/conversations?assigneeId=${agent.userId}`);
    expect(list.body.data.map((conversation: { id: string }) => conversation.id)).toEqual([
      newest,
      middle,
      oldest,
    ]);
  });

  it("searches conversations like the inbox", async () => {
    const acme = await seedWorkspace(t);
    // The test backend's search needs every searched field to be set
    const ada = await insertContact(t, acme.workspaceId, {
      name: "Ada Lovelace",
      email: "ada@example.test",
    });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const found = await call(t, acme.readKey, "GET", "/v1/conversations/search?q=invoice");
    expect(found.status).toBe(200);
    expect(found.body.data[0]).toMatchObject({
      object: "conversation_search_result",
      conversation: { id: conversationId },
      matchedContact: false,
      match: { snippet: expect.stringContaining("invoice") },
    });
    const byContact = await call(t, acme.readKey, "GET", "/v1/conversations/search?q=lovelace");
    expect(byContact.body.data[0]).toMatchObject({ matchedContact: true });
  });

  it("replies as the inbox does: signed, assigned, and the AI agent stops", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);

    const reply = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "We are on it." },
    });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      object: "message",
      conversationId,
      authorType: "member",
      authorId: acme.admin.userId,
      body: "We are on it.",
      channel: "chat",
      translation: null,
      translationStatus: null,
    });
    const conversation = await t.run((ctx) => ctx.db.get(conversationId));
    // An unassigned conversation goes to the member who replies first (#180)
    expect(conversation?.assignedAgentId).toBe(acme.admin.userId);
    expect(conversation?.unreadByVisitor).toBe(1);

    // A reply signed by another member
    const signed = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Bob here.", authorId: agent.userId },
    });
    expect(signed.body.authorId).toBe(agent.userId);

    // The built-in AI agent no longer answers once a member replied (aiAgentActions)
    const access = await t
      .withIdentity({ subject: `${acme.admin.userId}|${acme.admin.sessionId}` })
      .query(internal.aiAgent.authorizeConversationAccess, { conversationId });
    expect(access.hasHumanAgentResponse).toBe(true);

    const listed = await call(t, acme.readKey, "GET", `/v1/conversations/${conversationId}/messages`);
    expect(listed.body.data.map((message: { body: string }) => message.body)).toEqual([
      "Bob here.",
      "We are on it.",
      "Hello, my invoice is wrong",
    ]);
    expect(listed.body.data[2]).toMatchObject({ authorType: "contact", authorId: ada });

    const empty = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "   " },
    });
    expect(empty.status).toBe(400);
  });

  it("starts a chat conversation with a contact", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const started = await call(t, acme.writeKey, "POST", "/v1/conversations", {
      body: { contactId: ada, body: "Your import is done.", subject: "Import" },
    });
    expect(started.status).toBe(201);
    expect(started.body).toMatchObject({
      object: "conversation",
      status: "open",
      channel: "chat",
      subject: "Import",
      contact: { id: ada },
      assigneeId: acme.admin.userId,
    });
    const messages = await messagesOf(started.body.id);
    expect(messages.map((message) => [message.senderType, message.content])).toEqual([
      ["agent", "Your import is done."],
    ]);
    const unknownContact = await call(t, acme.writeKey, "POST", "/v1/conversations", {
      body: { contactId: "nobody", body: "Hello" },
    });
    expect(unknownContact.status).toBe(404);
    expect(unknownContact.body.error.param).toBe("contactId");
  });

  it("changes the status and the assignee with the inbox rules", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const viewer = await addMember(t, acme.workspaceId, "viewer");
    const ada = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, ada);

    const closed = await call(t, acme.writeKey, "PATCH", `/v1/conversations/${conversationId}`, {
      body: { status: "closed", assigneeId: agent.userId },
    });
    expect(closed.body).toMatchObject({ status: "closed", assigneeId: agent.userId });
    expect(closed.body.resolvedAt).toEqual(expect.any(String));

    const toViewer = await call(t, acme.writeKey, "PATCH", `/v1/conversations/${conversationId}`, {
      body: { assigneeId: viewer.userId },
    });
    expect(toViewer.status).toBe(422);
    expect(toViewer.body.error.code).toBe("assignee_cannot_reply");

    const unassigned = await call(t, acme.writeKey, "PATCH", `/v1/conversations/${conversationId}`, {
      body: { assigneeId: null, status: "open" },
    });
    expect(unassigned.body).toMatchObject({ status: "open", assigneeId: null, resolvedAt: null });
  });

  it("adds and lists internal notes", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const note = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/notes`, {
      body: { body: "Refund approved by finance." },
    });
    expect(note.status).toBe(201);
    expect(note.body).toMatchObject({
      object: "note",
      authorId: acme.admin.userId,
      body: "Refund approved by finance.",
      mentionedMemberIds: [],
    });
    const notes = await call(t, acme.readKey, "GET", `/v1/conversations/${conversationId}/notes`);
    expect(notes.body.data).toHaveLength(1);
    // A note never reaches the contact
    expect((await messagesOf(conversationId)).length).toBe(1);
  });

  it("tags and untags a conversation", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId);
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const tag = await call(t, acme.writeKey, "POST", "/v1/tags", { body: { name: "vip" } });
    const path = `/v1/conversations/${conversationId}/tags/${tag.body.id}`;
    expect((await call(t, acme.writeKey, "POST", path)).body.tags).toEqual([
      { id: tag.body.id, name: "vip" },
    ]);
    // Tagging twice changes nothing
    expect((await call(t, acme.writeKey, "POST", path)).body.tags).toHaveLength(1);
    expect((await call(t, acme.writeKey, "DELETE", path)).body.tags).toEqual([]);
  });
});

describe("tickets", () => {
  it("creates tickets for a contact or from a conversation", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    const conversationId = await insertConversation(t, acme.workspaceId, ada);
    const form = await t.run((ctx) =>
      ctx.db.insert("ticketForms", {
        workspaceId: acme.workspaceId,
        name: "Bug report",
        fields: [{ id: "browser", type: "text", label: "Browser", required: true }],
        isDefault: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    );

    const forContact = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: {
        contactId: ada,
        subject: "Export fails",
        description: "CSV export times out",
        priority: "high",
        formId: form,
        formData: { browser: "Firefox" },
      },
    });
    expect(forContact.status).toBe(201);
    expect(forContact.body).toMatchObject({
      object: "ticket",
      subject: "Export fails",
      description: "CSV export times out",
      status: "submitted",
      priority: "high",
      contact: { id: ada },
      formId: form,
      formData: { browser: "Firefox" },
      conversationId: null,
    });

    const fromConversation = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { conversationId, subject: "Wrong invoice" },
    });
    expect(fromConversation.body).toMatchObject({ conversationId, contact: { id: ada } });
    const again = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { conversationId },
    });
    expect(again.status).toBe(409);

    const neither = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { subject: "Nobody" },
    });
    expect(neither.status).toBe(400);

    const forms = await call(t, acme.readKey, "GET", "/v1/ticket-forms");
    expect(forms.body.data[0]).toMatchObject({
      object: "ticket_form",
      name: "Bug report",
      fields: [{ id: "browser", label: "Browser", required: true, placeholder: null }],
    });
  });

  it("refuses form answers whose field id Convex cannot store, with a 400", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId, { name: "Ada" });
    for (const key of ["$browser", "_browser", "navigateur \u00e9"]) {
      const response = await call(t, acme.writeKey, "POST", "/v1/tickets", {
        body: { contactId: ada, subject: "Export fails", formData: { [key]: "Firefox" } },
      });
      expect(response.status, key).toBe(400);
      expect(response.body.error.code, key).toBe("invalid_parameter");
    }
    const valid = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId: ada, subject: "Export fails", formData: { browser: "Firefox" } },
    });
    expect(valid.status).toBe(201);
  });

  it("lists, updates and resolves tickets", async () => {
    const acme = await seedWorkspace(t);
    const agent = await addMember(t, acme.workspaceId, "agent", "Bob");
    const ada = await insertContact(t, acme.workspaceId);
    const first = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId: ada, subject: "First", priority: "urgent" },
    });
    await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId: ada, subject: "Second" },
    });

    const urgent = await call(t, acme.readKey, "GET", "/v1/tickets?priority=urgent");
    expect(urgent.body.data.map((ticket: { subject: string }) => ticket.subject)).toEqual(["First"]);

    const updated = await call(t, acme.writeKey, "PATCH", `/v1/tickets/${first.body.id}`, {
      body: { status: "in_progress", assigneeId: agent.userId, subject: "First, renamed" },
    });
    expect(updated.body).toMatchObject({
      status: "in_progress",
      assigneeId: agent.userId,
      subject: "First, renamed",
    });
    const mine = await call(t, acme.readKey, "GET", `/v1/tickets?assigneeId=${agent.userId}`);
    expect(mine.body.data).toHaveLength(1);

    const resolved = await call(t, acme.writeKey, "PATCH", `/v1/tickets/${first.body.id}`, {
      body: { status: "resolved", resolutionSummary: "Fixed in 2.3." },
    });
    expect(resolved.body).toMatchObject({ status: "resolved", resolutionSummary: "Fixed in 2.3." });
    expect(resolved.body.resolvedAt).toEqual(expect.any(String));
    const comments = await call(t, acme.readKey, "GET", `/v1/tickets/${first.body.id}/comments`);
    expect(comments.body.data[0]).toMatchObject({
      authorType: "system",
      body: "Fixed in 2.3.",
      internal: false,
    });

    const summaryAlone = await call(t, acme.writeKey, "PATCH", `/v1/tickets/${first.body.id}`, {
      body: { resolutionSummary: "x" },
    });
    expect(summaryAlone.status).toBe(400);
  });

  it("comments on a ticket, publicly or internally", async () => {
    const acme = await seedWorkspace(t);
    const ada = await insertContact(t, acme.workspaceId);
    const ticket = await call(t, acme.writeKey, "POST", "/v1/tickets", {
      body: { contactId: ada, subject: "Help" },
    });
    const path = `/v1/tickets/${ticket.body.id}/comments`;
    const reply = await call(t, acme.writeKey, "POST", path, { body: { body: "Looking into it." } });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      object: "ticket_comment",
      authorType: "member",
      authorId: acme.admin.userId,
      internal: false,
    });
    const note = await call(t, acme.writeKey, "POST", path, {
      body: { body: "Probably the cache.", internal: true },
    });
    expect(note.body.internal).toBe(true);
    const listed = await call(t, acme.readKey, "GET", path);
    expect(listed.body.data.map((comment: { body: string }) => comment.body)).toEqual([
      "Probably the cache.",
      "Looking into it.",
    ]);
  });
});
