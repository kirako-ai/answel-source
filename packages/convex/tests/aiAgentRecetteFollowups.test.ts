import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockParse = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: mockParse };
  },
}));

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { DEFAULT_HANDOFF_MESSAGE } from "@answel/types";

/**
 * Follow-ups of the AI agent acceptance test (#303, #304, #305): the handoff message in the
 * visitor's language, no rating on it, the AI's answers read by the team in its language, and
 * the AI response time of the comparison report.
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

function parsed(output: Record<string, string>) {
  return {
    stop_reason: "end_turn",
    parsed_output: output,
    usage: { input_tokens: 80, output_tokens: 20 },
  };
}

const CUSTOM_HANDOFF = "A teammate will take over in a few minutes.";
const CUSTOM_HANDOFF_FR = "Une personne de l'équipe prend le relais dans quelques minutes.";
const AI_ANSWER_FR = "Le suivi se trouve dans Compte > Commandes.";
const AI_ANSWER_EN = "Tracking is in Account > Orders.";

/** The model translates the handoff message into French and the AI answer into English. */
function translateLikeHaiku() {
  mockParse.mockImplementation(
    async (request: { system: string; messages: { content: string }[] }) => {
      const text = request.messages[0].content;
      if (request.system.includes("a reply a support agent wrote")) {
        return parsed({
          language: "en",
          translation: text === CUSTOM_HANDOFF ? CUSTOM_HANDOFF_FR : text,
        });
      }
      return text === AI_ANSWER_FR
        ? parsed({ language: "fr", translation: AI_ANSWER_EN })
        : parsed({ language: "en", translation: text });
    }
  );
}

async function seed(
  options: {
    visitorLanguage?: string;
    handoffMessage?: string;
    translationEnabled?: boolean;
  } = {}
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    await ctx.db.insert("aiAgentSettings", {
      workspaceId,
      enabled: true,
      knowledgeSources: ["articles"],
      confidenceThreshold: 0.6,
      handoffMessage: options.handoffMessage,
      model: "anthropic/claude-haiku-5-5",
      translationEnabled: options.translationEnabled,
      teamLanguage: "en",
      createdAt: now,
      updatedAt: now,
    });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      language: options.visitorLanguage,
      createdAt: now,
    });
    const sessionToken = "wst_followups";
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

