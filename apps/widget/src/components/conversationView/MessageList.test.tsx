import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConversationMessageList } from "./MessageList";

describe("ConversationMessageList attachments", () => {
  it("renders disabled attachment rows when signed URLs are unavailable", () => {
    render(
      <ConversationMessageList
        messages={[
          {
            _id: "message-1",
            _creationTime: Date.now(),
            senderType: "agent",
            senderId: "agent-1",
            senderName: "Support",
            content: "",
            attachments: [
              {
                _id: "attachment-1",
                fileName: "missing-url.txt",
                mimeType: "text/plain",
                size: 1024,
              },
            ],
          },
        ]}
        aiSettingsEnabled={false}
        isAiMessage={() => false}
        getAiResponseData={() => undefined}
        aiResponseFeedback={{}}
        onAiFeedback={vi.fn()}
        onSelectArticle={vi.fn()}
        showWaitingForHumanSupport={false}
        isAiTyping={false}
        renderedMessages={new Map()}
        messagesEndRef={createRef<HTMLDivElement>()}
      />
    );

    expect(screen.getByText("missing-url.txt")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /missing-url\.txt/i })).not.toBeInTheDocument();
    expect(screen.getByText("missing-url.txt").closest("[aria-disabled='true']")).toBeTruthy();
  });
});

describe("ConversationMessageList AI answers and handoff messages (#304)", () => {
  function renderAiMessage(aiData: {
    handedOff: boolean;
    sources: Array<{ type: string; id: string; title: string }>;
  }) {
    render(
      <ConversationMessageList
        messages={[
          {
            _id: "message-ai",
            _creationTime: Date.now(),
            senderType: "bot",
            senderId: "ai-agent",
            content: "Hello",
          },
        ]}
        aiSettingsEnabled
        isAiMessage={() => true}
        getAiResponseData={() => ({ _id: "response-1", messageId: "message-ai", ...aiData })}
        aiResponseFeedback={{}}
        onAiFeedback={vi.fn()}
        onSelectArticle={vi.fn()}
        showWaitingForHumanSupport={false}
        isAiTyping={false}
        renderedMessages={new Map([["message-ai", "Hello"]])}
        messagesEndRef={createRef<HTMLDivElement>()}
      />
    );
  }

  it("asks whether an answer of the AI helped, under its sources", () => {
    renderAiMessage({
      handedOff: false,
      sources: [{ type: "article", id: "a1", title: "Orders" }],
    });

    expect(screen.getByText("Was this helpful?")).toBeInTheDocument();
    expect(screen.getByText("Orders")).toBeInTheDocument();
  });

  it("has no rating under a handoff message", () => {
    renderAiMessage({ handedOff: true, sources: [] });

    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.queryByText("Was this helpful?")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Helpful")).not.toBeInTheDocument();
  });
});

describe("ConversationMessageList live announcements (#533)", () => {
  it("announces incoming messages, typing indicator and waiting status politely", () => {
    render(
      <ConversationMessageList
        messages={[]}
        aiSettingsEnabled={false}
        isAiMessage={() => false}
        getAiResponseData={() => undefined}
        aiResponseFeedback={{}}
        onAiFeedback={vi.fn()}
        onSelectArticle={vi.fn()}
        showWaitingForHumanSupport
        isAiTyping
        renderedMessages={new Map()}
        messagesEndRef={createRef<HTMLDivElement>()}
      />
    );

    const list = screen.getByTestId("widget-message-list");
    expect(list).toHaveAttribute("role", "log");
    expect(list).toHaveAttribute("aria-live", "polite");
    expect(list).toHaveAttribute("aria-relevant", "additions");

    const waitingDivider = screen.getByTestId("widget-waiting-human-divider");
    expect(waitingDivider).toHaveAttribute("role", "status");
    expect(waitingDivider).toHaveAttribute("aria-live", "polite");

    const typingStatus = screen.getByText("Typing...").closest("[role='status']");
    expect(typingStatus).toHaveAttribute("aria-live", "polite");
    expect(typingStatus).toHaveAttribute("aria-atomic", "true");
  });
});
