import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InboxMessageText, inboxPreviewText } from "./InboxMessageText";

const AI_FR = "Le suivi se trouve dans **Compte > Commandes**.\n\n*Source : Suivre ma commande*";
const AI_EN = "Tracking is in **Account > Orders**.\n\n*Source: How to track my order*";

describe("InboxMessageText, answers of the AI agent (#305)", () => {
  it("shows the Markdown of an AI answer formatted, without its asterisks", () => {
    render(
      <InboxMessageText message={{ _id: "m1", senderType: "bot", content: AI_FR }} />
    );

    const text = screen.getByTestId("message-text-m1");
    expect(text.querySelector("strong")?.textContent).toBe("Compte > Commandes");
    expect(text.querySelector("em")?.textContent).toBe("Source : Suivre ma commande");
    expect(text.textContent).not.toContain("*");
  });

  it("does not run scripts, load images or keep handlers from an AI answer", () => {
    render(
      <InboxMessageText
        message={{
          _id: "m2",
          senderType: "bot",
          content: '<img src="https://evil.example/x.png" onerror="alert(1)"> <script>alert(1)</script>ok',
        }}
      />
    );

    const text = screen.getByTestId("message-text-m2");
    expect(text.querySelector("script")).toBeNull();
    expect(text.querySelector("img")).toBeNull();
    expect(text.textContent).toContain("ok");
  });

  it("shows the translation for the team, the original a click away, like a visitor message", () => {
    render(
      <InboxMessageText
        message={{
          _id: "m3",
          senderType: "bot",
          content: AI_FR,
          translation: { text: AI_EN, sourceLanguage: "fr", targetLanguage: "en" },
        }}
      />
    );

    expect(screen.getByTestId("message-text-m3").textContent).toContain("Tracking is in");
    const toggle = screen.getByTestId("message-translation-toggle-m3");
    expect(toggle).toHaveTextContent("Translated from FR · Show original");

    fireEvent.click(toggle);

    expect(screen.getByTestId("message-text-m3").textContent).toContain("Le suivi se trouve");
    expect(toggle).toHaveTextContent("Show translation");
  });

  it("keeps a team reply as plain text, with the version sent one click away", () => {
    render(
      <InboxMessageText
        message={{
          _id: "m4",
          senderType: "agent",
          content: "We refund *today*.",
          translation: { text: "Nous remboursons aujourd'hui.", sourceLanguage: "en", targetLanguage: "fr" },
        }}
      />
    );

    expect(screen.getByTestId("message-text-m4").textContent).toBe("We refund *today*.");
    expect(screen.getByTestId("message-translation-toggle-m4")).toHaveTextContent(
      "Sent in FR · Show sent version"
    );
  });

  it("previews the translation of an AI answer in the list", () => {
    expect(
      inboxPreviewText({
        content: AI_FR,
        senderType: "bot",
        translation: { text: AI_EN },
      })
    ).toBe("Tracking is in Account > Orders. Source: How to track my order");
    expect(inboxPreviewText({ content: "Hi", senderType: "agent", translation: { text: "Salut" } })).toBe(
      "Hi"
    );
  });

  it("strips Markdown syntax from previews", () => {
    const preview = (content: string) => inboxPreviewText({ content });
    expect(preview("Open **Knowledge → Collections** now")).toBe("Open Knowledge → Collections now");
    expect(preview("Go to `https://answel.com/docs`")).toBe("Go to https://answel.com/docs");
    expect(preview("See [the guide](https://answel.com/g) and __this__")).toBe(
      "See the guide and this"
    );
    expect(preview("# Title\n> quoted *text* and _more_")).toBe("Title quoted text and more");
    expect(preview("keep snake_case_names and 2 * 3")).toBe("keep snake_case_names and 2 * 3");
  });
});
