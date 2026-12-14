import { describe, expect, it } from "vitest";
import {
  ticketCommentTextForVisitor,
  ticketResolvedNotificationBody,
  ticketResolvedNotificationTitle,
  ticketSubjectForVisitor,
  ticketUpdateNotificationTitle,
} from "@answel/types";
import { ticketLanguageFromSettings } from "../src/i18n/ticketLanguage";

const enabled = { supportedLanguages: ["en", "fr", "es", "de"], defaultLanguage: "en" };

describe("ticket texts in the visitor's language", () => {
  it("words the default subject and the resolution like the widget", () => {
    const language = ticketLanguageFromSettings(enabled, ["fr-CA", "en"]);
    expect(language).toBe("fr");
    expect(
      ticketSubjectForVisitor(
        { subject: "Ticket from conversation", defaultSubject: true },
        language
      )
    ).toBe("Ticket issu de la conversation");
    expect(
      ticketCommentTextForVisitor(
        { content: "Remboursement envoyé.", systemEvent: "resolved" },
        language
      )
    ).toBe("Ticket résolu : Remboursement envoyé.");
    expect(ticketUpdateNotificationTitle(language)).toBe("Mise à jour du ticket");
    expect(ticketResolvedNotificationTitle(language)).toBe("Ticket résolu");
    expect(ticketResolvedNotificationBody(language, "Ticket issu de la conversation")).toBe(
      "Votre ticket « Ticket issu de la conversation » a été résolu."
    );
  });

  it("keeps a subject someone wrote, in every widget language", () => {
    for (const language of ["en", "fr", "es", "de"] as const) {
      expect(ticketSubjectForVisitor({ subject: "Rechnung März" }, language)).toBe("Rechnung März");
    }
    expect(
      ticketCommentTextForVisitor({ content: "We refunded you.", systemEvent: "resolved" }, "es")
    ).toBe("Ticket resuelto: We refunded you.");
    expect(
      ticketCommentTextForVisitor({ content: "We refunded you.", systemEvent: "resolved" }, "de")
    ).toBe("Ticket gelöst: We refunded you.");
  });

  it("falls back to the workspace default, then English", () => {
    expect(
      ticketLanguageFromSettings({ supportedLanguages: ["en", "de"], defaultLanguage: "de" }, [
        "fr-FR",
      ])
    ).toBe("de");
    expect(
      ticketLanguageFromSettings({ supportedLanguages: ["en"], defaultLanguage: "en" }, ["fr-FR"])
    ).toBe("en");
    expect(
      ticketSubjectForVisitor({ subject: "Ticket from conversation", defaultSubject: true }, "en")
    ).toBe("Ticket from conversation");
    expect(ticketResolvedNotificationBody("en", "Billing")).toBe(
      'Your ticket "Billing" was resolved.'
    );
  });
});
