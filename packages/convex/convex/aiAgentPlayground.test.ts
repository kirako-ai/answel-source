import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import {
  clampAiResponseLogLimit,
  matchesAiResponseLogFilter,
  toAiResponseLogItem,
} from "./aiAgent";
import {
  evaluatePlaygroundOutcome,
  runPlaygroundTest,
  type PlaygroundTestResult,
} from "./aiAgentActions";

const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: (...args: unknown[]) => mockCreate(...args) };
  },
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => {
    return (_model: string) => ({});
  }),
}));

const modules = (
  import.meta as ImportMeta & {
    glob: (pattern: string) => Record<string, () => Promise<unknown>>;
  }
).glob("./**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;

const runPlayground = runPlaygroundTest as unknown as {
  _handler: (
    ctx: {
      runQuery: (reference: unknown, args: Record<string, unknown>) => Promise<unknown>;
      runAction?: (reference: unknown, args: Record<string, unknown>) => Promise<unknown>;
      runMutation?: (reference: unknown, args: Record<string, unknown>) => Promise<unknown>;
    },
    args: {
      workspaceId: Id<"workspaces">;
      message: string;
      mode?: "support" | "visitor";
      history?: Array<{ role: "user" | "assistant"; content: string }>;
    }
  ) => Promise<PlaygroundTestResult>;
};

const retrievedArticle = {
  id: "article_1",
  type: "article",
  title: "Password reset",
  content: "Open settings and choose reset.",
  relevanceScore: 80,
  url: "https://help.example.com/reset",
};

function runtimeSettings() {
  return {
    enabled: true,
    model: "anthropic/claude-haiku-5-5",
    confidenceThreshold: 0.6,
    knowledgeSources: ["articles", "snippets"],
    embeddingModel: "text-embedding-3-small",
    personality: null,
    visitorAgent: null,
  };
}

function modelReply(text: string) {
  return {
    id: "msg_playground",
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text }],
    usage: { input_tokens: 10, output_tokens: 5 },
  };
}

function readErrorData(error: unknown): { code: string; message: string } | null {
  const payload = error instanceof ConvexError ? error.data : (error as { data?: unknown }).data;
  if (payload && typeof payload === "object" && "code" in payload && "message" in payload) {
    return payload as { code: string; message: string };
  }
  const text =
    typeof payload === "string"
      ? payload
      : error instanceof Error
        ? error.message
        : null;
  if (!text) {
    return null;
  }
  try {
    const parsed = JSON.parse(text) as { code?: unknown; message?: unknown };
    if (typeof parsed.code === "string" && typeof parsed.message === "string") {
      return { code: parsed.code, message: parsed.message };
    }
  } catch {
    return null;
  }
  return null;
}

