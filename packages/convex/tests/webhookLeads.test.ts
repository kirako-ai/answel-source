import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { ATTEMPT_LEASE_MS, MAX_EVENT_DATA_BYTES } from "../convex/webhooks/catalog";
import { LEAD_MESSAGE_SENDER_ID } from "../convex/visitorAgent";
import {
  insertContact,
  insertConversation,
  makeReadOnly,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
  type Workspace,
} from "./helpers/publicApi";

/**
 * `lead.captured` and `lead.booking_clicked` (#254): the prospect and the transcript of their
 * conversation go to the customer's CRM, signed and delivered like the other webhooks.
 */

let t: TestConvex;
let previousStripeKey: string | undefined;
let previousAnthropicKey: string | undefined;

const RECEIVER = "https://crm.example.com/answel";
const SESSION_TOKEN = "wst_lead_webhook";

type FetchCall = { url: string; init: RequestInit };
let fetchCalls: FetchCall[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(Date.parse("2026-12-13T10:00:00Z"));
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  previousAnthropicKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  fetchCalls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      fetchCalls.push({ url, init: init ?? {} });
      return new Response("ok", { status: 200 });
    })
  );
  t = newTestConvex();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  if (previousStripeKey !== undefined) process.env.STRIPE_SECRET_KEY = previousStripeKey;
  if (previousAnthropicKey !== undefined) process.env.ANTHROPIC_API_KEY = previousAnthropicKey;
  else delete process.env.ANTHROPIC_API_KEY;
});

type Setup = {
  acme: Workspace;
  visitorId: Id<"visitors">;
  conversationId: Id<"conversations">;
  secret: string;
};

/** A workspace with the visitor agent on, a prospect in a conversation, and an endpoint. */
async function setup(events = ["lead.captured", "lead.booking_clicked"]): Promise<Setup> {
  const acme = await seedWorkspace(t);
  const visitorId = await insertContact(t, acme.workspaceId);
  const conversationId = await insertConversation(t, acme.workspaceId, visitorId);
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("widgetSessions", {
      token: SESSION_TOKEN,
      visitorId,
      workspaceId: acme.workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });
    await ctx.db.insert("visitorAgentSettings", {
      workspaceId: acme.workspaceId,
      enabled: true,
      quickActions: [],
      leadCaptureEnabled: true,
      bookingUrl: "https://cal.com/acme/demo",
      createdAt: now,
      updatedAt: now,
    });
  });
  const created = await t
    .withIdentity({ subject: `${acme.admin.userId}|${acme.admin.sessionId}` })
    .action(api.webhooks.endpoints.create, {
      workspaceId: acme.workspaceId,
      url: RECEIVER,
      events,
    });
  return { acme, visitorId, conversationId, secret: created.secret };
}

async function addMessage(
  s: Setup,
  senderType: "visitor" | "agent" | "bot",
  content: string,
  extra: { senderId?: string; translationStatus?: "pending" | "failed" } = {}
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("messages", {
      conversationId: s.conversationId,
      workspaceId: s.acme.workspaceId,
      senderId: extra.senderId ?? (senderType === "visitor" ? s.visitorId : "agent"),
      senderType,
      content,
      ...(extra.translationStatus ? { translationStatus: extra.translationStatus } : {}),
      createdAt: Date.now(),
    });
  });
  // Messages keep their order
  vi.setSystemTime(Date.now() + 10);
}

function submit(s: Setup, fields: { email?: string; name?: string; need?: string } = {}) {
  return t.mutation(api.visitorAgent.submitLead, {
    conversationId: s.conversationId,
    visitorId: s.visitorId,
    sessionToken: SESSION_TOKEN,
    email: fields.email ?? "jane@example.com",
    name: "name" in fields ? fields.name : "Jane",
    need: fields.need ?? "A CRM for my 3 bakeries",
  });
}

function clickBooking(s: Setup) {
  return t.mutation(api.visitorAgent.recordBookingClick, {
    conversationId: s.conversationId,
    visitorId: s.visitorId,
    sessionToken: SESSION_TOKEN,
  });
}

async function eventsOf(s: Setup, type: string) {
  const events = await t.run((ctx) =>
    ctx.db
      .query("webhookEvents")
      .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", s.acme.workspaceId))
      .collect()
  );
  return events
    .filter((event) => event.type === type)
    .map((event) => ({ id: event._id, raw: event.data, data: JSON.parse(event.data) }));
}

