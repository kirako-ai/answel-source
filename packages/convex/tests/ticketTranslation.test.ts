import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockParse = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: mockParse };
  },
}));

import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { OUTGOING_TRANSLATION_TIMEOUT_MS } from "../convex/translation";

/**
 * Tickets in the visitor's language (#223): the automatic translation of conversations (#69)
 * applied to ticket comments, from a German visitor to an English team.
 */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
const savedEnv: Record<string, string | undefined> = {};

function setEnv(name: string, value: string | undefined) {
  if (!(name in savedEnv)) {
    savedEnv[name] = process.env[name];
  }
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  mockParse.mockReset();
  setEnv("STRIPE_SECRET_KEY", undefined);
  setEnv("RESEND_API_KEY", undefined);
  setEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
    delete savedEnv[name];
  }
});

const VISITOR_TEXT = "Hallo, meine Rechnung ist falsch";
const VISITOR_TEXT_EN = "Hello, my invoice is wrong";
const REPLY = "We are refunding you today.";
const REPLY_DE = "Wir erstatten Ihnen den Betrag heute.";
const SUMMARY = "Refund sent to your card.";
const SUMMARY_DE = "Erstattung auf Ihre Karte gesendet.";

const TO_GERMAN: Record<string, string> = { [REPLY]: REPLY_DE, [SUMMARY]: SUMMARY_DE };

function parsed(output: Record<string, string>) {
  return {
    stop_reason: "end_turn",
    parsed_output: output,
    usage: { input_tokens: 120, output_tokens: 30 },
  };
}

/** The model detects German and translates both ways. */
function translateLikeHaiku() {
  mockParse.mockImplementation(
    async (request: { system: string; messages: { content: string }[] }) => {
      const text = request.messages[0].content;
      if (request.system.includes("a reply a support agent wrote")) {
        return parsed({ language: "en", translation: TO_GERMAN[text] ?? text });
      }
      return text === VISITOR_TEXT
        ? parsed({ language: "de", translation: VISITOR_TEXT_EN })
        : parsed({ language: "en", translation: text });
    }
  );
}

async function seed(options: { visitorLanguage?: string; conversationLanguage?: string } = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      language: options.visitorLanguage,
      createdAt: now,
    });
    const sessionToken = "wst_ticket_translation";
    await ctx.db.insert("widgetSessions", {
      token: sessionToken,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      visitorLanguage: options.conversationLanguage,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      unreadByVisitor: 0,
      unreadByAgent: 0,
    });
    const userId = await ctx.db.insert("users", {
      email: "alice@example.com",
      name: "Alice",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { workspaceId, visitorId, sessionToken, conversationId, userId, sessionId };
  });
}

type Seed = Awaited<ReturnType<typeof seed>>;