async function rejectionData(promise: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    const data = readErrorData(error);
    if (data) {
      return data;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("AI response log helpers", () => {
  it("clamps the page size between 1 and 100", () => {
    expect(clampAiResponseLogLimit(undefined)).toBe(50);
    expect(clampAiResponseLogLimit(0)).toBe(1);
    expect(clampAiResponseLogLimit(500)).toBe(100);
  });

  it("filters answered, handoff, and negative replies", () => {
    const answered = { handedOff: false, feedback: "helpful" as const };
    const negative = { handedOff: false, feedback: "not_helpful" as const };
    const handoff = { handedOff: true, feedback: null };

    expect(matchesAiResponseLogFilter(answered, "all")).toBe(true);
    expect(matchesAiResponseLogFilter(handoff, "answered")).toBe(false);
    expect(matchesAiResponseLogFilter(answered, "answered")).toBe(true);
    expect(matchesAiResponseLogFilter(negative, "negative")).toBe(true);
    expect(matchesAiResponseLogFilter(answered, "negative")).toBe(false);
    expect(matchesAiResponseLogFilter(handoff, "handoff")).toBe(true);
  });

  it("maps stored replies onto the log item without inventing relevance", () => {
    const item = toAiResponseLogItem({
      _id: "response_1" as Id<"aiResponses">,
      conversationId: "conversation_1" as Id<"conversations">,
      createdAt: 1_700,
      query: "Where is reset?",
      response: "Open settings.",
      confidence: 0.8,
      handedOff: true,
      handoffReason: "Customer requested human agent",
      model: "anthropic/claude-haiku-5-5",
      sources: [{ id: "article_1", type: "article", title: "Reset", url: "https://help.example/reset" }],
      generationTimeMs: 320,
    });

    expect(item).toMatchObject({
      messageId: null,
      handoffTriggered: true,
      handoffReason: "Customer requested human agent",
      feedback: null,
      latencyMs: 320,
      sources: [
        {
          id: "article_1",
          type: "article",
          title: "Reset",
          relevanceScore: null,
          url: "https://help.example/reset",
        },
      ],
    });
  });
});

describe("playground outcome", () => {
  const knowledge = [{ relevanceScore: 80 }];

  it("hands off an explicit request for a person even when confidence is high", () => {
    const outcome = evaluatePlaygroundOutcome({
      answer: "A teammate can take it from here.",
      query: "I want to talk to a human",
      knowledgeResults: knowledge,
      confidenceThreshold: 0.6,
      presales: false,
    });

    expect(outcome.confidence).toBeGreaterThanOrEqual(0.6);
    expect(outcome).toMatchObject({
      wouldHandoff: true,
      handoffReason: "Customer requested human agent",
    });
  });

  it("treats billing as sensitive for support and ordinary for the visitor agent", () => {
    const shared = {
      answer: "Plans are listed on the pricing page.",
      query: "I have a billing question",
      knowledgeResults: knowledge,
      confidenceThreshold: 0.6,
    };

    expect(evaluatePlaygroundOutcome({ ...shared, presales: false })).toMatchObject({
      wouldHandoff: true,
      handoffReason: "Sensitive topic detected",
    });
    expect(evaluatePlaygroundOutcome({ ...shared, presales: true }).wouldHandoff).toBe(false);
  });

  it("hands off when confidence is under the workspace threshold", () => {
    expect(
      evaluatePlaygroundOutcome({
        answer: "Shipping takes three days.",
        query: "How long does shipping take?",
        knowledgeResults: [],
        confidenceThreshold: 0.6,
        presales: false,
      })
    ).toMatchObject({
      wouldHandoff: true,
      handoffReason: "Low confidence response",
    });
  });
});

describe("runPlaygroundTest", () => {
  const originalKey = process.env.ANTHROPIC_API_KEY;
  const workspaceId = "workspace_playground" as Id<"workspaces">;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.ANTHROPIC_API_KEY;
    } else {
      process.env.ANTHROPIC_API_KEY = originalKey;
    }
  });

  function ctxFor(options: {
    knowledge?: unknown;
    retrievalError?: Error;
    settings?: ReturnType<typeof runtimeSettings>;
  }) {
    const mutations: unknown[] = [];
    const ctx = {
      runQuery: vi.fn(async () => {
        const calls = ctx.runQuery.mock.calls.length;
        if (calls === 1) {
          return { userId: "user_1" };
        }
        return options.settings ?? runtimeSettings();
      }),
      runAction: vi.fn(async () => {
        if (options.retrievalError) {
          throw options.retrievalError;
        }
        return options.knowledge ?? [retrievedArticle];
      }),
      runMutation: vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
        mutations.push(args);
        throw new Error("playground must not write");
      }),
    };
    return { ctx, mutations };
  }

  it("returns retrieved sources and a missing-key diagnostic without calling the model or writing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { ctx, mutations } = ctxFor({});

    const result = await runPlayground._handler(ctx, {
      workspaceId,
      message: "How do I reset my password?",
      mode: "support",
    });

    expect(mockCreate).not.toHaveBeenCalled();
    expect(mutations).toEqual([]);
    expect(result.answer).toContain("knowledge retrieval");
    expect(result.answer).not.toMatch(/anthropic|convex|haiku/i);
    expect(result.diagnostic).toMatchObject({ code: "MISSING_PROVIDER_CREDENTIALS" });
    expect(result.sources).toEqual([
      {
        id: "article_1",
        type: "article",
        title: "Password reset",
        relevanceScore: 80,
        url: "https://help.example.com/reset",
      },
    ]);
    expect(result.toolCalls[0]).toMatchObject({
      name: "retrieve_knowledge",
      status: "complete",
      input: { query: "How do I reset my password?", sources: ["articles", "snippets"], mode: "support" },
      result: { matchCount: 1 },
    });
    expect(result.model).toBe("anthropic/claude-haiku-5-5");
    expect(result.mode).toBe("support");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.wouldHandoff).toBe(false);
  });

  it("keeps the knowledge trace when retrieval fails and still avoids writes", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { ctx, mutations } = ctxFor({ retrievalError: new Error("embed down") });

    const result = await runPlayground._handler(ctx, {
      workspaceId,
      message: "How do I reset my password?",
    });

    expect(mutations).toEqual([]);
    expect(result.sources).toEqual([]);
    expect(result.toolCalls[0]).toMatchObject({
      name: "retrieve_knowledge",
      status: "error",
      result: { message: "embed down" },
    });
    expect(result.diagnostic?.code).toBe("MISSING_PROVIDER_CREDENTIALS");
  });

  it("answers from the model for a member without storing a conversation", async () => {
    mockCreate.mockResolvedValue(
      modelReply("Open settings and choose reset.\n[[used_sources: 1]]")
    );
    const { ctx, mutations } = ctxFor({});

    const result = await runPlayground._handler(ctx, {
      workspaceId,
      message: "How do I reset my password?",
      mode: "visitor",
      history: [{ role: "user", content: "Hello" }],
    });

    expect(mutations).toEqual([]);
    expect(mockCreate).toHaveBeenCalledOnce();
    expect(result.answer).toBe("Open settings and choose reset.");
    expect(result.diagnostic).toBeNull();
    expect(result.mode).toBe("visitor");
    expect(result.wouldHandoff).toBe(false);
    expect(result.confidence).toBeGreaterThanOrEqual(0.6);
    expect(result.toolCalls[0]?.input).toMatchObject({
      mode: "visitor",
      sources: ["articles"],
    });
  });

  it("refuses an empty message after authentication", async () => {
    const { ctx } = ctxFor({});
    const error = await rejectionData(
      runPlayground._handler(ctx, { workspaceId, message: "   " })
    );
    expect(error.code).toBe("INVALID_INPUT");
    expect(ctx.runAction).not.toHaveBeenCalled();
  });
});

