import { describe, expect, it } from "vitest";
import {
  answerIsUncertain,
  answerOffersHumanInsteadOfAnswering,
  isExplicitHumanRequest,
  isSensitiveTopic,
} from "../convex/lib/humanRequest";

/** Explicit request for a human, in the widget languages (#289). */
describe("isExplicitHumanRequest", () => {
  const requests: Record<string, string[]> = {
    en: [
      "I want to talk to a human",
      "talk to human",
      "Can I speak with a real person please?",
      "speak to agent",
      "Connect me to an agent",
      "Please transfer me to a human agent",
      "I need someone to help me, can I talk to somebody?",
      "Customer service please",
    ],
    fr: [
      "Je veux parler à un humain",
      "Je voudrais parler à quelqu'un",
      "Pouvez-vous me mettre en relation avec un conseiller ?",
      "Passez-moi une vraie personne",
      "Je souhaite échanger avec un agent humain",
      "Je veux joindre le service client",
      "J'aimerais contacter une personne de l'équipe",
    ],
    es: [
      "Quiero hablar con un humano",
      "¿Puedo hablar con una persona real?",
      "Necesito hablar con alguien del equipo",
      "Pásame con un agente humano",
      "Quiero contactar con atención al cliente",
      "Ponme en contacto con un asesor",
    ],
    de: [
      "Ich möchte mit einem Menschen sprechen",
      "Kann ich mit einem Mitarbeiter sprechen?",
      "Bitte verbinden Sie mich mit einem echten Menschen",
      "Ich brauche einen Berater",
      "Ich will mit jemandem vom Support reden",
      "Leiten Sie mich an einen Mitarbeiter weiter",
      "Kundenservice bitte",
    ],
  };

  for (const [language, messages] of Object.entries(requests)) {
    for (const message of messages) {
      it(`recognizes a ${language} request: ${message}`, () => {
        expect(isExplicitHumanRequest(message)).toBe(true);
      });
    }
  }

  const notRequests = [
    "How does your AI agent answer customers?",
    "Can I talk to an AI agent before buying?",
    "How many employees can use the inbox?",
    "What is your pricing for a team of 3?",
    "Je cherche un agent IA pour mon entreprise",
    "Quiero un agente de IA para mi tienda",
    "Wie funktioniert die Integration mit einem Mitarbeiter-Verzeichnis?",
    "Wie viele Mitarbeiter kann ich einladen?",
    "Comment fonctionne la personnalisation du widget ?",
    "",
  ];
  for (const message of notRequests) {
    it(`ignores: ${message || "(empty)"}`, () => {
      expect(isExplicitHumanRequest(message)).toBe(false);
    });
  }
});

/** Sensitive topics and the AI's "I don't know" answer, in the widget languages (#294, #302). */
describe("isSensitiveTopic", () => {
  const sensitive = [
    "I want a refund for my last order",
    "I want to delete my account",
    "This is a complaint",
    "Je veux être remboursé de ma dernière commande",
    "Comment résilier mon abonnement ?",
    "Je veux supprimer mon compte",
    "J'ai une réclamation",
    "Je vais contacter mon avocat",
    "Quiero un reembolso",
    "Quiero eliminar mi cuenta",
    "Tengo una queja",
    "Ich möchte eine Rückerstattung",
    "Ich will mein Konto löschen",
    "Ich habe eine Beschwerde",
    "Ich rufe meinen Anwalt an",
  ];
  for (const message of sensitive) {
    it(`flags: ${message}`, () => {
      expect(isSensitiveTopic(message)).toBe(true);
      expect(isSensitiveTopic(message, true)).toBe(true);
    });
  }

  const billing = [
    "Question de facturation",
    "Tengo una pregunta de facturación",
    "Frage zur Abrechnung",
    "billing question",
  ];
  for (const message of billing) {
    it(`billing is sensitive for a customer only: ${message}`, () => {
      expect(isSensitiveTopic(message)).toBe(true);
      expect(isSensitiveTopic(message, true)).toBe(false);
    });
  }

  const ordinary = [
    "How do I track my order?",
    "Comment suivre ma commande ?",
    "Wie lade ich Mitarbeiter ein?",
    "¿Cómo configuro el widget?",
    "This is illegal in my country",
    "",
  ];
  for (const message of ordinary) {
    it(`ignores: ${message || "(empty)"}`, () => {
      expect(isSensitiveTopic(message)).toBe(false);
    });
  }
});

describe("AI answer detection", () => {
  const handoffAnswers = [
    "I don't have enough information to answer that question. Let me connect you with a human agent.",
    "Je n'ai pas d'informations sur ce sujet. Je vous mets en relation avec un agent humain.",
    "Je ne sais pas. Je vous mets en relation avec un membre de l'équipe.",
    "No tengo información sobre eso. Voy a ponerte en contacto con un agente humano.",
    "Ich habe keine Informationen dazu. Ich verbinde Sie mit einem menschlichen Kollegen.",
    "Ich weiß es nicht. Ich verbinde Sie mit einem Mitarbeiter.",
  ];
  for (const response of handoffAnswers) {
    it(`offers a person instead of answering: ${response}`, () => {
      expect(answerOffersHumanInsteadOfAnswering(response)).toBe(true);
    });
  }

  const keepAnswers = [
    "Open Account > Orders and click the order to see the tracking number.",
    "Our human agents answer from 9am to 6pm.",
    "Ouvrez Compte > Commandes. Un agent humain peut aussi vous aider si besoin.",
    "No lo sentimos mucho, pero el pedido sale hoy.",
  ];
  for (const response of keepAnswers) {
    it(`keeps a normal answer: ${response}`, () => {
      expect(answerOffersHumanInsteadOfAnswering(response)).toBe(false);
    });
  }

  it("detects uncertainty in every language", () => {
    for (const response of [
      "I'm not sure about that.",
      "Je ne sais pas répondre à cette question.",
      "No estoy seguro.",
      "Ich weiß es nicht.",
    ]) {
      expect(answerIsUncertain(response)).toBe(true);
    }
    expect(answerIsUncertain("Ouvrez Compte > Commandes.")).toBe(false);
  });
});
