import { describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", () => ({ default: class {} }));
vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => ({ embedding: () => ({}) })),
}));

import { calculateConfidence, shouldHandoff } from "../convex/aiAgentActions";

/** Hand-off to a human in the four widget languages (#302). */

const ANSWER = "Open Account > Orders and click the order to see the tracking number.";
const CONFIDENT = 0.8;
const THRESHOLD = 0.6;

describe("AI agent hand-off in every widget language", () => {
  it.each([
    "I want to talk to a human agent please",
    "Je veux parler à un humain s'il vous plaît",
    "Puis-je parler à quelqu’un ?",
    "Quiero hablar con una persona",
    "Ich möchte mit einem Menschen sprechen",
  ])("hands off when the visitor asks for a person: %s", (query) => {
    expect(shouldHandoff(ANSWER, CONFIDENT, THRESHOLD, query)).toEqual({
      handoff: true,
      reason: "Customer requested human agent",
    });
  });

  it.each([
    "I want a refund for my last order",
    "Je veux être remboursé de ma dernière commande",
    "Comment résilier mon abonnement ?",
    "Je veux supprimer mon compte",
    "Quiero un reembolso",
    "Ich möchte eine Rückerstattung",
    "Ich will mein Konto löschen",
  ])("hands off a sensitive topic: %s", (query) => {
    expect(shouldHandoff(ANSWER, CONFIDENT, THRESHOLD, query)).toEqual({
      handoff: true,
      reason: "Sensitive topic detected",
    });
  });

  it.each(["Question de facturation", "Tengo una pregunta de facturación", "Frage zur Abrechnung"])(
    "treats billing as sensitive for a customer, not for a prospect: %s",
    (query) => {
      expect(shouldHandoff(ANSWER, CONFIDENT, THRESHOLD, query).handoff).toBe(true);
      expect(shouldHandoff(ANSWER, CONFIDENT, THRESHOLD, query, true).handoff).toBe(false);
    }
  );

  it.each([
    "I don't have enough information to answer that question. Let me connect you with a human agent.",
    "Je n’ai pas d’informations sur ce sujet. Je vous mets en relation avec un agent humain.",
    "No tengo información sobre eso. Voy a ponerte en contacto con un agente humano.",
    "Ich habe keine Informationen dazu. Ich verbinde Sie mit einem menschlichen Kollegen.",
  ])("hands off when the answer says it cannot help and offers a person: %s", (response) => {
    expect(shouldHandoff(response, CONFIDENT, THRESHOLD, "Quel est le code ?")).toEqual({
      handoff: true,
      reason: "AI indicated handoff needed",
    });
  });

  it("keeps a plain answer with the AI", () => {
    expect(shouldHandoff(ANSWER, CONFIDENT, THRESHOLD, "Comment suivre ma commande ?")).toEqual({
      handoff: false,
      reason: null,
    });
  });

  it.each([
    "I'm not sure about that.",
    "Je ne sais pas répondre à cette question.",
    "No estoy seguro.",
    "Ich weiß es nicht.",
  ])("lowers the confidence of an uncertain answer: %s", (response) => {
    const knowledge = [{ relevanceScore: 80 }];
    expect(calculateConfidence(response, knowledge, "")).toBeCloseTo(0.6);
    expect(calculateConfidence(ANSWER, knowledge, "")).toBeCloseTo(0.8);
  });
});
