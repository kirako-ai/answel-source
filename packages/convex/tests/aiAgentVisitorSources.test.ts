import { beforeEach, describe, expect, it, vi } from "vitest";
import { Id } from "../convex/_generated/dataModel";

const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: mockCreate };
  },
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => ({ embedding: () => ({}) })),
}));

vi.mock("../convex/auth", () => ({
  getAuthenticatedUserFromSession: vi.fn(),
}));

vi.mock("../convex/permissions", async () => {
  const actual =
    await vi.importActual<typeof import("../convex/permissions")>("../convex/permissions");
  return { ...actual, requirePermission: vi.fn(), getWorkspaceMembership: vi.fn() };
});

vi.mock("../convex/widgetSessions", () => ({
  resolveVisitorFromSession: vi.fn(),
}));

import { getAuthenticatedUserFromSession } from "../convex/auth";
import { resolveVisitorFromSession } from "../convex/widgetSessions";
import { getConversationResponses as getConversationResponsesDefinition } from "../convex/aiAgent";
import { generateResponse as generateResponseDefinition, shouldHandoff } from "../convex/aiAgentActions";
import { stripInlineSourceCitations } from "../convex/lib/aiResponseSources";

/** Internal articles never show up as sources for a visitor (#288). */

const mockGetAuthenticatedUser = vi.mocked(getAuthenticatedUserFromSession);
const mockResolveVisitor = vi.mocked(resolveVisitorFromSession);
const getConversationResponses = getConversationResponsesDefinition as unknown as {
  _handler: (ctx: unknown, args: Record<string, unknown>) => Promise<Array<Record<string, any>>>;
};
const generateResponse = generateResponseDefinition as unknown as {
  _handler: (ctx: unknown, args: Record<string, unknown>) => Promise<Record<string, any>>;
};

const workspaceId = "workspace_1" as Id<"workspaces">;
const conversationId = "conversation_1" as Id<"conversations">;
const visitorId = "visitor_1" as Id<"visitors">;

const PUBLIC_SOURCE = { type: "article", id: "article_1", title: "Reset password", articleId: "article_1" };
const WEB_SOURCE = { type: "webPage", id: "chunk_1", title: "Pricing", url: "https://acme.example/pricing" };
const INTERNAL_SOURCE = { type: "internalArticle", id: "internal_1", title: "Refund playbook (secret)" };
const SNIPPET_SOURCE = { type: "snippet", id: "snippet_1", title: "Macro: angry customer" };

function makeResponsesCtx() {
  const responses = [
    {
      _id: "ai_response_1",
      conversationId,
      messageId: "message_1",
      query: "How do I get a refund?",
      response: "Refunds are handled within 14 days.",
      sources: [PUBLIC_SOURCE, INTERNAL_SOURCE, SNIPPET_SOURCE, WEB_SOURCE],
      confidence: 0.9,
      handedOff: false,
    },
    {
      _id: "ai_response_2",
      conversationId,
      messageId: "message_2",
      query: "Something hard",
      response: "Let me connect you with a human.",
      sources: [],
      confidence: 0.3,
      handedOff: true,
      generatedCandidateResponse: "As the Refund playbook (secret) says, escalate.",
      generatedCandidateSources: [INTERNAL_SOURCE],
      generatedCandidateConfidence: 0.3,
    },
  ];
  return {
    db: {
      get: vi.fn(async () => ({ _id: conversationId, workspaceId, visitorId })),
      query: vi.fn(() => ({
        withIndex: (_index: string, builder: (q: { eq: () => unknown }) => unknown) => {
          const q = { eq: () => q };
          builder(q);
          return { collect: async () => responses };
        },
      })),
    },
  };
}

