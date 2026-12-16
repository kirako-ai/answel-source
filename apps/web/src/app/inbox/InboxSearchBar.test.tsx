import { createRef } from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { buildSearchSnippet, splitHighlightedText, tokenizeSearchText } from "@answel/types";
import { useKeyboardShortcuts } from "@/lib/keyboardShortcuts";
import { InboxSearchBar } from "./InboxSearchBar";
import { InboxConversationListPane } from "./InboxConversationListPane";
import { buildInboxSearchArgs, countActiveSearchFilters } from "./hooks/useInboxSearch";
import { INBOX_SHORTCUTS } from "./inboxShortcuts";
import { EMPTY_INBOX_SEARCH_FILTERS, type InboxConversation } from "./inboxRenderTypes";

vi.mock("./hooks/useInboxConversationListPaneConvex", () => ({
  useInboxConversationListPaneConvex: () => ({ isOnline: false }),
}));

const workspaceId = "ws_1" as Id<"workspaces">;

describe("search helpers (#185)", () => {
  it("splits the text into the terms of the search index", () => {
    expect(tokenizeSearchText("  Refund, please! jane@acme.io ")).toEqual([
      "refund",
      "please",
      "jane",
      "acme",
      "io",
    ]);
    expect(tokenizeSearchText("")).toEqual([]);
  });

  it("highlights the words that start with a term", () => {
    expect(splitHighlightedText("Refunds are slow", ["refund"])).toEqual([
      { text: "Refund", match: true },
      { text: "s are slow", match: false },
    ]);
    expect(splitHighlightedText("nothing here", ["refund"])).toEqual([
      { text: "nothing here", match: false },
    ]);
  });

  it("cuts a long message around the first match, and strips e-mail markup", () => {
    const long = `${"intro ".repeat(40)}the refund arrived ${"outro ".repeat(40)}`;
    const snippet = buildSearchSnippet(long, ["refund"]);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet).toContain("refund arrived");
    expect(buildSearchSnippet("<p>Hello&nbsp;<b>world</b></p>", ["world"])).toBe("Hello world");
  });

  it("builds the query arguments only when there is something to search", () => {
    expect(buildInboxSearchArgs(workspaceId, "  ", EMPTY_INBOX_SEARCH_FILTERS, undefined)).toBe(
      null
    );
    expect(
      buildInboxSearchArgs(
        workspaceId,
        " refund ",
        { ...EMPTY_INBOX_SEARCH_FILTERS, status: "open", assignee: "me", channel: "email" },
        123
      )
    ).toEqual({
      workspaceId,
      text: "refund",
      status: "open",
      assignee: "me",
      channel: "email",
      lastMessageFrom: 123,
    });
    expect(countActiveSearchFilters({ ...EMPTY_INBOX_SEARCH_FILTERS, datePreset: "7d" })).toBe(1);
  });
});

describe("InboxSearchBar", () => {
  function renderSearchBar(text = "") {
    const props = {
      text,
      onTextChange: vi.fn(),
      filters: EMPTY_INBOX_SEARCH_FILTERS,
      onFiltersChange: vi.fn(),
      onClear: vi.fn(),
      members: [{ userId: "user_bob" as Id<"users">, name: "Bob" }],
      tags: [{ _id: "tag_vip" as Id<"tags">, name: "VIP" }],
      currentUserId: "user_me" as Id<"users">,
      inputRef: createRef<HTMLInputElement>(),
    };
    render(<InboxSearchBar {...props} />);
    return props;
  }

  it("reports the typed text and clears it with Escape", () => {
    const props = renderSearchBar("refund");
    const input = screen.getByTestId("inbox-search-input");
    fireEvent.change(input, { target: { value: "refunds" } });
    expect(props.onTextChange).toHaveBeenCalledWith("refunds");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(props.onClear).toHaveBeenCalled();
  });

  it("combines the filters", () => {
    const props = renderSearchBar();
    fireEvent.click(screen.getByTestId("inbox-search-filters-toggle"));
    fireEvent.change(screen.getByTestId("inbox-search-filter-assignee"), {
      target: { value: "user_bob" },
    });
    expect(props.onFiltersChange).toHaveBeenLastCalledWith({
      ...EMPTY_INBOX_SEARCH_FILTERS,
      assignee: "user_bob",
    });
    fireEvent.change(screen.getByTestId("inbox-search-filter-tag"), {
      target: { value: "tag_vip" },
    });
    expect(props.onFiltersChange).toHaveBeenLastCalledWith({
      ...EMPTY_INBOX_SEARCH_FILTERS,
      tagId: "tag_vip",
    });
    fireEvent.change(screen.getByTestId("inbox-search-filter-date"), {
      target: { value: "30d" },
    });
    expect(props.onFiltersChange).toHaveBeenLastCalledWith({
      ...EMPTY_INBOX_SEARCH_FILTERS,
      datePreset: "30d",
    });
  });

  it("is focused by / outside a field, but / in the composer stays the knowledge picker", () => {
    const focusSearch = vi.fn();
    renderHook(() => useKeyboardShortcuts(INBOX_SHORTCUTS, { focusSearch }));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(focusSearch).toHaveBeenCalledTimes(1);

    const composer = document.createElement("textarea");
    document.body.appendChild(composer);
    composer.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(focusSearch).toHaveBeenCalledTimes(1);
    composer.remove();
  });

  it("toggles the selection with x", () => {
    const toggleSelect = vi.fn();
    renderHook(() => useKeyboardShortcuts(INBOX_SHORTCUTS, { toggleSelect }));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
    expect(toggleSelect).toHaveBeenCalledTimes(1);
  });
});