async function visitorHandsOff(s: Seed) {
  return await t.mutation(api.aiAgent.handoffToHuman, {
    conversationId: s.conversationId,
    visitorId: s.visitorId,
    sessionToken: s.sessionToken,
    reason: "Visitor clicked Talk to human button",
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

async function settle() {
  for (let step = 0; step < 5; step += 1) {
    vi.advanceTimersByTime(1_000);
    await t.finishInProgressScheduledFunctions();
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

describe("handoff message in the visitor's language (#303)", () => {
  it.each([
    ["fr", DEFAULT_HANDOFF_MESSAGE.fr],
    ["de-DE", DEFAULT_HANDOFF_MESSAGE.de],
    ["es", DEFAULT_HANDOFF_MESSAGE.es],
    ["en", DEFAULT_HANDOFF_MESSAGE.en],
    ["pt", DEFAULT_HANDOFF_MESSAGE.en],
    [undefined, DEFAULT_HANDOFF_MESSAGE.en],
  ])("words the default message for a %s widget", async (language, expected) => {
    const s = await seed({ visitorLanguage: language });

    const result = await visitorHandsOff(s);

    expect(result.handoffMessage).toBe(expected);
    const message = (await visitorView(s)).find((m) => m._id === result.messageId);
    expect(message?.content).toBe(expected);
  });

  it("treats the English default saved from the settings screen as the default", async () => {
    const s = await seed({
      visitorLanguage: "fr",
      handoffMessage: DEFAULT_HANDOFF_MESSAGE.en,
    });

    const result = await visitorHandsOff(s);

    expect(result.handoffMessage).toBe(DEFAULT_HANDOFF_MESSAGE.fr);
  });

  it("prefers the language the visitor wrote in over the one of their widget", async () => {
    const s = await seed({ visitorLanguage: "en" });
    await t.run(async (ctx) => {
      await ctx.db.patch(s.conversationId, { visitorLanguage: "es" });
    });

    const result = await visitorHandsOff(s);

    expect(result.handoffMessage).toBe(DEFAULT_HANDOFF_MESSAGE.es);
  });

  it("attaches the team-language translation on the default handoff message for the inbox (#387)", async () => {
    const s = await seed({ visitorLanguage: "fr" });

    const result = await visitorHandsOff(s);

    const visitorMessage = (await visitorView(s)).find((m) => m._id === result.messageId);
    expect(visitorMessage?.content).toBe(DEFAULT_HANDOFF_MESSAGE.fr);
    expect(visitorMessage).not.toHaveProperty("translation");

    const teamMessage = (await teamView(s)).find((m) => m._id === result.messageId);
    expect(teamMessage).toMatchObject({
      content: DEFAULT_HANDOFF_MESSAGE.fr,
      translation: {
        text: DEFAULT_HANDOFF_MESSAGE.en,
        sourceLanguage: "fr",
        targetLanguage: "en",
      },
    });
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("does not attach a translation on the default handoff message when translation is off (#387)", async () => {
    const disabled = await seed({ visitorLanguage: "fr", translationEnabled: false });
    const disabledResult = await visitorHandsOff(disabled);
    const disabledTeamMsg = (await teamView(disabled)).find(
      (m) => m._id === disabledResult.messageId
    );
    expect(disabledTeamMsg?.translation).toBeUndefined();
  });

  it("does not attach a translation on the default handoff message when languages match (#387)", async () => {
    const sameLang = await seed({ visitorLanguage: "en" });
    const sameLangResult = await visitorHandsOff(sameLang);
    const sameLangTeamMsg = (await teamView(sameLang)).find(
      (m) => m._id === sameLangResult.messageId
    );
    expect(sameLangTeamMsg?.translation).toBeUndefined();
  });

  it("translates a message the client wrote, holding it until the translation is ready", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "fr", handoffMessage: CUSTOM_HANDOFF });

    const result = await visitorHandsOff(s);
    expect(result.handoffMessage).toBe(CUSTOM_HANDOFF);

    // Not sent yet: the visitor does not read it in the wrong language meanwhile
    expect((await visitorView(s)).some((m) => m._id === result.messageId)).toBe(false);

    await settle();

    const visitorMessage = (await visitorView(s)).find((m) => m._id === result.messageId);
    expect(visitorMessage?.content).toBe(CUSTOM_HANDOFF_FR);
    expect(visitorMessage).not.toHaveProperty("translation");
    expect(visitorMessage).not.toHaveProperty("translationStatus");

    // The team reads what the client wrote, the visitor's version one click away
    const teamMessage = (await teamView(s)).find((m) => m._id === result.messageId);
    expect(teamMessage).toMatchObject({
      content: CUSTOM_HANDOFF_FR,
      translation: { text: CUSTOM_HANDOFF, sourceLanguage: "fr", targetLanguage: "en" },
    });
  });

  it("sends a message the client wrote as it is when translation is off", async () => {
    const s = await seed({
      visitorLanguage: "fr",
      handoffMessage: CUSTOM_HANDOFF,
      translationEnabled: false,
    });

    const result = await visitorHandsOff(s);

    const message = (await visitorView(s)).find((m) => m._id === result.messageId);
    expect(message?.content).toBe(CUSTOM_HANDOFF);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("sends a message the client wrote as it is when the visitor reads the team's language", async () => {
    const s = await seed({ visitorLanguage: "en", handoffMessage: CUSTOM_HANDOFF });

    const result = await visitorHandsOff(s);

    const message = (await visitorView(s)).find((m) => m._id === result.messageId);
    expect(message?.content).toBe(CUSTOM_HANDOFF);
    expect(mockParse).not.toHaveBeenCalled();
  });
});

describe("one handoff message, nothing to rate (#304)", () => {
  it("does not double the handoff message on a second request", async () => {
    const s = await seed({ visitorLanguage: "fr" });

    const first = await visitorHandsOff(s);
    const second = await visitorHandsOff(s);

    expect(second).toEqual(first);
    const botMessages = (await visitorView(s)).filter((m) => m.senderType === "bot");
    expect(botMessages).toHaveLength(1);
  });

  async function seedHandoffResponse(s: Seed, handedOff: boolean, feedback?: "helpful") {
    return await t.run(async (ctx) => {
      const messageId = await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: "ai-agent",
        senderType: "bot",
        content: handedOff ? "A teammate will help." : "Tracking is in Orders.",
        createdAt: Date.now(),
      });
      return await ctx.db.insert("aiResponses", {
        conversationId: s.conversationId,
        messageId,
        query: "question",
        response: "answer",
        sources: [],
        confidence: 0.8,
        feedback,
        handedOff,
        generationTimeMs: 1_000,
        model: "claude-haiku-5-5",
        provider: "anthropic",
        createdAt: Date.now(),
      });
    });
  }

  it("refuses a rating on a handoff message and accepts one on an answer", async () => {
    const s = await seed();
    const handoffResponseId = await seedHandoffResponse(s, true);
    const answerResponseId = await seedHandoffResponse(s, false);

    await expect(
      t.mutation(api.aiAgent.submitFeedback, {
        responseId: handoffResponseId,
        feedback: "helpful",
        visitorId: s.visitorId,
        sessionToken: s.sessionToken,
      })
    ).rejects.toThrow();
    await t.mutation(api.aiAgent.submitFeedback, {
      responseId: answerResponseId,
      feedback: "helpful",
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    });

    const stored = await t.run(async (ctx) => await ctx.db.get(handoffResponseId));
    expect(stored?.feedback).toBeUndefined();
  });

  it("leaves a vote on a handoff message out of the satisfaction rate", async () => {
    const s = await seed();
    await seedHandoffResponse(s, true, "helpful");
    const answerId = await seedHandoffResponse(s, false);
    await t.run(async (ctx) => {
      await ctx.db.patch(answerId, { feedback: "helpful" });
    });
    await seedHandoffResponse(s, false);

    const range = { startDate: Date.now() - 3_600_000, endDate: Date.now() + 3_600_000 };
    const metrics = await asMember(s).query(api.reporting.getAiAgentMetrics, {
      workspaceId: s.workspaceId,
      ...range,
    });
    // One vote on an answer, none on the handoff message: 100 % of one vote, not of two
    expect(metrics.satisfactionRate).toBe(1);
    expect(metrics.trendByPeriod[0]?.satisfactionRate).toBe(1);

    const analytics = await asMember(s).query(api.aiAgent.getAnalytics, {
      workspaceId: s.workspaceId,
      ...range,
    });
    expect(analytics.helpfulFeedback).toBe(1);
    expect(analytics.satisfactionRate).toBe(1);
  });
});

describe("AI answers read by the team (#305)", () => {
  it("translates an AI answer for the team and keeps the visitor's language alone", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "fr" });

    const messageId = await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content: AI_ANSWER_FR,
      senderId: "ai-agent",
      translateForTeam: true,
    });
    await settle();

    const teamMessage = (await teamView(s)).find((m) => m._id === messageId);
    expect(teamMessage).toMatchObject({
      content: AI_ANSWER_FR,
      translation: { text: AI_ANSWER_EN, sourceLanguage: "fr", targetLanguage: "en" },
    });

    const visitorMessage = (await visitorView(s)).find((m) => m._id === messageId);
    expect(visitorMessage?.content).toBe(AI_ANSWER_FR);
    expect(visitorMessage).not.toHaveProperty("translation");

    // An answer of the AI does not tell the visitor's language: it stays as it was
    const conversation = await t.run(async (ctx) => await ctx.db.get(s.conversationId));
    expect(conversation?.visitorLanguage).toBeUndefined();
  });

  it("does not translate other bot messages", async () => {
    translateLikeHaiku();
    const s = await seed({ visitorLanguage: "fr" });

    await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content: AI_ANSWER_FR,
      senderId: "system",
    });
    await settle();

    expect(mockParse).not.toHaveBeenCalled();
  });
});