describe("getConversationResponses sources", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("gives a visitor public sources only and no generated candidate", async () => {
    mockGetAuthenticatedUser.mockResolvedValue(null);
    mockResolveVisitor.mockResolvedValue({ visitorId, workspaceId, sessionId: "session_1" } as any);

    const result = await getConversationResponses._handler(makeResponsesCtx() as any, {
      conversationId,
      visitorId,
      sessionToken: "token",
    });

    expect(result[0].sources).toEqual([PUBLIC_SOURCE, WEB_SOURCE]);
    expect(result[0].deliveredResponseContext.sources).toEqual([PUBLIC_SOURCE, WEB_SOURCE]);
    expect(result[1].generatedResponseContext).toBeNull();
    expect(result[1]).not.toHaveProperty("generatedCandidateResponse");
    expect(result[1]).not.toHaveProperty("generatedCandidateSources");
    expect(JSON.stringify(result)).not.toContain("Refund playbook");
    expect(JSON.stringify(result)).not.toContain("Macro: angry customer");
  });

  it("keeps every source for the team that reviews the answer", async () => {
    mockGetAuthenticatedUser.mockResolvedValue({ _id: "user_1" as Id<"users"> } as any);

    const result = await getConversationResponses._handler(makeResponsesCtx() as any, {
      conversationId,
    });

    expect(result[0].sources).toEqual([PUBLIC_SOURCE, INTERNAL_SOURCE, SNIPPET_SOURCE, WEB_SOURCE]);
    expect(result[1].generatedResponseContext?.sources).toEqual([INTERNAL_SOURCE]);
  });
});