function asMember(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

/** "Create Ticket" from the inbox, on the seeded conversation (which has no subject). */
async function convert(s: Seed) {
  return await asMember(s).mutation(api.tickets.convertFromConversation, {
    conversationId: s.conversationId,
  });
}

async function memberComments(
  s: Seed,
  ticketId: Id<"tickets">,
  content: string,
  isInternal?: boolean
) {
  return await asMember(s).mutation(api.tickets.addComment, { ticketId, content, isInternal });
}

async function visitorComments(s: Seed, ticketId: Id<"tickets">, content: string) {
  return await t.mutation(api.tickets.addComment, {
    ticketId,
    content,
    sessionToken: s.sessionToken,
  });
}

async function visitorView(s: Seed, ticketId: Id<"tickets">) {
  return await t.query(api.tickets.get, { id: ticketId, sessionToken: s.sessionToken });
}

async function teamView(s: Seed, ticketId: Id<"tickets">) {
  const result = await asMember(s).query(api.tickets.getForAdminView, { id: ticketId });
  return result.ticket!;
}

async function sentEvents(s: Seed, eventType: string) {
  return await t.run(async (ctx) =>
    (
      await ctx.db
        .query("notificationEvents")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .collect()
    ).filter((event) => event.eventType === eventType)
  );
}

/** Run what is scheduled as time passes, up to the fallback that finds nothing left to send. */
async function settle() {
  for (let step = 0; step < 5; step += 1) {
    vi.advanceTimersByTime(1_000);
    await t.finishInProgressScheduledFunctions();
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

describe("ticket subject", () => {
  it("flags the subject answel fills in, for the widget to word in the visitor's language", async () => {
    const s = await seed();

    const ticketId = await convert(s);

    const ticket = await visitorView(s, ticketId);
    expect(ticket).toMatchObject({ subject: "Ticket from conversation", defaultSubject: true });
    const [listed] = await t.query(api.tickets.listByVisitor, {
      sessionToken: s.sessionToken,
      workspaceId: s.workspaceId,
    });
    expect(listed.defaultSubject).toBe(true);
  });

  it("shows the visitor only the name of the assigned teammate, and not the conversation", async () => {
    const s = await seed();
    const ticketId = await convert(s);
    await t.run(async (ctx) => {
      await ctx.db.patch(ticketId, { assigneeId: s.userId });
    });

    const ticket = await visitorView(s, ticketId);
    expect(ticket?.assignee).toEqual({ name: "Alice" });
    expect(ticket).not.toHaveProperty("conversation");
    expect(JSON.stringify(ticket)).not.toContain("alice@example.com");
  });

  it("keeps a subject someone wrote", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(s.conversationId, { subject: "Rechnung März" });
    });

    const ticketId = await convert(s);

    const ticket = await visitorView(s, ticketId);
    expect(ticket?.subject).toBe("Rechnung März");
    expect(ticket?.defaultSubject).toBeUndefined();
  });

  it("copies conversation visitorLanguage and falls back to it for existing tickets (#386)", async () => {
    const s = await seed({ visitorLanguage: "en", conversationLanguage: "fr" });

    const ticketId = await convert(s);

    const ticket = await visitorView(s, ticketId);
    expect(ticket).toMatchObject({
      subject: "Ticket from conversation",
      defaultSubject: true,
      visitorLanguage: "fr",
    });

    // Simulate a ticket created before #386 (no visitorLanguage / defaultSubject stored)
    await t.run(async (ctx) => {
      await ctx.db.patch(ticketId, { visitorLanguage: undefined, defaultSubject: undefined });
    });

    const reloaded = await visitorView(s, ticketId);
    expect(reloaded).toMatchObject({
      defaultSubject: true,
      visitorLanguage: "fr",
    });
    const [listed] = await t.query(api.tickets.listByVisitor, {
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      workspaceId: s.workspaceId,
    });
    expect(listed).toMatchObject({
      defaultSubject: true,
      visitorLanguage: "fr",
    });
  });
});

describe("ticket comments", () => {
  it("translates a visitor comment for the team and notes the visitor's language", async () => {
    translateLikeHaiku();
    const s = await seed();
    const ticketId = await convert(s);

    const commentId = await visitorComments(s, ticketId, VISITOR_TEXT);
    await settle();

    const team = await teamView(s, ticketId);
    expect(team.comments.find((c) => c._id === commentId)).toMatchObject({
      content: VISITOR_TEXT,
      translation: { text: VISITOR_TEXT_EN, sourceLanguage: "de", targetLanguage: "en" },
    });
    expect(team.visitorLanguage).toBe("de");

    const visitorComment = (await visitorView(s, ticketId))?.comments.find(
      (c) => c._id === commentId
    );
    expect(visitorComment?.content).toBe(VISITOR_TEXT);
    expect(visitorComment).not.toHaveProperty("translation");
  });

  it("holds a team comment until it is translated, then shows and notifies only the translation", async () => {
    translateLikeHaiku();
    const s = await seed();
    const ticketId = await convert(s);
    await visitorComments(s, ticketId, VISITOR_TEXT);
    await settle();

    const replyId = await memberComments(s, ticketId, REPLY);

    // Not sent yet: hidden from the visitor, no notification
    expect((await visitorView(s, ticketId))?.comments.some((c) => c._id === replyId)).toBe(false);
    expect(await sentEvents(s, "ticket_comment")).toHaveLength(0);

    await settle();

    const visitorReply = (await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId);
    expect(visitorReply?.content).toBe(REPLY_DE);
    expect(visitorReply).not.toHaveProperty("translation");
    expect(visitorReply).not.toHaveProperty("translationStatus");
    const listedComments = await t.query(api.tickets.getComments, {
      ticketId,
      sessionToken: s.sessionToken,
    });
    expect(listedComments.find((c) => c._id === replyId)?.content).toBe(REPLY_DE);

    // The team keeps its own words and can show the version sent
    const teamReply = (await teamView(s, ticketId)).comments.find((c) => c._id === replyId);
    expect(teamReply).toMatchObject({
      content: REPLY,
      translation: { text: REPLY_DE, sourceLanguage: "en", targetLanguage: "de" },
    });
    expect(teamReply?.translationStatus).toBeUndefined();

    const [event] = await sentEvents(s, "ticket_comment");
    expect(event.bodyPreview).toBe(REPLY_DE);
  });

  it("uses the language of the conversation the ticket came from", async () => {
    translateLikeHaiku();
    const s = await seed({ conversationLanguage: "de" });
    const ticketId = await convert(s);

    const replyId = await memberComments(s, ticketId, REPLY);
    await settle();

    const visitorReply = (await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId);
    expect(visitorReply?.content).toBe(REPLY_DE);
  });

  it("sends the original when the translation fails, and flags it for the team", async () => {
    mockParse.mockRejectedValue(new Error("overloaded"));
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    const replyId = await memberComments(s, ticketId, REPLY);
    await settle();

    const visitorReply = (await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId);
    expect(visitorReply?.content).toBe(REPLY);
    const teamReply = (await teamView(s, ticketId)).comments.find((c) => c._id === replyId);
    expect(teamReply?.translationStatus).toBe("failed");
    expect(await sentEvents(s, "ticket_comment")).toHaveLength(1);
  });

  it("sends a comment as written when the visitor speaks the team language", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "en" });
    const ticketId = await convert(s);

    const replyId = await memberComments(s, ticketId, REPLY);

    const visitorReply = (await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId);
    expect(visitorReply?.content).toBe(REPLY);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("never translates internal notes nor shows them to the visitor", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    const noteId = await memberComments(s, ticketId, REPLY, true);
    await settle();

    expect((await visitorView(s, ticketId))?.comments.some((c) => c._id === noteId)).toBe(false);
    const teamNote = (await teamView(s, ticketId)).comments.find((c) => c._id === noteId);
    expect(teamNote?.translation).toBeUndefined();
    expect(teamNote?.translationStatus).toBeUndefined();
    expect(mockParse).not.toHaveBeenCalled();
  });
});