describe("AI vs human comparison (#305)", () => {
  it("shows the generation time of the AI's answers, not an empty first response time", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      for (const generationTimeMs of [1_000, 3_000]) {
        await ctx.db.insert("aiResponses", {
          conversationId: s.conversationId,
          query: "question",
          response: "answer",
          sources: [],
          confidence: 0.8,
          handedOff: false,
          generationTimeMs,
          model: "claude-haiku-5-5",
          provider: "anthropic",
          createdAt: Date.now(),
        });
      }
    });

    const comparison = await asMember(s).query(api.reporting.getAiVsHumanComparison, {
      workspaceId: s.workspaceId,
      startDate: Date.now() - 3_600_000,
      endDate: Date.now() + 3_600_000,
    });

    expect(comparison.ai.conversationCount).toBe(1);
    expect(comparison.ai.avgResponseTimeMs).toBe(2_000);
    expect(comparison.human.avgResponseTimeMs).toBe(0);
  });

  it("computes real human first-response time from firstResponseAt and from existing agent messages (#400)", async () => {
    const s = await seed();
    const baseTime = Date.now();
    const range = { startDate: baseTime - 3_600_000, endDate: baseTime + 3_600_000 };

    // Conversation 1: agent replies via messages.send -> sets firstResponseAt (30s after creation)
    const conv1 = await t.run(async (ctx) =>
      ctx.db.insert("conversations", {
        workspaceId: s.workspaceId,
        visitorId: s.visitorId,
        status: "open",
        createdAt: baseTime,
        updatedAt: baseTime,
        lastMessageAt: baseTime,
      })
    );
    vi.setSystemTime(baseTime + 30_000);
    await asMember(s).mutation(api.messages.send, {
      conversationId: conv1,
      senderId: String(s.userId),
      senderType: "agent",
      content: "Bonjour, je m'en occupe !",
    });
    const conv1After = await t.run(async (ctx) => await ctx.db.get(conv1));
    expect(conv1After?.firstResponseAt).toBe(baseTime + 30_000);

    // Second reply 20s later must keep the original firstResponseAt
    vi.setSystemTime(baseTime + 50_000);
    await asMember(s).mutation(api.messages.send, {
      conversationId: conv1,
      senderId: String(s.userId),
      senderType: "agent",
      content: "Voici la suite.",
    });
    const conv1AfterSecond = await t.run(async (ctx) => await ctx.db.get(conv1));
    expect(conv1AfterSecond?.firstResponseAt).toBe(baseTime + 30_000);

    // Conversation 2: legacy conversation handed off by AI (no real AI reply, no firstResponseAt),
    // human replied 90s after creation directly in messages
    await t.run(async (ctx) => {
      const conv2 = await ctx.db.insert("conversations", {
        workspaceId: s.workspaceId,
        visitorId: s.visitorId,
        status: "open",
        createdAt: baseTime,
        updatedAt: baseTime,
        lastMessageAt: baseTime,
      });
      await ctx.db.insert("aiResponses", {
        conversationId: conv2,
        query: "je veux parler à un humain",
        response: "Un membre de l'équipe prend le relais.",
        sources: [],
        confidence: 0.4,
        handedOff: true,
        handoffReason: "Customer requested human agent",
        generationTimeMs: 500,
        model: "claude-haiku-5-5",
        provider: "anthropic",
        createdAt: baseTime + 1_000,
      });
      await ctx.db.insert("messages", {
        conversationId: conv2,
        workspaceId: s.workspaceId,
        senderId: String(s.userId),
        senderType: "agent",
        content: "Je suis là pour vous aider.",
        createdAt: baseTime + 90_000,
      });
    });

    // Seed conversation gets a real AI reply (2s generation time)
    await t.run(async (ctx) => {
      await ctx.db.insert("aiResponses", {
        conversationId: s.conversationId,
        query: "Comment installer ?",
        response: "Suivez le guide.",
        sources: [],
        confidence: 0.9,
        handedOff: false,
        generationTimeMs: 2_000,
        model: "claude-haiku-5-5",
        provider: "anthropic",
        createdAt: baseTime + 2_000,
      });
    });

    const comparison = await asMember(s).query(api.reporting.getAiVsHumanComparison, {
      workspaceId: s.workspaceId,
      ...range,
    });

    expect(comparison.ai.conversationCount).toBe(1);
    expect(comparison.ai.avgResponseTimeMs).toBe(2_000);
    expect(comparison.human.conversationCount).toBe(2);
    expect(comparison.human.respondedConversationCount).toBe(2);
    // Average of 30s and 90s = 60s
    expect(comparison.human.avgResponseTimeMs).toBe(60_000);
  });
});