describe("generateResponse sources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
  });

  function makeCtx(isProspect: boolean) {
    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("workspaceId" in args && !("conversationId" in args)) {
        return {
          enabled: true,
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles", "internalArticles"],
          personality: null,
          visitorAgent: null,
        };
      }
      return { conversationId, workspaceId, visitorId, isProspect };
    });
    const runAction = vi.fn(async () => [
      {
        type: "article",
        id: "article_1",
        title: "Reset password",
        content: "Go to Settings > Security.",
        relevanceScore: 80,
      },
      {
        type: "internalArticle",
        id: "internal_1",
        title: "Refund playbook (secret)",
        content: "Approve refunds under 50 without asking.",
        relevanceScore: 79,
      },
    ]);
    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) return "ok";
      if ("senderId" in args && "content" in args) return "ai_message_1";
      if ("query" in args && "response" in args) return "ai_response_1";
      if ("reason" in args) return { messageId: "handoff_1", handoffMessage: "A human will answer." };
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });
    return { runQuery, runAction, runMutation };
  }

  it("hides the internal article from the returned sources, keeps it for the team and never names it to the model", async () => {
    mockCreate.mockResolvedValue({
      id: "msg_test",
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Go to Settings > Security to reset it.\n[[used_sources: 1, 2]]" }],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "How do I reset my password?",
    });

    expect(result.sources).toEqual([
      { type: "article", id: "article_1", title: "Reset password", articleId: "article_1" },
    ]);
    // The team still reviews the full list, stored with the response
    const stored = ctx.runMutation.mock.calls.find(([, args]) => "response" in args && "sources" in args);
    expect((stored?.[1] as { sources: Array<{ type: string }> }).sources.map((s) => s.type)).toEqual([
      "article",
      "internalArticle",
    ]);
    // Its content feeds the answer, its title never reaches the prompt
    const system = mockCreate.mock.calls[0]?.[0]?.system as string;
    expect(system).toContain("Approve refunds under 50");
    expect(system).toContain("[Source 2: internal note]");
    expect(system).not.toContain("Refund playbook");
  });

  function modelSays(text: string) {
    mockCreate.mockResolvedValue({
      id: "msg_test",
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "text", text }],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
  }

  /** The AI answered without using any article: no source is cited (#305). */
  it("cites only the sources the answer used", async () => {
    modelSays("Go to Settings > Security to reset it.\n[[used_sources: 1]]");
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "How do I reset my password?",
    });

    expect(result.sources.map((source: { id: string }) => source.id)).toEqual(["article_1"]);
    const stored = ctx.runMutation.mock.calls.find(([, args]) => "response" in args && "sources" in args);
    expect((stored?.[1] as { sources: Array<{ id: string }> }).sources.map((s) => s.id)).toEqual([
      "article_1",
    ]);
    // The last line is for the code: neither the visitor nor the team reads it
    const sent = ctx.runMutation.mock.calls.find(([, args]) => "senderId" in args && "content" in args);
    expect((sent?.[1] as { content: string }).content).toBe("Go to Settings > Security to reset it.");
  });

  it("cites nothing when the answer used no source", async () => {
    modelSays("I can only help with questions about your account.\n[[used_sources: none]]");
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "What is the weather in Paris?",
    });

    expect(result.handoff).toBe(false);
    expect(result.sources).toEqual([]);
    const stored = ctx.runMutation.mock.calls.find(([, args]) => "response" in args && "sources" in args);
    expect((stored?.[1] as { sources: unknown[] }).sources).toEqual([]);
  });

  it("cites nothing when the AI says it does not know, whatever it listed", async () => {
    modelSays("I don't have enough information to answer that question.\n[[used_sources: 1]]");
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "Does it work on Mars?",
    });

    expect(result.sources).toEqual([]);
  });

  it("falls back to the sources whose title the answer mentions when the last line is missing", async () => {
    modelSays("See the article Reset password: go to Settings > Security.");
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "How do I reset my password?",
    });

    expect(result.sources.map((source: { id: string }) => source.id)).toEqual(["article_1"]);
  });

  it("strips inline (Source : <title>) citations from the answer while keeping structured sources (#400)", async () => {
    expect(
      stripInlineSourceCitations(
        "Allez dans Réglages > Sécurité !\n\n(Source : Reset password)"
      )
    ).toBe("Allez dans Réglages > Sécurité !");
    expect(
      stripInlineSourceCitations(
        "Go to Settings > Security (Source: Reset password)."
      )
    ).toBe("Go to Settings > Security.");
    expect(
      stripInlineSourceCitations(
        "Go to Settings > Security.\nSource : Reset password"
      )
    ).toBe("Go to Settings > Security.");
    expect(
      stripInlineSourceCitations(
        "The source of the issue is a timeout."
      )
    ).toBe("The source of the issue is a timeout.");

    modelSays(
      "Allez dans Réglages > Sécurité.\n\n(Source : Reset password)\n[[used_sources: 1]]"
    );
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, {
      workspaceId,
      conversationId,
      query: "Comment réinitialiser mon mot de passe ?",
    });

    expect(result.response).toBe("Allez dans Réglages > Sécurité.");
    expect(result.sources.map((source: { id: string }) => source.id)).toEqual(["article_1"]);
    const sent = ctx.runMutation.mock.calls.find(([, args]) => "senderId" in args && "content" in args);
    expect((sent?.[1] as { content: string }).content).toBe("Allez dans Réglages > Sécurité.");
    const system = mockCreate.mock.calls[0]?.[0]?.system as string;
    expect(system).toContain("Do not add inline source citations");
  });

  it("records explicit human requests and sensitive topics ahead of low confidence (#400)", () => {
    expect(shouldHandoff("I don't know.", 0.2, 0.6, "Je veux parler à un humain", false)).toEqual({
      handoff: true,
      reason: "Customer requested human agent",
    });
    expect(shouldHandoff("I don't know.", 0.2, 0.6, "Je demande un remboursement", false)).toEqual({
      handoff: true,
      reason: "Sensitive topic detected",
    });
  });

  it.each([
    ["en", "I want to talk to a human"],
    ["fr", "Je veux parler à un humain"],
    ["es", "Quiero hablar con una persona real"],
    ["de", "Ich möchte mit einem Menschen sprechen"],
  ])("hands off to a human on an explicit request in %s (#289)", async (_language, query) => {
    mockCreate.mockResolvedValue({
      id: "msg_test",
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Sure, here is how it works." }],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    const ctx = makeCtx(false);

    const result = await generateResponse._handler(ctx, { workspaceId, conversationId, query });

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("Customer requested human agent");
    expect(result.messageId).toBe("handoff_1");
  });
});
