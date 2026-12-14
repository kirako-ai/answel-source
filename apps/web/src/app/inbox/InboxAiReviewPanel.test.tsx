import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { InboxAiReviewPanel } from "./InboxAiReviewPanel";
import type { InboxAiResponse } from "./inboxRenderTypes";

function messageId(value: string): Id<"messages"> {
  return value as Id<"messages">;
}

function responseId(value: string): Id<"aiResponses"> {
  return value as Id<"aiResponses">;
}

describe("InboxAiReviewPanel", () => {
  it("renders a clean Claude label without exposing raw model slugs or external providers", () => {
    const response: InboxAiResponse = {
      _id: responseId("response_1"),
      createdAt: Date.now(),
      query: "How do I reset my password?",
      response: "Go to Settings > Security > Reset Password.",
      confidence: 0.82,
      model: "anthropic/claude-haiku-5-5",
      provider: "openai",
      handedOff: false,
      messageId: messageId("message_1"),
      sources: [],
      deliveredResponseContext: null,
      generatedResponseContext: null,
    };

    render(
      <InboxAiReviewPanel
        aiResponses={[response]}
        orderedAiResponses={[response]}
        selectedConversation={null}
        onOpenArticle={vi.fn()}
        onJumpToMessage={vi.fn()}
        getHandoffReasonLabel={(reason) => reason ?? "No reason"}
      />
    );

    expect(screen.getByTestId("inbox-ai-review-model-response_1")).toHaveTextContent("Claude");
    expect(screen.queryByText(/anthropic|haiku|openai/i)).not.toBeInTheDocument();
  });
});
