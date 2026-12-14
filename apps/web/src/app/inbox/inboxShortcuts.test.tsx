import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "@/lib/keyboardShortcuts";
import { INBOX_SHORTCUTS, getAdjacentConversationId } from "./inboxShortcuts";
import { InboxShortcutsOverlay } from "./InboxShortcutsOverlay";

const conversations = [{ _id: "a" }, { _id: "b" }, { _id: "c" }];

afterEach(() => {
  // Unmount first: the overlay is a portal, which must leave the body before it is emptied
  cleanup();
  document.body.innerHTML = "";
});

describe("inbox navigation", () => {
  it("moves to the next and previous conversation, staying within the list", () => {
    expect(getAdjacentConversationId(conversations, "a", 1)).toBe("b");
    expect(getAdjacentConversationId(conversations, "b", -1)).toBe("a");
    expect(getAdjacentConversationId(conversations, "c", 1)).toBe("c");
    expect(getAdjacentConversationId(conversations, "a", -1)).toBe("a");
  });

  it("starts from the top when nothing is selected or the selection left the list", () => {
    expect(getAdjacentConversationId(conversations, null, 1)).toBe("a");
    expect(getAdjacentConversationId(conversations, null, -1)).toBe("a");
    expect(getAdjacentConversationId(conversations, "gone", 1)).toBe("a");
    expect(getAdjacentConversationId([], null, 1)).toBeNull();
    expect(getAdjacentConversationId(undefined, null, 1)).toBeNull();
  });

  it("binds j/k and the arrows, but not while typing a reply", () => {
    const nextConversation = vi.fn();
    const previousConversation = vi.fn();
    const knowledge = vi.fn();
    renderHook(() =>
      useKeyboardShortcuts(INBOX_SHORTCUTS, { nextConversation, previousConversation, knowledge })
    );

    for (const key of ["j", "ArrowDown"]) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    for (const key of ["k", "ArrowUp"]) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    expect(nextConversation).toHaveBeenCalledTimes(2);
    expect(previousConversation).toHaveBeenCalledTimes(2);
    expect(knowledge).not.toHaveBeenCalled();

    const composer = document.createElement("textarea");
    document.body.appendChild(composer);
    composer.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true }));
    composer.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true }));
    expect(nextConversation).toHaveBeenCalledTimes(2);
    expect(previousConversation).toHaveBeenCalledTimes(2);

    // Cmd/Ctrl+K stays the knowledge picker, even from the composer
    composer.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })
    );
    expect(knowledge).toHaveBeenCalledTimes(1);
    expect(previousConversation).toHaveBeenCalledTimes(2);
  });
});

describe("InboxShortcutsOverlay", () => {
  it("lists every inbox shortcut, with ⌘ on macOS", () => {
    const onClose = vi.fn();
    render(
      <InboxShortcutsOverlay shortcuts={INBOX_SHORTCUTS} modifierKeyLabel="⌘" onClose={onClose} />
    );

    for (const shortcut of INBOX_SHORTCUTS) {
      expect(screen.getByTestId(`inbox-shortcut-${shortcut.id}`)).toHaveTextContent(
        shortcut.description
      );
    }
    expect(within(screen.getByTestId("inbox-shortcut-knowledge")).getByText("⌘")).toBeVisible();
    expect(within(screen.getByTestId("inbox-shortcut-newLine")).getByText("Shift")).toBeVisible();

    screen.getByRole("button", { name: "Close keyboard shortcuts" }).click();
    expect(onClose).toHaveBeenCalled();
  });

  it("shows Ctrl elsewhere", () => {
    render(
      <InboxShortcutsOverlay
        shortcuts={INBOX_SHORTCUTS}
        modifierKeyLabel="Ctrl"
        onClose={vi.fn()}
      />
    );
    expect(within(screen.getByTestId("inbox-shortcut-knowledge")).getByText("Ctrl")).toBeVisible();
  });
});
