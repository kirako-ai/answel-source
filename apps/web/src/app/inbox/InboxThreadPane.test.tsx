import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { InboxThreadPane } from "./InboxThreadPane";
import type { InboxConversation, InboxKnowledgeItem, InboxSnippet } from "./inboxRenderTypes";

function conversationId(value: string): Id<"conversations"> {
  return value as Id<"conversations">;
}

function messageId(value: string): Id<"messages"> {
  return value as Id<"messages">;
}

function visitorId(value: string): Id<"visitors"> {
  return value as Id<"visitors">;
}

function buildProps(overrides?: Partial<React.ComponentProps<typeof InboxThreadPane>>) {
  const selectedConversation: InboxConversation = {
    _id: conversationId("conv-1"),
    createdAt: Date.now(),
    status: "open",
    visitorId: visitorId("visitor-1"),
    visitor: {
      name: "Alex",
      email: "alex@example.com",
    },
  };

  const recentContent: InboxKnowledgeItem[] = [
    {
      id: "article-1",
      type: "article",
      title: "Refund policy",
      content: "Use the public help article for refund policy details.",
      slug: "refund-policy",
    },
  ];

  const allSnippets: InboxSnippet[] = [
    {
      _id: "snippet-1" as Id<"snippets">,
      name: "Billing follow-up",
      content: "Thanks for the follow-up. Here is the billing update.",
      shortcut: "billing-followup",
    },
  ];

  const knowledgeResults: InboxKnowledgeItem[] = [
    {
      id: "article-2",
      type: "article",
      title: "Subscription cancellation",
      content: "Public cancellation instructions.",
      slug: "subscription-cancellation",
      snippet: "Public cancellation instructions.",
    },
    {
      id: "article-3",
      type: "internalArticle",
      title: "Refund exception handling",
      content: "Internal notes for refund exceptions.",
      snippet: "Internal notes for refund exceptions.",
      tags: ["refunds"],
    },
  ];

  return {
    isCompactViewport: false,
    selectedConversationId: selectedConversation._id,
    selectedConversation,
    messages: [
      {
        _id: messageId("message-1"),
        senderType: "visitor" as const,
        content: "Can I cancel my subscription?",
        createdAt: Date.now(),
      },
    ],
    workflowError: null,
    highlightedMessageId: null,
    inputValue: "",
    pendingAttachments: [],
    isSending: false,
    isUploadingAttachments: false,
    isResolving: false,
    isConvertingTicket: false,
    showKnowledgePicker: true,
    knowledgeSearch: "",
    allSnippets,
    knowledgeResults,
    recentContent,
    activeCompactPanel: null,
    aiReviewPanelOpen: false,
    suggestionsPanelOpen: false,
    isSidecarEnabled: false,
    suggestionsCount: 0,
    isSuggestionsCountLoading: false,
    canSaveDraftAsSnippet: true,
    canUpdateSnippetFromDraft: true,
    lastInsertedSnippetName: "Billing follow-up",
    replyInputRef: createRef<HTMLTextAreaElement>(),
    onBackToList: vi.fn(),
    onResolveConversation: vi.fn(),
    onConvertToTicket: vi.fn(),
    onOpenVisitorProfile: vi.fn(),
    onToggleAiReview: vi.fn(),
    onToggleSuggestions: vi.fn(),
    onInputChange: vi.fn(),
    onInputKeyDown: vi.fn(),
    onSendMessage: vi.fn(),
    onUploadAttachments: vi.fn(),
    onRemovePendingAttachment: vi.fn(),
    onToggleKnowledgePicker: vi.fn(),
    onKnowledgeSearchChange: vi.fn(),
    onCloseKnowledgePicker: vi.fn(),
    onInsertKnowledgeContent: vi.fn(),
    onSaveDraftAsSnippet: vi.fn(),
    onUpdateSnippetFromDraft: vi.fn(),
    getConversationIdentityLabel: () => "Alex",
    getHandoffReasonLabel: (reason) => reason ?? "fallback",
    onComposerModeChange: vi.fn(),
    onDeleteNote: vi.fn(),
    ...overrides,
  } satisfies React.ComponentProps<typeof InboxThreadPane>;
}

