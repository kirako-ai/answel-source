import { describe, expect, it } from "vitest";
import { getConversationPreviewText, getMessageTextView } from "../messageTranslation";

const translation = { text: "Hello", sourceLanguage: "de", targetLanguage: "en" };

describe("message translation", () => {
  it("shows a visitor message translated, with the original a tap away", () => {
    const message = { content: "Hallo", senderType: "visitor", translation };
    expect(getMessageTextView(message, false)).toEqual({
      text: "Hello",
      toggleLabel: "Translated from DE · Show original",
    });
    expect(getMessageTextView(message, true)).toEqual({
      text: "Hallo",
      toggleLabel: "Show translation",
    });
  });

  it("shows a team reply as written, with the sent version a tap away", () => {
    const message = {
      content: "Hello",
      senderType: "agent",
      translation: { text: "Hallo", sourceLanguage: "en", targetLanguage: "de" },
    };
    expect(getMessageTextView(message, false)).toEqual({
      text: "Hello",
      toggleLabel: "Sent in DE · Show sent version",
    });
    expect(getMessageTextView(message, true)).toEqual({
      text: "Hallo",
      toggleLabel: "Show what you wrote",
    });
  });

  it("shows an AI answer translated, with the original a tap away (#310)", () => {
    const message = {
      content: "Die Sendungsverfolgung finden Sie unter Bestellungen.",
      senderType: "bot",
      translation: {
        text: "You can find tracking under Orders.",
        sourceLanguage: "de",
        targetLanguage: "en",
      },
    };
    expect(getMessageTextView(message, false)).toEqual({
      text: "You can find tracking under Orders.",
      toggleLabel: "Translated from DE · Show original",
    });
    expect(getMessageTextView(message, true)).toEqual({
      text: "Die Sendungsverfolgung finden Sie unter Bestellungen.",
      toggleLabel: "Show translation",
    });
  });

  it("has no toggle without a translation", () => {
    expect(getMessageTextView({ content: "Hi", senderType: "visitor" }, true)).toEqual({
      text: "Hi",
      toggleLabel: null,
    });
    expect(getMessageTextView({ content: "Hallo", senderType: "bot" }, false)).toEqual({
      text: "Hallo",
      toggleLabel: null,
    });
    expect(
      getMessageTextView({ content: "Hi", senderType: "agent", translationStatus: "failed" }, false)
    ).toEqual({ text: "Hi", toggleLabel: null });
    expect(
      getMessageTextView({ content: "Connecting you now.", senderType: "bot", translationStatus: "pending" }, false)
    ).toEqual({ text: "Connecting you now.", toggleLabel: null });
  });

  it("previews the translation of visitor and AI messages only", () => {
    expect(
      getConversationPreviewText({ content: "Hallo", senderType: "visitor", translation })
    ).toBe("Hello");
    expect(
      getConversationPreviewText({ content: "Hallo", senderType: "bot", translation })
    ).toBe("Hello");
    expect(
      getConversationPreviewText({ content: "Hello", senderType: "agent", translation })
    ).toBe("Hello");
    expect(getConversationPreviewText({ content: "Hallo", senderType: "visitor" })).toBe("Hallo");
    expect(getConversationPreviewText({ content: "Hallo", senderType: "bot" })).toBe("Hallo");
  });
});