describe("listRecentResponses", () => {
  let t: TestConvex;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    t = convexTest(schema, modules);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function seed() {
    return await t.run(async (ctx) => {
      const now = 1_700_000_000_000;
      const workspaceId = await ctx.db.insert("workspaces", { name: "Logs", createdAt: now });
      const otherWorkspaceId = await ctx.db.insert("workspaces", {
        name: "Other",
        createdAt: now,
      });
      const userId = await ctx.db.insert("users", {
        email: "member@example.com",
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      const authSessionId = await ctx.db.insert("authSessions", {
        userId,
        expirationTime: now + 3_600_000,
      });
      const outsiderId = await ctx.db.insert("users", {
        email: "outsider@example.com",
        workspaceId: otherWorkspaceId,
        role: "admin",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId: outsiderId,
        workspaceId: otherWorkspaceId,
        role: "admin",
        createdAt: now,
      });
      const outsiderSessionId = await ctx.db.insert("authSessions", {
        userId: outsiderId,
        expirationTime: now + 3_600_000,
      });
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      const otherConversationId = await ctx.db.insert("conversations", {
        workspaceId: otherWorkspaceId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      const messageId = await ctx.db.insert("messages", {
        conversationId,
        workspaceId,
        senderId: "visitor_1",
        senderType: "visitor",
        content: "Newest question",
        createdAt: now,
      });

      await ctx.db.insert("aiResponses", {
        conversationId,
        query: "This did not help",
        response: "Try again later.",
        sources: [],
        confidence: 0.7,
        feedback: "not_helpful",
        handedOff: false,
        generationTimeMs: 250,
        model: "anthropic/claude-haiku-5-5",
        provider: "anthropic",
        createdAt: 1_000,
      });
      await ctx.db.insert("aiResponses", {
        conversationId,
        query: "Where is shipping?",
        response: "Shipping takes three days.",
        sources: [
          {
            id: "article_ship",
            type: "article",
            title: "Shipping",
            url: "https://help.example.com/shipping",
          },
        ],
        confidence: 0.9,
        feedback: "helpful",
        handedOff: false,
        generationTimeMs: 400,
        model: "anthropic/claude-haiku-5-5",
        provider: "anthropic",
        createdAt: 2_000,
      });
      await ctx.db.insert("aiResponses", {
        conversationId,
        messageId,
        query: "Newest question",
        response: "Handing you to the team.",
        sources: [],
        confidence: 0.4,
        handedOff: true,
        handoffReason: "Customer requested human agent",
        generationTimeMs: 900,
        model: "anthropic/claude-haiku-5-5",
        provider: "anthropic",
        createdAt: 3_000,
      });
      await ctx.db.insert("aiResponses", {
        conversationId: otherConversationId,
        query: "Other workspace",
        response: "Hidden",
        sources: [],
        confidence: 0.9,
        handedOff: false,
        generationTimeMs: 100,
        model: "anthropic/claude-haiku-5-5",
        provider: "anthropic",
        createdAt: 9_000,
      });

      return { workspaceId, userId, authSessionId, outsiderId, outsiderSessionId, messageId };
    });
  }

  function asUser(userId: Id<"users">, authSessionId: Id<"authSessions">) {
    return t.withIdentity({ subject: `${userId}|${authSessionId}` });
  }

  it("returns the newest replies for a member and hides other workspaces", async () => {
    const seeded = await seed();
    const logs = await asUser(seeded.userId, seeded.authSessionId).query(
      api.aiAgent.listRecentResponses,
      { workspaceId: seeded.workspaceId, limit: 2 }
    );

    expect(logs.map((item) => item.query)).toEqual(["Newest question", "Where is shipping?"]);
    expect(logs[0]).toMatchObject({
      messageId: seeded.messageId,
      handoffTriggered: true,
      handoffReason: "Customer requested human agent",
      latencyMs: 900,
      feedback: null,
    });
    expect(logs[1]?.sources[0]).toEqual({
      id: "article_ship",
      type: "article",
      title: "Shipping",
      relevanceScore: null,
      url: "https://help.example.com/shipping",
    });
  });

  it("filters answered, handoff, and negative replies", async () => {
    const seeded = await seed();
    const member = asUser(seeded.userId, seeded.authSessionId);
    const args = { workspaceId: seeded.workspaceId };

    const answered = await member.query(api.aiAgent.listRecentResponses, {
      ...args,
      filter: "answered",
    });
    const handoff = await member.query(api.aiAgent.listRecentResponses, {
      ...args,
      filter: "handoff",
    });
    const negative = await member.query(api.aiAgent.listRecentResponses, {
      ...args,
      filter: "negative",
    });

    expect(answered.map((item) => item.query)).toEqual(["Where is shipping?", "This did not help"]);
    expect(answered.every((item) => item.handoffTriggered === false)).toBe(true);
    expect(handoff.map((item) => item.handoffTriggered)).toEqual([true]);
    expect(negative.map((item) => item.feedback)).toEqual(["not_helpful"]);
  });

  it("refuses non-members and signed-out callers", async () => {
    const seeded = await seed();
    const outsider = await rejectionData(
      asUser(seeded.outsiderId, seeded.outsiderSessionId).query(api.aiAgent.listRecentResponses, {
        workspaceId: seeded.workspaceId,
      })
    );
    expect(outsider.code).toBe("NOT_WORKSPACE_MEMBER");

    const signedOut = await rejectionData(
      t.query(api.aiAgent.listRecentResponses, { workspaceId: seeded.workspaceId })
    );
    expect(signedOut.code).toBe("NOT_AUTHENTICATED");

    const playgroundDenied = await rejectionData(
      asUser(seeded.outsiderId, seeded.outsiderSessionId).query(
        internal.aiAgent.authorizeWorkspaceMemberForPlayground,
        { workspaceId: seeded.workspaceId }
      )
    );
    expect(playgroundDenied.code).toBe("NOT_WORKSPACE_MEMBER");

    const allowed = await asUser(seeded.userId, seeded.authSessionId).query(
      internal.aiAgent.authorizeWorkspaceMemberForPlayground,
      { workspaceId: seeded.workspaceId }
    );
    expect(allowed.userId).toBe(seeded.userId);
  });
});
