import type { ShortcutDefinition } from "@/lib/keyboardShortcuts";

/** Inbox keyboard shortcuts (#181): what the keys do and what the help overlay lists. */
export type InboxShortcutId =
  | "nextConversation"
  | "previousConversation"
  | "reply"
  | "note"
  | "toggleResolved"
  | "assignToMe"
  | "knowledge"
  | "focusSearch"
  | "toggleSelect"
  | "close"
  | "help"
  | "send"
  | "newLine"
  | "knowledgeSlash";

export const INBOX_SHORTCUTS: readonly ShortcutDefinition<InboxShortcutId>[] = [
  { id: "nextConversation", keys: ["j", "ArrowDown"], description: "Next conversation" },
  { id: "previousConversation", keys: ["k", "ArrowUp"], description: "Previous conversation" },
  { id: "reply", keys: ["r"], description: "Reply" },
  { id: "note", keys: ["n"], description: "Write an internal note" },
  { id: "toggleResolved", keys: ["e"], description: "Resolve or reopen" },
  { id: "assignToMe", keys: ["i"], description: "Assign to me" },
  { id: "knowledge", keys: ["k"], mod: true, description: "Search articles and snippets" },
  { id: "focusSearch", keys: ["/"], description: "Search conversations" },
  { id: "toggleSelect", keys: ["x"], description: "Select the conversation for bulk actions" },
  {
    id: "close",
    keys: ["Escape"],
    allowInFields: true,
    description: "Close the open picker, panel or list, or clear the search",
  },
  { id: "help", keys: ["?"], description: "Show keyboard shortcuts" },
  { id: "send", keys: ["Enter"], displayOnly: true, description: "Send, in the composer" },
  {
    id: "newLine",
    keys: ["Enter"],
    displayModifier: "Shift",
    displayOnly: true,
    description: "New line, in the composer",
  },
  {
    id: "knowledgeSlash",
    keys: ["/"],
    displayOnly: true,
    description: "Search articles and snippets, in an empty composer",
  },
];

/** The conversation after (1) or before (-1) the selected one, staying within the list. */
export function getAdjacentConversationId<Id extends string>(
  conversations: ReadonlyArray<{ _id: Id }> | undefined,
  selectedId: Id | null,
  direction: 1 | -1
): Id | null {
  if (!conversations || conversations.length === 0) {
    return null;
  }
  const index = selectedId
    ? conversations.findIndex((conversation) => conversation._id === selectedId)
    : -1;
  if (index === -1) {
    return conversations[0]._id;
  }
  const nextIndex = Math.min(Math.max(index + direction, 0), conversations.length - 1);
  return conversations[nextIndex]._id;
}