describe("InboxThreadPane", () => {
  it("shows recent content and snippet actions in the consolidated picker", () => {
    const props = buildProps();
    render(<InboxThreadPane {...props} />);

    expect(screen.getByText("Recently Used")).toBeInTheDocument();
    expect(screen.getByText("Snippets")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save snippet" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Update "Billing follow-up"/ })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Insert Link" }));
    expect(props.onInsertKnowledgeContent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "article-1", type: "article" }),
      "link"
    );
  });

  it("does not render inline snippet workflow controls in the composer", () => {
    const props = buildProps();
    render(<InboxThreadPane {...props} />);

    expect(screen.queryByRole("button", { name: "Save snippet" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Update "Billing follow-up"/ })
    ).not.toBeInTheDocument();

    expect(props.onSaveDraftAsSnippet).not.toHaveBeenCalled();
    expect(props.onUpdateSnippetFromDraft).not.toHaveBeenCalled();
  });

  it("inserts snippet content directly from the consolidated picker", () => {
    const props = buildProps();
    render(<InboxThreadPane {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Insert" }));

    expect(props.onInsertKnowledgeContent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "snippet-1", type: "snippet" })
    );
  });

  it("shows explicit link and content actions for search results", () => {
    const props = buildProps({
      knowledgeSearch: "refund",
    });
    render(<InboxThreadPane {...props} />);

    expect(screen.getByText("Search Results")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insert Link" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Insert Content" })).toHaveLength(2);
    expect(screen.queryByText("Recently Used")).not.toBeInTheDocument();
    expect(screen.queryByText("Snippets")).not.toBeInTheDocument();
  });

  it("routes internal article search results through content insertion only", () => {
    const props = buildProps({
      knowledgeSearch: "refund",
    });
    render(<InboxThreadPane {...props} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Insert Content" })[1]!);

    expect(props.onInsertKnowledgeContent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "article-3", type: "internalArticle" })
    );
  });

  it("renders message attachments and queued reply attachments", () => {
    const props = buildProps({
      inputValue: "",
      pendingAttachments: [
        {
          attachmentId: "support-attachment-1" as Id<"supportAttachments">,
          fileName: "error-screenshot.png",
          mimeType: "image/png",
          size: 2048,
          status: "staged",
        },
      ],
      messages: [
        {
          _id: messageId("message-attachment"),
          senderType: "visitor" as const,
          content: "",
          createdAt: Date.now(),
          attachments: [
            {
              _id: "attached-file-1",
              fileName: "browser-log.txt",
              mimeType: "text/plain",
              size: 1536,
              url: "https://example.com/browser-log.txt",
            },
          ],
        },
      ],
    });

    render(<InboxThreadPane {...props} />);

    expect(screen.getByText("browser-log.txt")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-pending-attachments")).toBeInTheDocument();
    expect(screen.getByText("error-screenshot.png")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-send-button")).toBeEnabled();

    fireEvent.click(screen.getByLabelText("Remove error-screenshot.png"));
    expect(props.onRemovePendingAttachment).toHaveBeenCalledWith(
      "support-attachment-1" as Id<"supportAttachments">
    );
  });

  it("shows translations, with the original and the sent version a click away (#69)", () => {
    const now = Date.now();
    const props = buildProps({
      showKnowledgePicker: false,
      messages: [
        {
          _id: messageId("visitor-de"),
          senderType: "visitor",
          content: "Meine Rechnung ist falsch",
          createdAt: now - 3000,
          translation: { text: "My invoice is wrong", sourceLanguage: "de", targetLanguage: "en" },
        },
        {
          _id: messageId("bot-fr"),
          senderType: "bot",
          content: "Je vous mets en relation avec une personne de l'équipe.",
          createdAt: now - 2500,
          translation: {
            text: "Let me connect you with a human agent.",
            sourceLanguage: "fr",
            targetLanguage: "en",
          },
        },
        {
          _id: messageId("reply-sent"),
          senderType: "agent",
          content: "We are refunding you today.",
          createdAt: now - 2000,
          translation: {
            text: "Wir erstatten Ihnen den Betrag heute.",
            sourceLanguage: "en",
            targetLanguage: "de",
          },
        },
        {
          _id: messageId("reply-pending"),
          senderType: "agent",
          content: "Anything else?",
          createdAt: now - 1000,
          translationStatus: "pending",
        },
        {
          _id: messageId("reply-failed"),
          senderType: "agent",
          content: "Thanks!",
          createdAt: now,
          translationStatus: "failed",
        },
      ],
    });
    render(<InboxThreadPane {...props} />);

    expect(screen.getByTestId("message-text-visitor-de")).toHaveTextContent("My invoice is wrong");
    fireEvent.click(screen.getByTestId("message-translation-toggle-visitor-de"));
    expect(screen.getByTestId("message-text-visitor-de")).toHaveTextContent(
      "Meine Rechnung ist falsch"
    );

    expect(screen.getByTestId("message-text-bot-fr")).toHaveTextContent(
      "Let me connect you with a human agent."
    );
    expect(screen.getByTestId("message-translation-toggle-bot-fr")).toHaveTextContent(
      "Translated from FR · Show original"
    );
    fireEvent.click(screen.getByTestId("message-translation-toggle-bot-fr"));
    expect(screen.getByTestId("message-text-bot-fr")).toHaveTextContent(
      "Je vous mets en relation avec une personne de l'équipe."
    );

    expect(screen.getByTestId("message-text-reply-sent")).toHaveTextContent(
      "We are refunding you today."
    );
    expect(screen.getByTestId("message-translation-toggle-reply-sent")).toHaveTextContent(
      "Sent in DE"
    );
    fireEvent.click(screen.getByTestId("message-translation-toggle-reply-sent"));
    expect(screen.getByTestId("message-text-reply-sent")).toHaveTextContent(
      "Wir erstatten Ihnen den Betrag heute."
    );

    expect(screen.getByTestId("message-translation-pending-reply-pending")).toBeInTheDocument();
    expect(screen.getByTestId("message-translation-failed-reply-failed")).toBeInTheDocument();
  });

  it("shows internal notes in the thread, apart from replies", () => {
    const now = Date.now();
    const props = buildProps({
      showKnowledgePicker: false,
      currentUserId: "user-1" as Id<"users">,
      messages: [
        {
          _id: messageId("message-1"),
          senderType: "visitor",
          content: "Can I cancel my subscription?",
          createdAt: now - 2000,
        },
        {
          _id: messageId("message-2"),
          senderType: "agent",
          content: "Yes, from your settings.",
          createdAt: now,
        },
      ],
      notes: [
        {
          _id: "note-1" as Id<"conversationNotes">,
          conversationId: conversationId("conv-1"),
          authorId: "user-1" as Id<"users">,
          authorName: "Alice",
          content: "Long-time customer, offer a discount",
          createdAt: now - 1000,
        },
        {
          _id: "note-2" as Id<"conversationNotes">,
          conversationId: conversationId("conv-1"),
          authorId: "user-2" as Id<"users">,
          authorName: "Bob",
          content: "Agreed",
          createdAt: now + 1000,
        },
      ],
    });
    render(<InboxThreadPane {...props} />);

    const thread = screen.getByTestId("inbox-message-list");
    const order = Array.from(
      thread.querySelectorAll("[data-testid^='message-item-'], [data-testid^='note-item-']")
    ).map((element) => element.getAttribute("data-testid"));
    expect(order).toEqual([
      "message-item-message-1",
      "note-item-note-1",
      "message-item-message-2",
      "note-item-note-2",
    ]);
    expect(screen.getAllByText("Internal note")).toHaveLength(2);

    // Only the author can delete a note
    expect(screen.queryByTestId("note-delete-note-2")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("note-delete-note-1"));
    expect(props.onDeleteNote).toHaveBeenCalledWith("note-1");
  });

  it("highlights the teammates a note mentions (#187)", () => {
    const props = buildProps({
      showKnowledgePicker: false,
      currentUserId: "user-2" as Id<"users">,
      notes: [
        {
          _id: "note-1" as Id<"conversationNotes">,
          conversationId: conversationId("conv-1"),
          authorId: "user-1" as Id<"users">,
          authorName: "Alice",
          content: "@Bob can you check?",
          mentions: [{ userId: "user-2" as Id<"users">, name: "Bob" }],
          createdAt: Date.now(),
        },
      ],
    });
    render(<InboxThreadPane {...props} />);

    const chip = screen.getByTestId("mention-chip");
    expect(chip).toHaveTextContent("@Bob");
    expect(chip).toHaveAttribute("data-user-id", "user-2");
    expect(screen.getByText("can you check?", { exact: false })).toBeInTheDocument();
  });

  it("shows the mention picker above the note composer only", () => {
    const onSelect = vi.fn();
    const mentionPicker = {
      isOpen: true,
      options: [{ userId: "user-2" as Id<"users">, name: "Bob", email: "bob@example.com" }],
      activeIndex: 0,
      listboxId: "inbox-note-mention-picker",
      onSelect,
      onHover: vi.fn(),
      onCaretChange: vi.fn(),
    };
    const { rerender } = render(
      <InboxThreadPane
        {...buildProps({
          showKnowledgePicker: false,
          composerMode: "note",
          inputValue: "@b",
          mentionPicker,
        })}
      />
    );
    expect(screen.getByTestId("inbox-reply-input")).toHaveAttribute(
      "aria-activedescendant",
      "inbox-note-mention-picker-option-0"
    );
    fireEvent.click(screen.getByTestId("mention-option-user-2"));
    expect(onSelect).toHaveBeenCalledWith(mentionPicker.options[0]);

    rerender(
      <InboxThreadPane
        {...buildProps({
          showKnowledgePicker: false,
          composerMode: "reply",
          inputValue: "@b",
          mentionPicker,
        })}
      />
    );
    expect(screen.queryByTestId("mention-picker")).not.toBeInTheDocument();
  });

  it("switches the composer to an internal note, without attachments", () => {
    const props = buildProps({
      showKnowledgePicker: false,
      composerMode: "note",
      inputValue: "Ping finance",
    });
    render(<InboxThreadPane {...props} />);

    expect(
      screen.getByPlaceholderText("Write an internal note for your team...")
    ).toBeInTheDocument();
    expect(screen.getByTestId("inbox-attach-button")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add note" })).toBeEnabled();

    fireEvent.click(screen.getByTestId("inbox-composer-mode-reply"));
    expect(props.onComposerModeChange).toHaveBeenCalledWith("reply");
  });

  describe("assignment, status and composer (#180, #181)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("shows the assignee in the header and opens the picker", () => {
      const onAssigneePickerOpenChange = vi.fn();
      const props = buildProps({
        showKnowledgePicker: false,
        selectedConversation: {
          _id: conversationId("conv-1"),
          createdAt: Date.now(),
          status: "open",
          assignee: {
            _id: "user-2" as Id<"users">,
            name: "Bob Stone",
            email: null,
            image: null,
          },
        },
        onAssigneePickerOpenChange,
      });
      render(<InboxThreadPane {...props} />);

      expect(screen.getByTestId("inbox-assignee-button")).toHaveTextContent("Bob Stone");
      fireEvent.click(screen.getByTestId("inbox-assignee-button"));
      expect(onAssigneePickerOpenChange).toHaveBeenCalledWith(true);
    });

    it("offers to reopen a resolved conversation", () => {
      const props = buildProps({
        showKnowledgePicker: false,
        selectedConversation: {
          _id: conversationId("conv-1"),
          createdAt: Date.now(),
          status: "closed",
        },
      });
      render(<InboxThreadPane {...props} />);

      expect(screen.getByTestId("inbox-resolve-button")).toBeDisabled();
      fireEvent.click(screen.getByTestId("inbox-reopen-button"));
      expect(props.onResolveConversation).toHaveBeenCalled();
    });

    it("hides Reopen on an open conversation", () => {
      render(<InboxThreadPane {...buildProps({ showKnowledgePicker: false })} />);
      expect(screen.getByTestId("inbox-resolve-button")).toBeEnabled();
      expect(screen.queryByTestId("inbox-reopen-button")).not.toBeInTheDocument();
    });

    it("writes replies in a multi-line composer", () => {
      const props = buildProps({ showKnowledgePicker: false });
      render(<InboxThreadPane {...props} />);
      const composer = screen.getByTestId("inbox-reply-input");
      expect(composer.tagName).toBe("TEXTAREA");
      expect(props.replyInputRef.current).toBe(composer);
    });

    it("closes the knowledge picker with Escape from its search field", () => {
      const props = buildProps();
      render(<InboxThreadPane {...props} />);
      fireEvent.keyDown(screen.getByTestId("inbox-knowledge-search"), { key: "Escape" });
      expect(props.onCloseKnowledgePicker).toHaveBeenCalled();
    });

    it("shows ⌘ in hints on macOS and Ctrl elsewhere", () => {
      vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel" });
      const { unmount } = render(<InboxThreadPane {...buildProps()} />);
      expect(screen.getByTestId("inbox-knowledge-search")).toHaveAttribute(
        "placeholder",
        "Search articles and snippets... (⌘+K)"
      );
      expect(screen.getByTestId("inbox-reply-input")).toHaveAttribute(
        "placeholder",
        "Type a message... (/ or ⌘+K for knowledge)"
      );
      unmount();

      vi.stubGlobal("navigator", { ...navigator, platform: "Linux x86_64" });
      render(<InboxThreadPane {...buildProps()} />);
      expect(screen.getByTestId("inbox-knowledge-search")).toHaveAttribute(
        "placeholder",
        "Search articles and snippets... (Ctrl+K)"
      );
    });

    it("uses Contact wording for the profile button and incoming contact messages", () => {
      render(<InboxThreadPane {...buildProps({ showKnowledgePicker: false })} />);

      const profileButton = screen.getByTestId("inbox-open-visitor-profile");
      expect(profileButton).toHaveTextContent("View contact");
      expect(profileButton).toHaveAttribute("title", "View contact profile");
      expect(screen.getByTestId("message-item-message-1")).toHaveTextContent(
        /^Can I cancel my subscription\?Contact • /
      );
    });

    it("shows a link to the created ticket instead of Create Ticket when a ticket exists", () => {
      const ticketId = "ticket-42" as Id<"tickets">;
      render(
        <InboxThreadPane
          {...buildProps({
            showKnowledgePicker: false,
            linkedTicket: {
              _id: ticketId,
              subject: "Refund invoice #42",
              status: "submitted",
              priority: "normal",
            },
          })}
        />
      );

      expect(screen.queryByTestId("inbox-convert-ticket-button")).not.toBeInTheDocument();

      const headerLink = screen.getByTestId("inbox-linked-ticket-link");
      expect(headerLink).toHaveAttribute("href", "/tickets/ticket-42");

      const banner = screen.getByTestId("inbox-linked-ticket-banner");
      expect(banner).toHaveAttribute("href", "/tickets/ticket-42");
      expect(banner).toHaveTextContent("Refund invoice #42");
    });
  });
});
