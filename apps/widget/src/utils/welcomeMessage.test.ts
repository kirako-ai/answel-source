import { describe, expect, it } from "vitest";
import { getDefaultPublicMessengerSettings, WIDGET_LANGUAGES } from "@answel/types";
import { createTranslator } from "../i18n";
import { getDisplayedWelcomeMessage, preventOrphanPunctuation } from "./welcomeMessage";

describe("welcomeMessage punctuation (#449)", () => {
  const defaultWelcome = getDefaultPublicMessengerSettings().welcomeMessage;

  it("never leaves a breaking space before ? or ! in the default welcome text of any language", () => {
    for (const language of WIDGET_LANGUAGES) {
      const text = getDisplayedWelcomeMessage(defaultWelcome, createTranslator(language));
      expect(text, language).not.toMatch(/[ \t][?!]/);
    }

    const french = getDisplayedWelcomeMessage(defaultWelcome, createTranslator("fr"));
    expect(french).toBe("Bonjour\u00A0! Comment pouvons-nous vous aider\u00A0?");
  });

  it("binds closing punctuation in custom welcome messages without altering other languages", () => {
    expect(
      getDisplayedWelcomeMessage("Une question ? Ecrivez-nous !", createTranslator("fr"))
    ).toBe("Une question\u00A0? Ecrivez-nous\u00A0!");

    expect(
      getDisplayedWelcomeMessage("Need help? Ask us anything!", createTranslator("en"))
    ).toBe("Need help? Ask us anything!");
  });

  it("replaces breaking spaces before double punctuation with a non-breaking space", () => {
    expect(preventOrphanPunctuation("Bonjour : comment aider ?")).toBe(
      "Bonjour\u00A0: comment aider\u00A0?"
    );
  });
});
