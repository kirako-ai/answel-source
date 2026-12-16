import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockParse = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: mockParse };
  },
}));

import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Automatic translation of conversations (#69), from a German visitor to an English team. */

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

function parsed(output: Record<string, string>) {
  return {
    stop_reason: "end_turn",
    parsed_output: output,
    usage: { input_tokens: 120, output_tokens: 30 },
  };
}

/** The model detects German and translates both ways. */
function translateLikeHaiku() {
  mockParse.mockImplementation(async (request: { system: string; messages: { content: string }[] }) => {
    const text = request.messages[0].content;
    if (request.system.includes("a reply a support agent wrote")) {
      return parsed({ language: "en", translation: text === REPLY ? REPLY_DE : text });
    }
    return text === VISITOR_TEXT
      ? parsed({ language: "de", translation: VISITOR_TEXT_EN })
      : parsed({ language: "en", translation: text });
  });
}

async function seed(options: { visitorLanguage?: string } = {}) {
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
    const sessionToken = "wst_translation";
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

async function visitorSends(s: Seed, content: string) {
  return await t.mutation(api.messages.send, {
    conversationId: s.conversationId,
    senderId: s.visitorId,
    senderType: "visitor",
    content,
    sessionToken: s.sessionToken,
  });
}

async function memberReplies(s: Seed, content: string) {
  return await asMember(s).mutation(api.messages.send, {
    conversationId: s.conversationId,
    senderId: s.userId,
    senderType: "agent",
    content,
  });
}

async function visitorView(s: Seed) {
  return await t.query(api.messages.list, {
    conversationId: s.conversationId,
    sessionToken: s.sessionToken,
  });
}

async function teamView(s: Seed) {
  return await asMember(s).query(api.messages.list, { conversationId: s.conversationId });
}

/**
 * Run what is scheduled as time passes: the translation within the first seconds, the e-mails
 * after their debounce, and last the fallback that finds nothing left to send.
 */
async function settle() {
  for (let step = 0; step < 5; step += 1) {
    vi.advanceTimersByTime(1_000);
    await t.finishInProgressScheduledFunctions();
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function readConversation(s: Seed) {
  return await t.run(async (ctx) => await ctx.db.get(s.conversationId));
}

async function readUsage(s: Seed) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("aiUsagePeriods")
      .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", s.workspaceId))
      .first()
  );
}

describe("automatic translation", () => {
  it("translates a visitor message for the team and notes the visitor's language", async () => {
    translateLikeHaiku();
    const s = await seed();

    const messageId = await visitorSends(s, VISITOR_TEXT);
    await settle();

    const team = await teamView(s);
    expect(team.find((m) => m._id === messageId)).toMatchObject({
      content: VISITOR_TEXT,
      translation: { text: VISITOR_TEXT_EN, sourceLanguage: "de", targetLanguage: "en" },
    });
    expect((await readConversation(s))?.visitorLanguage).toBe("de");

    // The visitor keeps reading their own words, without translation details
    const visitor = await visitorView(s);
    expect(visitor.find((m) => m._id === messageId)).toEqual(
      expect.not.objectContaining({ translation: expect.anything() })
    );
    expect(visitor.find((m) => m._id === messageId)?.content).toBe(VISITOR_TEXT);

    // Counted apart from AI replies, outside the quota
    expect(await readUsage(s)).toMatchObject({
      responses: 0,
      translations: 1,
      translationInputTokens: 120,
      translationOutputTokens: 30,
    });
  });

  it("holds a team reply until it is translated, then sends only the translation", async () => {
    translateLikeHaiku();
    const s = await seed();
    await visitorSends(s, VISITOR_TEXT);
    await settle();

    const replyId = await memberReplies(s, REPLY);

    // Not sent yet: the visitor neither sees it nor gets it as unread
    expect((await visitorView(s)).some((m) => m._id === replyId)).toBe(false);
    const list = await t.query(api.conversations.listByVisitor, {
      sessionToken: s.sessionToken,
      workspaceId: s.workspaceId,
    });
    expect(list[0].lastMessage?.content).toBe(VISITOR_TEXT);
    expect((await readConversation(s))?.unreadByVisitor).toBe(0);

    await settle();

    const visitorReply = (await visitorView(s)).find((m) => m._id === replyId);
    expect(visitorReply?.content).toBe(REPLY_DE);
    expect(visitorReply).not.toHaveProperty("translation");
    expect(visitorReply).not.toHaveProperty("translationStatus");
    expect((await readConversation(s))?.unreadByVisitor).toBe(1);

    // The team keeps its own words and can show the version sent
    const teamReply = (await teamView(s)).find((m) => m._id === replyId);
    expect(teamReply).toMatchObject({
      content: REPLY,
      translation: { text: REPLY_DE, sourceLanguage: "en", targetLanguage: "de" },
    });
    expect(teamReply?.translationStatus).toBeUndefined();
    expect((await readUsage(s))?.translations).toBe(2);
  });

  it("sends the original when the translation fails, and flags it for the team", async () => {
    mockParse.mockRejectedValue(new Error("overloaded"));
    const s = await seed({ visitorLanguage: "de" });

    const replyId = await memberReplies(s, REPLY);
    await settle();

    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(REPLY);
    expect((await teamView(s)).find((m) => m._id === replyId)?.translationStatus).toBe("failed");
    expect((await readConversation(s))?.unreadByVisitor).toBe(1);
  });

  it("uses the widget language before the visitor has written", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });

    const replyId = await memberReplies(s, REPLY);
    await settle();

    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(REPLY_DE);
  });

  it("sends a reply as written when the visitor speaks the team language", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "en" });

    const replyId = await memberReplies(s, REPLY);

    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(REPLY);
    expect((await readConversation(s))?.unreadByVisitor).toBe(1);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("translates into the team language chosen in the settings", async () => {
    mockParse.mockResolvedValue(parsed({ language: "de", translation: "Bonjour, ma facture est fausse" }));
    const s = await seed();
    await asMember(s).mutation(api.aiAgent.updateSettings, {
      workspaceId: s.workspaceId,
      teamLanguage: "fr",
    });

    const messageId = await visitorSends(s, VISITOR_TEXT);
    await settle();

    expect((await teamView(s)).find((m) => m._id === messageId)?.translation).toEqual({
      text: "Bonjour, ma facture est fausse",
      sourceLanguage: "de",
      targetLanguage: "fr",
    });
    expect(mockParse.mock.calls[0][0].system).toContain("into French");
    expect(mockParse.mock.calls[0][0].output_config).toMatchObject({ effort: "low" });
  });

  it("refuses a team language the widget does not speak", async () => {
    const s = await seed();
    await expect(
      asMember(s).mutation(api.aiAgent.updateSettings, {
        workspaceId: s.workspaceId,
        teamLanguage: "it",
      })
    ).rejects.toThrow();
  });

  it("translates nothing when switched off", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    await asMember(s).mutation(api.aiAgent.updateSettings, {
      workspaceId: s.workspaceId,
      translationEnabled: false,
    });

    const messageId = await visitorSends(s, VISITOR_TEXT);
    const replyId = await memberReplies(s, REPLY);
    await settle();

    const team = await teamView(s);
    expect(team.find((m) => m._id === messageId)?.translation).toBeUndefined();
    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(REPLY);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("translates nothing in a read-only workspace", async () => {
    translateLikeHaiku();
    setEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    const s = await seed({ visitorLanguage: "de" });
    await t.run(async (ctx) => {
      const subscription = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .first();
      await ctx.db.patch(subscription!._id, { status: "canceled" });
    });

    await visitorSends(s, VISITOR_TEXT).catch(() => undefined);
    await settle();

    expect(mockParse).not.toHaveBeenCalled();
  });

  it("does not hold replies on a deployment without a model key", async () => {
    setEnv("ANTHROPIC_API_KEY", undefined);
    const s = await seed({ visitorLanguage: "de" });

    const replyId = await memberReplies(s, REPLY);

    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(REPLY);
  });

  it("does not label a reply already in the visitor's language as English", async () => {
    const frenchReply = "Bonjour, nous traitons votre demande.";
    mockParse.mockResolvedValue(parsed({ language: "fr", translation: frenchReply }));
    const s = await seed({ visitorLanguage: "fr" });

    const replyId = await memberReplies(s, frenchReply);
    await settle();

    const teamReply = (await teamView(s)).find((m) => m._id === replyId);
    expect(teamReply?.content).toBe(frenchReply);
    expect(teamReply?.translation).toBeUndefined();
    expect(teamReply?.translationStatus).toBeUndefined();

    const visitorReply = (await visitorView(s)).find((m) => m._id === replyId);
    expect(visitorReply?.content).toBe(frenchReply);
    expect((await readConversation(s))?.unreadByVisitor).toBe(1);
  });

  it("records the detected source language when an agent replies in a third language", async () => {
    const spanishReply = "Hola, revisamos tu factura hoy.";
    const frenchTranslation = "Bonjour, nous vérifions votre facture aujourd'hui.";
    mockParse.mockResolvedValue(parsed({ language: "es", translation: frenchTranslation }));
    const s = await seed({ visitorLanguage: "fr" });

    const replyId = await memberReplies(s, spanishReply);
    await settle();

    const teamReply = (await teamView(s)).find((m) => m._id === replyId);
    expect(teamReply).toMatchObject({
      content: spanishReply,
      translation: { text: frenchTranslation, sourceLanguage: "es", targetLanguage: "fr" },
    });
    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe(frenchTranslation);
  });

  it("skips storing a translation when the reply needs no change", async () => {
    mockParse.mockResolvedValue(parsed({ language: "und", translation: "#1234" }));
    const s = await seed({ visitorLanguage: "fr" });

    const replyId = await memberReplies(s, "#1234");
    await settle();

    const teamReply = (await teamView(s)).find((m) => m._id === replyId);
    expect(teamReply?.translation).toBeUndefined();
    expect(teamReply?.translationStatus).toBeUndefined();
    expect((await visitorView(s)).find((m) => m._id === replyId)?.content).toBe("#1234");
  });
});

