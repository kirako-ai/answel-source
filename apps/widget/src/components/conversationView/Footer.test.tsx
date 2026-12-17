import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { ConversationFooter } from "./Footer";
import { ConversationResolvedStatus } from "./ResolvedStatus";

describe("ConversationFooter", () => {
  it("keeps the composer controls together when pending attachments are present", () => {
    const { container } = render(
      <ConversationFooter
        isConversationResolved={false}
        automationSettings={undefined}
        showEmailCapture={false}
        emailInput=""
        onEmailInputChange={vi.fn()}
        onEmailSubmit={vi.fn()}
        onEmailDismiss={vi.fn()}
        officeHoursStatus={undefined}
        commonIssueButtons={[]}
        hasMessages
        onSelectArticle={vi.fn()}
        onApplyConversationStarter={vi.fn()}
        showArticleSuggestions={false}
        articleSuggestions={[]}
        onSelectSuggestionArticle={vi.fn()}
        inputValue=""
        composerError={null}
        pendingAttachments={[
          {
            attachmentId: "attachment-1" as Id<"supportAttachments">,
            fileName: "screenshot-one.png",
            mimeType: "image/png",
            size: 1024,
            status: "staged",
          },
          {
            attachmentId: "attachment-2" as Id<"supportAttachments">,
            fileName: "screenshot-two.png",
            mimeType: "image/png",
            size: 2048,
            status: "staged",
          },
        ]}
        isUploadingAttachments={false}
        onInputChange={vi.fn()}
        onInputKeyDown={vi.fn()}
        onSendMessage={vi.fn()}
        onUploadAttachments={vi.fn()}
        onRemovePendingAttachment={vi.fn()}
      />
    );

    const composerRow = container.querySelector(".answel-composer-row");
    const pendingList = container.querySelector(".answel-pending-attachments");
    const attachButton = screen.getByLabelText("Attach files");
    const messageInput = screen.getByTestId("widget-message-input");
    const sendButton = screen.getByTestId("widget-send-button");
    const attachmentName = screen.getByText("screenshot-one.png");

    expect(composerRow).toBeTruthy();
    expect(pendingList).toBeTruthy();
    expect(composerRow).toContainElement(attachButton);
    expect(composerRow).toContainElement(messageInput);
    expect(composerRow).toContainElement(sendButton);
    expect(composerRow).not.toContainElement(attachmentName);
    expect(pendingList).toContainElement(attachmentName);
  });

  it("shows no rating-disabled setting message on a resolved conversation when Ask for Rating is off", () => {
    render(
      <ConversationResolvedStatus
        conversationId={"conversation-1" as Id<"conversations">}
        visitorId={"visitor-1" as Id<"visitors">}
        sessionToken={undefined}
        automationSettings={{
          suggestArticlesEnabled: false,
          collectEmailEnabled: false,
          showReplyTimeEnabled: false,
          askForRatingEnabled: false,
        }}
        csatEligibility={{ eligible: false, reason: "rating_disabled" }}
        csatPromptVisible={false}
        shouldEvaluateCsat={false}
        onDismissCsatPrompt={vi.fn()}
        onCsatSubmitted={vi.fn()}
      />
    );

    const status = screen.getByTestId("widget-conversation-status");
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Resolved");
    expect(status.querySelector(".answel-conversation-status-body")).toBeNull();
    expect(status).not.toHaveTextContent(/disabled/i);
  });

  it("offers a new conversation under a resolved one, without the composer", () => {
    const onNewConversation = vi.fn();
    render(
      <ConversationFooter
        isConversationResolved
        automationSettings={undefined}
        showEmailCapture={false}
        emailInput=""
        onEmailInputChange={vi.fn()}
        onEmailSubmit={vi.fn()}
        onEmailDismiss={vi.fn()}
        officeHoursStatus={undefined}
        commonIssueButtons={[]}
        hasMessages
        onSelectArticle={vi.fn()}
        onApplyConversationStarter={vi.fn()}
        showArticleSuggestions={false}
        articleSuggestions={[]}
        onSelectSuggestionArticle={vi.fn()}
        inputValue=""
        composerError={null}
        pendingAttachments={[]}
        isUploadingAttachments={false}
        onInputChange={vi.fn()}
        onInputKeyDown={vi.fn()}
        onSendMessage={vi.fn()}
        onUploadAttachments={vi.fn()}
        onRemovePendingAttachment={vi.fn()}
        onNewConversation={onNewConversation}
      />
    );

    expect(screen.queryByTestId("widget-message-input")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(onNewConversation).toHaveBeenCalledTimes(1);
  });

  it("writes on several lines in a textarea and forwards the keys to the view", () => {
    const onInputKeyDown = vi.fn();
    render(
      <ConversationFooter
        isConversationResolved={false}
        automationSettings={{ showReplyTimeEnabled: true }}
        showEmailCapture={false}
        emailInput=""
        onEmailInputChange={vi.fn()}
        onEmailSubmit={vi.fn()}
        onEmailDismiss={vi.fn()}
        officeHoursStatus={{ isOpen: false, offlineMessage: "Back on Monday." }}
        commonIssueButtons={[]}
        hasMessages
        onSelectArticle={vi.fn()}
        onApplyConversationStarter={vi.fn()}
        showArticleSuggestions={false}
        articleSuggestions={[]}
        onSelectSuggestionArticle={vi.fn()}
        inputValue={"Line one\nLine two"}
        composerError={null}
        pendingAttachments={[]}
        isUploadingAttachments={false}
        onInputChange={vi.fn()}
        onInputKeyDown={onInputKeyDown}
        onSendMessage={vi.fn()}
        onUploadAttachments={vi.fn()}
        onRemovePendingAttachment={vi.fn()}
      />
    );

    const input = screen.getByTestId("widget-message-input");
    expect(input.tagName).toBe("TEXTAREA");
    expect(input).toHaveValue("Line one\nLine two");
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(onInputKeyDown).toHaveBeenCalledTimes(1);
    const offlineNotice = screen.getByText("Back on Monday.").closest("[role='status']");
    expect(offlineNotice).toHaveAttribute("aria-live", "polite");
  });

  it("announces composer errors politely (#533)", () => {
    render(
      <ConversationFooter
        isConversationResolved={false}
        automationSettings={undefined}
        showEmailCapture={false}
        emailInput=""
        onEmailInputChange={vi.fn()}
        onEmailSubmit={vi.fn()}
        onEmailDismiss={vi.fn()}
        officeHoursStatus={undefined}
        commonIssueButtons={[]}
        hasMessages
        onSelectArticle={vi.fn()}
        onApplyConversationStarter={vi.fn()}
        showArticleSuggestions={false}
        articleSuggestions={[]}
        onSelectSuggestionArticle={vi.fn()}
        inputValue=""
        composerError="Failed to send message."
        pendingAttachments={[]}
        isUploadingAttachments={false}
        onInputChange={vi.fn()}
        onInputKeyDown={vi.fn()}
        onSendMessage={vi.fn()}
        onUploadAttachments={vi.fn()}
        onRemovePendingAttachment={vi.fn()}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Failed to send message.");
    expect(alert).toHaveAttribute("aria-live", "polite");
  });
});