describe("ticket resolution", () => {
  it("stores the summary as a resolution comment and sends it translated", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });

    // Held until translated: neither the comment nor the summary reach the visitor yet
    const before = await visitorView(s, ticketId);
    expect(before?.comments.some((c) => c.systemEvent === "resolved")).toBe(false);
    expect(before?.resolutionSummary).toBeUndefined();
    expect(await sentEvents(s, "ticket_resolved")).toHaveLength(0);

    await settle();

    const after = await visitorView(s, ticketId);
    const resolution = after?.comments.find((c) => c.systemEvent === "resolved");
    // The widget adds "Ticket resolved:" in the visitor's language around the summary
    expect(resolution).toMatchObject({ authorType: "system", content: SUMMARY_DE });
    expect(after?.resolutionSummary).toBe(SUMMARY_DE);
    const [listed] = await t.query(api.tickets.listByVisitor, {
      sessionToken: s.sessionToken,
      workspaceId: s.workspaceId,
    });
    expect(listed.resolutionSummary).toBe(SUMMARY_DE);

    const team = await teamView(s, ticketId);
    expect(team.resolutionSummary).toBe(SUMMARY);
    expect(team.comments.find((c) => c.systemEvent === "resolved")).toMatchObject({
      content: SUMMARY,
      translation: { text: SUMMARY_DE, sourceLanguage: "en", targetLanguage: "de" },
    });

    const [event] = await sentEvents(s, "ticket_resolved");
    expect(event.bodyPreview).toBe(SUMMARY_DE);
    expect(event.title).toBe("Ticket gelöst");
    expect(event.actorType).toBe("agent");
    expect(event.actorUserId).toBe(s.userId);
  });

  it("notifies at once when nothing needs translating", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "en" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });

    const ticket = await visitorView(s, ticketId);
    expect(ticket?.comments.find((c) => c.systemEvent === "resolved")?.content).toBe(SUMMARY);
    expect(ticket?.resolutionSummary).toBe(SUMMARY);
    await settle();
    const events = await sentEvents(s, "ticket_resolved");
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe("Ticket resolved");
    expect(events[0].actorUserId).toBe(s.userId);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("words the resolution notice with the translated default title", async () => {
    const s = await seed({ visitorLanguage: "fr" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId });
    await settle();

    const [event] = await sentEvents(s, "ticket_resolved");
    expect(event.title).toBe("Ticket résolu");
    expect(event.bodyPreview).toBe("Votre ticket « Ticket issu de la conversation » a été résolu.");
    expect(event.actorType).toBe("agent");
    expect(event.actorUserId).toBe(s.userId);
  });

  it("sends the original comment once, 60 seconds after a translation that never returns", async () => {
    let release: (value: unknown) => void = () => {};
    mockParse.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);
    const replyId = await memberComments(s, ticketId, REPLY);

    await vi.advanceTimersByTimeAsync(OUTGOING_TRANSLATION_TIMEOUT_MS - 1_000);
    expect((await visitorView(s, ticketId))?.comments.some((c) => c._id === replyId)).toBe(false);
    expect(await sentEvents(s, "ticket_comment")).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1_000);
    // The notice is scheduled as the fallback sends the comment
    await vi.advanceTimersByTimeAsync(1_000);

    const visitorReply = (await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId);
    expect(visitorReply?.content).toBe(REPLY);
    const events = await sentEvents(s, "ticket_comment");
    expect(events).toHaveLength(1);
    expect(events[0].bodyPreview).toBe(REPLY);
    expect(events[0].title).toBe("Aktualisierung des Tickets");

    release(parsed({ translation: "zu spät" }));
    await t.finishInProgressScheduledFunctions();
    expect(await sentEvents(s, "ticket_comment")).toHaveLength(1);
    expect((await visitorView(s, ticketId))?.comments.find((c) => c._id === replyId)?.content).toBe(
      REPLY
    );
  });

  it("sends the original summary and a single notice when translating it fails", async () => {
    mockParse.mockRejectedValue(new Error("overloaded"));
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });
    await settle();

    const ticket = await visitorView(s, ticketId);
    expect(ticket?.comments.find((c) => c.systemEvent === "resolved")?.content).toBe(SUMMARY);
    const team = await teamView(s, ticketId);
    expect(team.comments.find((c) => c.systemEvent === "resolved")?.translationStatus).toBe(
      "failed"
    );
    const events = await sentEvents(s, "ticket_resolved");
    expect(events).toHaveLength(1);
    expect(events[0].bodyPreview).toBe(SUMMARY);
    expect(events[0].title).toBe("Ticket gelöst");
    expect(events[0].actorUserId).toBe(s.userId);
  });

  it("sends one resolution notice when the translation succeeds and the fallback then expires", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });
    await settle();

    const events = await sentEvents(s, "ticket_resolved");
    expect(events).toHaveLength(1);
    expect(events[0].bodyPreview).toBe(SUMMARY_DE);
    expect(events[0].actorType).toBe("agent");
    expect(events[0].actorUserId).toBe(s.userId);
  });

  it("does not notify a resolution that was reopened while the summary was translating", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });
    await asMember(s).mutation(api.tickets.update, { id: ticketId, status: "in_progress" });
    await settle();

    expect(await sentEvents(s, "ticket_resolved")).toHaveLength(0);
    const ticket = await visitorView(s, ticketId);
    expect(ticket?.status).toBe("in_progress");
  });

  it("returns description, translated public replies, resolution summary, and hides internal notes (#386)", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "en", conversationLanguage: "de" });
    const ticketId = await convert(s);
    await t.run(async (ctx) => {
      await ctx.db.patch(ticketId, { description: "Rechnung vom März stimmt nicht." });
    });

    const publicReplyId = await memberComments(s, ticketId, REPLY, false);
    const internalNoteId = await memberComments(s, ticketId, "Check Stripe ledger", true);
    const visitorReplyId = await visitorComments(s, ticketId, VISITOR_TEXT);
    await asMember(s).mutation(api.tickets.resolve, { id: ticketId, resolutionSummary: SUMMARY });
    await settle();

    const detail = await t.query(api.tickets.get, {
      id: ticketId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    });

    expect(detail).toMatchObject({
      defaultSubject: true,
      visitorLanguage: "de",
      status: "resolved",
      description: "Rechnung vom März stimmt nicht.",
      resolutionSummary: SUMMARY_DE,
    });
    expect(detail?.comments.map((comment) => comment._id)).toEqual(
      expect.arrayContaining([publicReplyId, visitorReplyId])
    );
    expect(detail?.comments.some((comment) => comment._id === internalNoteId)).toBe(false);
    expect(detail?.comments.find((comment) => comment._id === publicReplyId)?.content).toBe(
      REPLY_DE
    );
    expect(detail?.comments.find((comment) => comment._id === visitorReplyId)?.content).toBe(
      VISITOR_TEXT
    );
    expect(detail?.comments.find((comment) => comment.systemEvent === "resolved")?.content).toBe(
      SUMMARY_DE
    );

    const [event] = await sentEvents(s, "ticket_resolved");
    expect(event.title).toBe("Ticket gelöst");
    expect(event.bodyPreview).toBe(SUMMARY_DE);
  });

  it("prefers detected conversation language over browser language in resolution notices without summary (#386)", async () => {
    const s = await seed({ visitorLanguage: "en", conversationLanguage: "fr" });
    const ticketId = await convert(s);

    await asMember(s).mutation(api.tickets.resolve, { id: ticketId });
    await settle();

    const [event] = await sentEvents(s, "ticket_resolved");
    expect(event.title).toBe("Ticket résolu");
    expect(event.bodyPreview).toBe("Votre ticket « Ticket issu de la conversation » a été résolu.");
  });
});
