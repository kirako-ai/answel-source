import { describe, expect, it } from "vitest";
import { buildTicketDraftFromConversation } from "./inboxTicketDraft";

describe("buildTicketDraftFromConversation", () => {
  it("uses the conversation subject when present and formats messages as context", () => {
    const draft = buildTicketDraftFromConversation(
      { subject: "Invoice #42 question" },
      [
        { senderType: "visitor", content: "Hi, I have a billing question." },
        { senderType: "agent", content: "Sure, let me check that for you." },
      ]
    );

    expect(draft.subject).toBe("Invoice #42 question");
    expect(draft.description).toBe(
      "Customer: Hi, I have a billing question.\n\nAgent: Sure, let me check that for you."
    );
  });

  it("derives the subject from the first non-empty visitor message line", () => {
    const draft = buildTicketDraftFromConversation(
      {},
      [
        { senderType: "bot", content: "Welcome! How can we help?" },
        { senderType: "visitor", content: "\n  Export fails with 500  \nSecond line details" },
      ]
    );

    expect(draft.subject).toBe("Export fails with 500");
    expect(draft.description).toContain("Assistant: Welcome! How can we help?");
    expect(draft.description).toContain("Customer: Export fails with 500");
  });

  it("skips pending outgoing translations and truncates long subjects", () => {
    const longLine = "A".repeat(100);
    const draft = buildTicketDraftFromConversation(
      null,
      [
        { senderType: "visitor", content: longLine },
        { senderType: "agent", content: "Draft reply", translationStatus: "pending" },
      ]
    );

    expect(draft.subject.length).toBe(80);
    expect(draft.subject.endsWith("...")).toBe(true);
    expect(draft.description).not.toContain("Draft reply");
  });

  it("returns empty fields when there are no messages", () => {
    expect(buildTicketDraftFromConversation(null, [])).toEqual({
      subject: "",
      description: "",
    });
  });
});
