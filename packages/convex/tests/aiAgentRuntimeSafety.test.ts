import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: mockCreate };
  },
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => {
    return (_model: string) => ({});
  }),
}));

import {
  AI_QUOTA_REACHED_REASON,
  WORKSPACE_READ_ONLY_REASON,
  generateResponse as generateResponseDefinition,
  getAIConfigurationDiagnostic,
} from "../convex/aiAgentActions";

// Shape of an Anthropic Messages API reply, reduced to what the runtime reads.
function reply(text: string, totalTokens: number) {
  return {
    id: "msg_test",
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text }],
    usage: { input_tokens: totalTokens, output_tokens: 0 },
  };
}

type GenerateResponseHandlerResult = {
  response: string;
  confidence: number;
  sources: Array<Record<string, unknown>>;
  handoff: boolean;
  handoffReason: string | null;
  messageId: string | null;
};
const generateResponse = generateResponseDefinition as unknown as {
  _handler: (ctx: unknown, args: Record<string, unknown>) => Promise<GenerateResponseHandlerResult>;
};
const generateResponseHandler = generateResponse;

describe("aiAgentActions runtime safety", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
  });

  it("reports missing Anthropic credentials", () => {
    expect(getAIConfigurationDiagnostic({ anthropicApiKey: undefined })).toMatchObject({
      code: "MISSING_PROVIDER_CREDENTIALS",
      provider: "anthropic",
      model: "claude-haiku-5-5",
    });
    expect(getAIConfigurationDiagnostic({ anthropicApiKey: "test-anthropic-key" })).toBeNull();
  });

  it("falls back to handoff and records diagnostics when the Anthropic key is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.6,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("code" in args) {
        return "diagnostic_record_id";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponseHandler._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Can you help me?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toMatch(/credentials are missing/i);
    expect(result.messageId).toBe("handoff_message_1");
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        workspaceId: "workspace_1",
        code: "MISSING_PROVIDER_CREDENTIALS",
      })
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("sends nothing at all for a read-only workspace", async () => {
    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("workspaceId" in args && "conversationId" in args === false) {
        return { enabled: true, quotaReached: false, readOnly: true };
      }
      return { conversationId: "conversation_1", workspaceId: "workspace_1", visitorId: "visitor_1" };
    });
    const runMutation = vi.fn();

    const result = await generateResponseHandler._handler({ runQuery, runMutation } as any, {
      workspaceId: "workspace_1" as any,
      conversationId: "conversation_1" as any,
      query: "Can you help me?",
    });

    expect(result).toMatchObject({ handoff: true, messageId: null, response: "" });
    expect(result.handoffReason).toBe(WORKSPACE_READ_ONLY_REASON);
    expect(runMutation).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("hands off without generating when the AI quota is reached", async () => {
    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("workspaceId" in args && "conversationId" in args === false) {
        // Settings and quota status share the same arguments
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.6,
          knowledgeSources: ["articles"],
          personality: null,
          quotaReached: true,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("reason" in args) {
        return { messageId: "handoff_quota_1", handoffMessage: "Routing you to a human agent." };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponseHandler._handler({ runQuery, runMutation } as any, {
      workspaceId: "workspace_1" as any,
      conversationId: "conversation_1" as any,
      query: "Can you help me?",
    });

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe(AI_QUOTA_REACHED_REASON);
    expect(result.messageId).toBe("handoff_quota_1");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("hands off with a visible message when AI agent is disabled", async () => {
    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: false,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.6,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("reason" in args) {
        return {
          messageId: "handoff_disabled_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponseHandler._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Can you help me?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("AI Agent is disabled");
    expect(result.messageId).toBe("handoff_disabled_1");
    expect(result.response).toBe("Routing you to a human agent.");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("skips AI generation when the conversation is already in handoff", async () => {
    const runQuery = vi.fn(async (_reference: unknown, _args: Record<string, unknown>) => ({
      conversationId: "conversation_1",
      workspaceId: "workspace_1",
      visitorId: "visitor_1",
      aiWorkflowState: "handoff",
      hasHumanAgentResponse: false,
    }));

    const runMutation = vi.fn();

    const result = await generateResponseHandler._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Can you help me?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("Conversation has already been handed off to a human agent");
    expect(result.messageId).toBeNull();
    expect(result.response).toBe("");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(runMutation).not.toHaveBeenCalled();
    expect(runQuery).toHaveBeenCalledTimes(1);
  });

  it("skips AI generation after a human agent has responded in the thread", async () => {
    const runQuery = vi.fn(async (_reference: unknown, _args: Record<string, unknown>) => ({
      conversationId: "conversation_1",
      workspaceId: "workspace_1",
      visitorId: "visitor_1",
      aiWorkflowState: "none",
      hasHumanAgentResponse: true,
    }));

    const runMutation = vi.fn();

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Can you still answer this?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("A human agent has already responded in this conversation");
    expect(result.messageId).toBeNull();
    expect(result.response).toBe("");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(runMutation).not.toHaveBeenCalled();
    expect(runQuery).toHaveBeenCalledTimes(1);
  });

  it("clears prior diagnostics and continues generation when configuration is valid", async () => {
    mockCreate.mockResolvedValue(reply("Here is the answer.", 42));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("senderId" in args && "content" in args) {
        return "ai_message_1";
      }
      if ("query" in args && "response" in args) {
        return "ai_response_1";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "How do I update my profile?",
      }
    );

    expect(result.handoff).toBe(false);
    expect(result.messageId).toBe("ai_message_1");
    expect(runMutation).toHaveBeenCalledWith(expect.anything(), {
      workspaceId: "workspace_1",
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("retries once when first generation returns empty text and succeeds on retry", async () => {
    mockCreate
      .mockResolvedValueOnce(reply("  ", 20))
      .mockResolvedValueOnce(reply("You can start by creating an account and installing the widget script.", 50));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("senderId" in args && "content" in args) {
        return "ai_message_retry_1";
      }
      if ("query" in args && "response" in args) {
        return "ai_response_retry_1";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "How do I get started?",
      }
    );

    expect(result.handoff).toBe(false);
    expect(result.messageId).toBe("ai_message_retry_1");
    expect(result.response).toContain("creating an account");
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "How do I get started?",
        tokensUsed: 70,
      })
    );
    expect(runMutation).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        code: "EMPTY_GENERATION_RESPONSE",
      })
    );
  });

  it("answers with the fixed Haiku model whatever the stored setting", async () => {
    mockCreate.mockResolvedValue(reply("Open Settings and update your profile details under Account.", 21));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("senderId" in args && "content" in args) {
        return "ai_message_1";
      }
      if ("query" in args && "response" in args) {
        return "ai_response_1";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    await generateResponseHandler._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "How do I update my profile?",
      }
    );

    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
    });
    expect(mockCreate.mock.calls[0]?.[0]).not.toHaveProperty("temperature");
  });

  it("stores the handoff message while retaining generated candidate context", async () => {
    const handoffMessage = "Let me connect you with a human agent who can help you better.";
    const generatedCandidateResponse =
      "I don't have enough information to answer that question. Let me connect you with a human agent.";
    mockCreate.mockResolvedValue(reply(generatedCandidateResponse, 33));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_single_1",
          handoffMessage,
        };
      }
      if ("query" in args && "response" in args) {
        return "ai_response_handoff_1";
      }
      if ("senderId" in args && "content" in args) {
        throw new Error("Unexpected AI message persistence before handoff");
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Who should I vote for?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.messageId).toBe("handoff_message_single_1");
    expect(result.response).toBe(handoffMessage);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "Who should I vote for?",
        response: handoffMessage,
        generatedCandidateResponse,
        generatedCandidateSources: [],
        generatedCandidateConfidence: expect.any(Number),
        messageId: "handoff_message_single_1",
        handedOff: true,
      })
    );
    expect(runMutation).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        senderId: "ai-agent",
      })
    );
  });

  it("does not hand off when a resolved answer includes an optional human escalation offer", async () => {
    mockCreate.mockResolvedValue(reply("answel includes inbox, tickets, outbound campaigns, tours, and reporting. If you want, I can connect you with a human agent for deeper guidance.", 48));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("senderId" in args && "content" in args) {
        return "ai_message_no_handoff_1";
      }
      if ("query" in args && "response" in args) {
        return "ai_response_no_handoff_1";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "what features does answel have",
      }
    );

    expect(result.handoff).toBe(false);
    expect(result.messageId).toBe("ai_message_no_handoff_1");
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "what features does answel have",
        handedOff: false,
      })
    );
    expect(runMutation).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reason: expect.any(String),
      })
    );
  });

  it("persists a handoff message when generation fails", async () => {
    mockCreate.mockRejectedValue(new Error("gateway timeout"));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("code" in args) {
        return "diagnostic_record_id";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      if ("query" in args && "response" in args) {
        return "ai_response_generation_failed_1";
      }
      if ("senderId" in args && "content" in args) {
        return "fallback_message_1";
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "How do I get started?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("AI generation failed");
    expect(result.messageId).toBe("handoff_message_1");
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        workspaceId: "workspace_1",
        code: "GENERATION_FAILED",
      })
    );
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "How do I get started?",
        response: "Routing you to a human agent.",
        handedOff: true,
        handoffReason: "AI generation failed",
      })
    );
  });

  it("falls back to a persisted bot message if handoff fails after generation error", async () => {
    mockCreate.mockRejectedValue(new Error("provider unavailable"));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("code" in args) {
        return "diagnostic_record_id";
      }
      if ("reason" in args) {
        throw new Error("handoff unavailable");
      }
      if ("query" in args && "response" in args) {
        return "ai_response_fallback_1";
      }
      if ("senderId" in args && "content" in args) {
        return "fallback_message_1";
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "Need help",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.messageId).toBe("fallback_message_1");
    expect(result.response).toMatch(/having trouble processing your request/i);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "Need help",
        response: expect.stringMatching(/having trouble processing your request/i),
        handedOff: true,
        handoffReason: "AI generation failed",
      })
    );
  });

  it("treats empty model output as a generation failure and hands off", async () => {
    mockCreate
      .mockResolvedValueOnce(reply("   \n", 24))
      .mockResolvedValueOnce(reply("\n", 30));

    const runQuery = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if ("query" in args) {
        return [
          {
            type: "article",
            id: "article_1",
            title: "Getting Started",
            content: "Step one...",
            relevanceScore: 8,
          },
        ];
      }
      if ("workspaceId" in args && "conversationId" in args === false) {
        return {
          enabled: true,
          model: "anthropic/claude-haiku-5-5",
          confidenceThreshold: 0.2,
          knowledgeSources: ["articles"],
          personality: null,
        };
      }
      return {
        conversationId: "conversation_1",
        workspaceId: "workspace_1",
        visitorId: "visitor_1",
      };
    });

    const runMutation = vi.fn(async (_reference: unknown, args: Record<string, unknown>) => {
      if (Object.keys(args).length === 1 && "workspaceId" in args) {
        return "cleared";
      }
      if ("code" in args) {
        return "diagnostic_record_id";
      }
      if ("reason" in args) {
        return {
          messageId: "handoff_message_empty_1",
          handoffMessage: "Routing you to a human agent.",
        };
      }
      if ("query" in args && "response" in args) {
        return "ai_response_empty_1";
      }
      if ("senderId" in args && "content" in args) {
        return "fallback_message_1";
      }
      throw new Error(`Unexpected mutation args: ${JSON.stringify(args)}`);
    });

    const result = await generateResponse._handler(
      {
        runQuery,
        runMutation,
      } as any,
      {
        workspaceId: "workspace_1" as any,
        conversationId: "conversation_1" as any,
        query: "How do I get started?",
      }
    );

    expect(result.handoff).toBe(true);
    expect(result.handoffReason).toBe("AI returned an empty response");
    expect(result.messageId).toBe("handoff_message_empty_1");
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        workspaceId: "workspace_1",
        code: "EMPTY_GENERATION_RESPONSE",
        message: expect.stringContaining("generationMetadata="),
      })
    );
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: "How do I get started?",
        response: "Routing you to a human agent.",
        handedOff: true,
        handoffReason: "AI returned an empty response",
      })
    );
  });

  it("rejects action execution when conversation workspace does not match request workspace", async () => {
    const runQuery = vi.fn(async (_reference: unknown, _args: Record<string, unknown>) => ({
      conversationId: "conversation_1",
      workspaceId: "workspace_other",
      visitorId: "visitor_1",
    }));

    const runMutation = vi.fn();

    await expect(
      generateResponseHandler._handler(
        {
          runQuery,
          runMutation,
        } as any,
        {
          workspaceId: "workspace_1" as any,
          conversationId: "conversation_1" as any,
          query: "Need help",
        }
      )
    ).rejects.toThrow("Conversation does not belong to workspace");
    expect(runMutation).not.toHaveBeenCalled();
  });
});