describe("AI report totals and knowledge gaps (#400)", () => {
  it("separates real AI replies from handoffs and excludes explicit human/sensitive handoffs from knowledge gaps", async () => {
    const s = await seed();
    const now = Date.now();
    const range = { startDate: now - 3_600_000, endDate: now + 3_600_000 };

    await t.run(async (ctx) => {
      const insertResp = (overrides: {
        query: string;
        handedOff: boolean;
        handoffReason?: string;
        confidence: number;
        generationTimeMs?: number;
      }) =>
        ctx.db.insert("aiResponses", {
          conversationId: s.conversationId,
          query: overrides.query,
          response: overrides.handedOff ? "Un humain arrive." : "Réponse IA.",
          sources: [],
          confidence: overrides.confidence,
          handedOff: overrides.handedOff,
          handoffReason: overrides.handoffReason,
          generationTimeMs: overrides.generationTimeMs ?? 1_000,
          model: "claude-haiku-5-5",
          provider: "anthropic",
          createdAt: now,
        });

      // 2 real AI replies (quota counts 2)
      await insertResp({ query: "Comment créer un compte ?", handedOff: false, confidence: 0.9, generationTimeMs: 1_200 });
      await insertResp({ query: "Quels sont vos tarifs ?", handedOff: false, confidence: 0.85, generationTimeMs: 1_800 });

      // 3 handoffs: explicit human request, sensitive topic (even with legacy Low confidence reason), and real knowledge gap
      await insertResp({
        query: "je veux parler à un humain",
        handedOff: true,
        handoffReason: "Low confidence response",
        confidence: 0.3,
      });
      await insertResp({
        query: "Je demande un remboursement",
        handedOff: true,
        handoffReason: "Sensitive topic detected",
        confidence: 0.3,
      });
      await insertResp({
        query: "Comment exporter mes factures en CSV ?",
        handedOff: true,
        handoffReason: "Low confidence response",
        confidence: 0.3,
      });
    });

    const metrics = await asMember(s).query(api.reporting.getAiAgentMetrics, {
      workspaceId: s.workspaceId,
      ...range,
    });
    expect(metrics.aiReplies).toBe(2);
    expect(metrics.resolvedByAI).toBe(2);
    expect(metrics.handedOff).toBe(3);
    expect(metrics.totalAttempts).toBe(5);
    expect(metrics.avgResponseTimeMs).toBe(1_500);
    expect(metrics.trendByPeriod[0]).toMatchObject({
      aiReplies: 2,
      handedOff: 3,
      totalResponses: 5,
    });

    const gaps = await asMember(s).query(api.reporting.getKnowledgeGaps, {
      workspaceId: s.workspaceId,
      ...range,
    });
    expect(gaps.map((g) => g.query)).toEqual(["comment exporter mes factures en csv ?"]);
  });
});
