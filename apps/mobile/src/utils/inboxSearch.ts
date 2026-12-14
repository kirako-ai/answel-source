import type { Id } from "@answel/convex/dataModel";
import type {
  MobileAssigneeFilter,
  MobileConversationStatus,
  MobileInboxSearchState,
} from "../hooks/convex/types";

/** Inbox search on mobile (#185): when the search replaces the list, and its query arguments. */

export type MobileInboxSearchArgs = {
  workspaceId: Id<"workspaces">;
  text?: string;
  status?: MobileConversationStatus;
  assignee?: "me" | "unassigned" | Id<"users">;
  channel?: "chat" | "email";
  tagId?: Id<"tags">;
  lastMessageFrom?: number;
};

export function toSearchAssignee(
  assignee: MobileAssigneeFilter
): "me" | "unassigned" | Id<"users"> | undefined {
  if (assignee === "all") {
    return undefined;
  }
  return assignee === "mine" ? "me" : assignee;
}

/**
 * The search replaces the list when there is text, or a filter the list cannot apply itself
 * (channel, tag, date, a given member). Status and the All/Mine/Unassigned views alone stay on
 * the list.
 */
export function isSearchActive(state: MobileInboxSearchState): boolean {
  return (
    state.text.trim().length > 0 ||
    state.channel !== undefined ||
    state.tagId !== undefined ||
    state.lastMessageFrom !== undefined ||
    !["all", "mine", "unassigned"].includes(state.assignee)
  );
}

export function buildSearchArgs(
  workspaceId: Id<"workspaces">,
  state: MobileInboxSearchState
): MobileInboxSearchArgs | null {
  if (!isSearchActive(state)) {
    return null;
  }
  const text = state.text.trim();
  const assignee = toSearchAssignee(state.assignee);
  return {
    workspaceId,
    ...(text ? { text } : {}),
    ...(state.status ? { status: state.status } : {}),
    ...(assignee ? { assignee } : {}),
    ...(state.channel ? { channel: state.channel } : {}),
    ...(state.tagId ? { tagId: state.tagId } : {}),
    ...(state.lastMessageFrom !== undefined ? { lastMessageFrom: state.lastMessageFrom } : {}),
  };
}