describe("search results in the conversation list", () => {
  const results: InboxConversation[] = [
    {
      _id: "conv_a" as Id<"conversations">,
      createdAt: 1,
      status: "closed",
      visitor: { name: "Jane Doe" },
      matchedContact: true,
      match: null,
    },
    {
      _id: "conv_b" as Id<"conversations">,
      createdAt: 1,
      status: "open",
      visitor: { name: "Bob" },
      matchedContact: false,
      match: {
        messageId: "msg_1" as Id<"messages">,
        snippet: "Jane asked for a refund",
        senderType: "visitor",
        createdAt: 1,
      },
      lastMessage: { _id: "msg_2", content: "Thanks" },
    },
  ];

  function renderResults(conversations: InboxConversation[] | undefined) {
    render(
      <InboxConversationListPane
        aiWorkflowFilter="all"
        onAiWorkflowFilterChange={vi.fn()}
        isConversationsLoading={false}
        conversations={conversations}
        selectedConversationId={null}
        readSyncConversationId={null}
        onSelectConversation={vi.fn()}
        getConversationIdentityLabel={(conversation) => conversation.visitor?.name ?? ""}
        searchBar={<div data-testid="search-bar-slot" />}
        isSearching
        searchTerms={["jane"]}
        isSearchTruncated
      />
    );
  }

  it("replaces the list with the results, highlighting the contact and the snippet", () => {
    renderResults(results);
    expect(screen.getByText("Search results")).toBeTruthy();
    // The assignee views belong to the list, not to the search
    expect(screen.queryByTestId("inbox-view-mine")).toBeNull();
    const label = screen.getByTestId("conversation-label-conv_a");
    expect(label.querySelector("mark")?.textContent).toBe("Jane");
    const snippet = screen.getByTestId("conversation-search-snippet-conv_b");
    expect(snippet.textContent).toBe("Jane asked for a refund");
    expect(snippet.querySelector("mark")?.textContent).toBe("Jane");
    expect(screen.queryByText("Thanks")).toBeNull();
    expect(screen.getByTestId("inbox-search-truncated")).toBeTruthy();
  });

  it("says when nothing matches", () => {
    renderResults([]);
    expect(screen.getByTestId("inbox-search-empty-state").textContent).toContain(
      "No conversations match"
    );
  });

  it("labels snippets that matched an internal note", () => {
    renderResults([
      {
        _id: "conv_note" as Id<"conversations">,
        createdAt: 1,
        status: "open",
        visitor: { name: "Alex" },
        matchedContact: false,
        match: {
          kind: "note",
          noteId: "note_1" as Id<"conversationNotes">,
          snippet: "Escalate Jane's account",
          createdAt: 1,
        },
      },
    ]);
    const snippet = screen.getByTestId("conversation-search-snippet-conv_note");
    expect(snippet.textContent).toBe("Note:Escalate Jane's account");
    expect(snippet.querySelector("mark")?.textContent).toBe("Jane");
  });
});