async function deliveriesOf(eventId: Id<"webhookEvents">) {
  return await t.run((ctx) =>
    ctx.db
      .query("webhookDeliveries")
      .withIndex("by_event_id", (q) => q.eq("eventId", eventId))
      .collect()
  );
}

/** Starts the attempt of a pending delivery as the dispatcher does, and runs it. */
async function attempt(deliveryId: Id<"webhookDeliveries">) {
  const startedAt = Date.now();
  await t.run(async (ctx) => {
    await ctx.db.patch(deliveryId, {
      attemptStartedAt: startedAt,
      nextAttemptAt: startedAt + ATTEMPT_LEASE_MS,
    });
  });
  await t.action(internal.webhooks.delivery.attempt, { deliveryId, startedAt });
  return (await t.run((ctx) => ctx.db.get(deliveryId)))!;
}

const utf8 = (value: string) => new TextEncoder().encode(value).length;

describe("lead.captured", () => {
  it("is delivered once, signed, with the prospect and the public transcript", async () => {
    const s = await setup();
    await addMessage(s, "bot", "Hi! Ask me anything.", { senderId: "ai-agent" });
    await addMessage(s, "visitor", "I run 3 bakeries, do you integrate with my till?");
    await addMessage(s, "agent", "Yes, through the API.");
    // Never in the transcript: a reply still waiting for its translation and an internal note
    await addMessage(s, "agent", "Held reply, not sent yet", { translationStatus: "pending" });
    await t.run(async (ctx) => {
      await ctx.db.insert("conversationNotes", {
        workspaceId: s.acme.workspaceId,
        conversationId: s.conversationId,
        authorId: s.acme.admin.userId,
        content: "INTERNAL: she is a competitor, do not quote below 50",
        createdAt: Date.now(),
      });
    });

    const leadId = await submit(s);
    // Sent again right away (double click): nothing more
    await submit(s);

    const events = await eventsOf(s, "lead.captured");
    expect(events).toHaveLength(1);
    const [{ id: eventId, raw, data }] = events;
    expect(data.object).toMatchObject({
      object: "lead",
      id: leadId,
      contactId: s.visitorId,
      conversationId: s.conversationId,
      email: "jane@example.com",
      name: "Jane",
      need: "A CRM for my 3 bakeries",
      bookingClickedAt: null,
    });
    expect(data.contact).toMatchObject({
      object: "contact",
      id: s.visitorId,
      email: "jane@example.com",
    });
    expect(data.conversation).toMatchObject({ object: "conversation", id: s.conversationId });
    expect(data.transcript.truncated).toBe(false);
    expect(
      data.transcript.messages.map((m: { authorType: string; body: string }) => [
        m.authorType,
        m.body,
      ])
    ).toEqual([
      ["contact", "Hello, my invoice is wrong"],
      ["bot", "Hi! Ask me anything."],
      ["contact", "I run 3 bakeries, do you integrate with my till?"],
      ["member", "Yes, through the API."],
    ]);
    expect(raw).not.toContain("INTERNAL");
    expect(raw).not.toContain("Held reply");
    expect(raw).not.toContain("Contact details left with the visitor agent");
    expect(
      (
        await t.run((ctx) =>
          ctx.db
            .query("messages")
            .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
            .collect()
        )
      ).some((message) => message.senderId === LEAD_MESSAGE_SENDER_ID)
    ).toBe(true);

    // Delivered like the other webhooks: Standard Webhooks headers and HMAC of the body
    const deliveries = await deliveriesOf(eventId);
    expect(deliveries).toHaveLength(1);
    const delivery = await attempt(deliveries[0]._id);
    expect(delivery.status).toBe("succeeded");
    expect(fetchCalls).toHaveLength(1);
    const headers = fetchCalls[0].init.headers as Record<string, string>;
    const body = fetchCalls[0].init.body as string;
    expect(headers["webhook-id"]).toBe(eventId);
    const expected = createHmac("sha256", Buffer.from(s.secret.slice("whsec_".length), "base64"))
      .update(`${eventId}.${headers["webhook-timestamp"]}.${body}`)
      .digest("base64");
    expect(headers["webhook-signature"]).toBe(`v1,${expected}`);
    expect(JSON.parse(body)).toMatchObject({ type: "lead.captured", id: eventId, data });
  });

  it("keeps the most recent messages whole and says it when it leaves older ones out", async () => {
    const s = await setup();
    // About 200 KB of conversation: far over the 64 KB of an event
    for (let index = 0; index < 120; index += 1) {
      await addMessage(
        s,
        index % 2 === 0 ? "visitor" : "agent",
        `#${index} ${"x".repeat(1500)}`
      );
    }
    await submit(s);

    const [event] = await eventsOf(s, "lead.captured");
    expect(utf8(event.raw)).toBeLessThanOrEqual(MAX_EVENT_DATA_BYTES);
    // The prospect arrives in full: the event is not reduced to ids
    expect(event.data.truncated).toBeUndefined();
    expect(event.data.object).toMatchObject({ object: "lead", email: "jane@example.com" });
    const { messages, truncated } = event.data.transcript;
    expect(truncated).toBe(true);
    expect(messages.length).toBeGreaterThan(10);
    expect(messages.length).toBeLessThan(60);
    const numbers = messages.map((m: { body: string }) => Number(m.body.match(/^#(\d+) /)![1]));
    // The latest message is there and the messages are consecutive, oldest first
    expect(numbers.at(-1)).toBe(119);
    expect(numbers).toEqual(numbers.map((_, index) => numbers[0] + index));
    for (const message of messages) {
      expect(message.body.endsWith("x".repeat(1500))).toBe(true);
    }
  });

  it("reads at most the last 200 messages and flags the rest as left out", async () => {
    const s = await setup();
    for (let index = 0; index < 210; index += 1) {
      await addMessage(s, "visitor", `m${index}`);
    }
    await submit(s);
    const [event] = await eventsOf(s, "lead.captured");
    expect(event.data.transcript.truncated).toBe(true);
    expect(event.data.transcript.messages.at(-1).body).toBe("m209");
    expect(event.data.transcript.messages.length).toBeLessThanOrEqual(200);
  });

  it("is sent again, with the same lead id, when a later submission changes something", async () => {
    const s = await setup();
    const first = await submit(s);
    // Sent again with the same values after the delay: no new event
    vi.setSystemTime(Date.now() + 60_000);
    await submit(s);
    expect(await eventsOf(s, "lead.captured")).toHaveLength(1);

    vi.setSystemTime(Date.now() + 60_000);
    const second = await submit(s, { need: "Actually, a CRM for 5 bakeries" });
    expect(second).toBe(first);
    const events = await eventsOf(s, "lead.captured");
    expect(events).toHaveLength(2);
    expect(events[1].data.object).toMatchObject({
      id: first,
      need: "Actually, a CRM for 5 bakeries",
    });
  });

  it("is recorded but never delivered while the workspace is read-only", async () => {
    const s = await setup();
    const restore = await makeReadOnly(t, s.acme.workspaceId);
    try {
      await submit(s);
      const events = await eventsOf(s, "lead.captured");
      expect(events).toHaveLength(1);
      expect(await deliveriesOf(events[0].id)).toHaveLength(0);
      expect(fetchCalls).toHaveLength(0);
    } finally {
      restore();
    }
  });

  it("goes only to the endpoints subscribed to it", async () => {
    const s = await setup(["conversation.created"]);
    await submit(s);
    const [event] = await eventsOf(s, "lead.captured");
    expect(await deliveriesOf(event.id)).toHaveLength(0);
  });
});

describe("lead.booking_clicked", () => {
  it("is sent once, at the first click on the booking link of a captured prospect", async () => {
    const s = await setup();
    await submit(s);
    await clickBooking(s);
    await clickBooking(s);

    const events = await eventsOf(s, "lead.booking_clicked");
    expect(events).toHaveLength(1);
    expect(events[0].data.object).toMatchObject({
      object: "lead",
      email: "jane@example.com",
      bookingClickedAt: new Date().toISOString(),
    });
    expect(events[0].data.contact).toMatchObject({ id: s.visitorId });
    expect(events[0].data.conversation).toMatchObject({ id: s.conversationId });
    // The transcript went with lead.captured: not repeated
    expect(events[0].data.transcript).toBeUndefined();
    expect(await deliveriesOf(events[0].id)).toHaveLength(1);
  });

  it("is not sent for a click before the prospect left their details", async () => {
    const s = await setup();
    await clickBooking(s);
    expect(await eventsOf(s, "lead.booking_clicked")).toHaveLength(0);
  });
});