describe("visitor e-mails", () => {
  it("send the translated reply, never the team's original", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "de" });
    await t.run(async (ctx) => {
      await ctx.db.patch(s.visitorId, { email: "visitor@example.com" });
    });
    const sent: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      sent.push(String(JSON.parse(String(init?.body)).html ?? ""));
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });
    setEnv("RESEND_API_KEY", "re_dummy");

    await memberReplies(s, REPLY);
    await settle();

    const visitorEmail = sent.find((html) => html.includes("in your conversation with"));
    expect(visitorEmail).toContain(REPLY_DE);
    expect(visitorEmail).not.toContain(REPLY);
  });
});

describe("language codes from the model", () => {
  it("keep the base language and drop unknown ones", async () => {
    const { normalizeLanguageCode, resolveReplyTargetLanguage } = await import(
      "../convex/lib/messageTranslation"
    );
    expect(normalizeLanguageCode("de-DE")).toBe("de");
    expect(normalizeLanguageCode(" PT_br ")).toBe("pt");
    expect(normalizeLanguageCode("und")).toBeNull();
    expect(normalizeLanguageCode("German")).toBeNull();
    expect(resolveReplyTargetLanguage({ conversationLanguage: "und", visitorLanguage: "es", teamLanguage: "en" })).toBe("es");
    expect(resolveReplyTargetLanguage({ conversationLanguage: "fr", teamLanguage: "fr" })).toBeNull();
  });
});
