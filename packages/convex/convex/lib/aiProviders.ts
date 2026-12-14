import Anthropic from "@anthropic-ai/sdk";
import { createOpenAI } from "@ai-sdk/openai";

// answel supplies the AI keys: one Anthropic key for generated replies,
// one OpenAI key for embeddings (Anthropic has no embedding model).
export const AI_RESPONSE_PROVIDER = "anthropic";
export const AI_RESPONSE_MODEL = "claude-haiku-5-5";

function readEnvKey(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

export function getAnthropicApiKey(): string | undefined {
  return readEnvKey("ANTHROPIC_API_KEY");
}

export function getOpenAIApiKey(): string | undefined {
  return readEnvKey("OPENAI_API_KEY");
}

export function createAnthropicClient(): Anthropic {
  const apiKey = getAnthropicApiKey();
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY environment variable is not set");
  }
  return new Anthropic({ apiKey });
}

export function createEmbeddingClient() {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY environment variable is not set");
  }
  return createOpenAI({ apiKey });
}
