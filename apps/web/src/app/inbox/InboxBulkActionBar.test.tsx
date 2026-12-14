import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { InboxBulkActionBar } from "./InboxBulkActionBar";
import { InboxConversationListPane } from "./InboxConversationListPane";
import { describeBulkResult } from "./hooks/useInboxBulkActions";
import type { InboxConversation } from "./inboxRenderTypes";

vi.mock("./hooks/useInboxConversationListPaneConvex", () => ({
  useInboxConversationListPaneConvex: () => ({ isOnline: false }),
}));

const me = "user_me" as Id<"users">;
const bob = "user_bob" as Id<"users">;
const vera = "user_vera" as Id<"users">;
const vipTag = "tag_vip" as Id<"tags">;
const members = [
  { userId: me, name: "Me Myself" },
  { userId: bob, name: "Bob Martin" },
  { userId: vera, name: "Vera Viewer", role: "viewer" as const },
];
const tags = [{ _id: vipTag, name: "VIP" }];

function renderBar(overrides: Partial<React.ComponentProps<typeof InboxBulkActionBar>> = {}) {
  const props: React.ComponentProps<typeof InboxBulkActionBar> = {
    selectedCount: 3,
    members,
    tags,
    currentUserId: me,
    isRunning: false,
    feedback: null,
    onAction: vi.fn(),
    onClearSelection: vi.fn(),
    onDismissFeedback: vi.fn(),
    ...overrides,
  };
  render(<InboxBulkActionBar {...props} />);
  return props;
}

describe("InboxBulkActionBar (#186)", () => {
  it("is hidden without a selection", () => {
    renderBar({ selectedCount: 0 });
    expect(screen.queryByTestId("inbox-bulk-bar")).toBeNull();
  });

  it("assigns to me, to a teammate, or to no one", () => {
    const props = renderBar();
    expect(screen.getByTestId("inbox-bulk-count").textContent).toBe("3 selected");

    fireEvent.click(screen.getByTestId("inbox-bulk-assign"));
    fireEvent.click(screen.getByTestId("inbox-bulk-assign-me"));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "assign", agentId: me });

    fireEvent.click(screen.getByTestId("inbox-bulk-assign"));
    // The current member is offered once, as "Assign to me"
    expect(screen.queryByTestId(`inbox-bulk-assign-${me}`)).toBeNull();
    // A viewer is never offered as an assignee (#180)
    expect(screen.queryByTestId(`inbox-bulk-assign-${vera}`)).toBeNull();
    fireEvent.click(screen.getByTestId(`inbox-bulk-assign-${bob}`));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "assign", agentId: bob });

    fireEvent.click(screen.getByTestId("inbox-bulk-assign"));
    fireEvent.click(screen.getByTestId("inbox-bulk-unassign"));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "assign", agentId: null });
  });

  it("closes, reopens, adds and removes a tag", () => {
    const props = renderBar();
    fireEvent.click(screen.getByTestId("inbox-bulk-close"));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "status", status: "closed" });
    fireEvent.click(screen.getByTestId("inbox-bulk-reopen"));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "status", status: "open" });

    fireEvent.click(screen.getByTestId("inbox-bulk-tag"));
    fireEvent.click(screen.getByTestId(`inbox-bulk-add-tag-${vipTag}`));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "addTag", tagId: vipTag });
    fireEvent.click(screen.getByTestId("inbox-bulk-tag"));
    fireEvent.click(screen.getByTestId(`inbox-bulk-remove-tag-${vipTag}`));
    expect(props.onAction).toHaveBeenLastCalledWith({ type: "removeTag", tagId: vipTag });
  });

  it("hides the tag menu when the workspace has no tags", () => {
    renderBar({ tags: [] });
    expect(screen.queryByTestId("inbox-bulk-tag")).toBeNull();
  });

  it("disables the actions while running or above the cap", () => {
    renderBar({ isRunning: true });
    expect((screen.getByTestId("inbox-bulk-close") as HTMLButtonElement).disabled).toBe(true);
  });

  it("refuses more than 100 conversations at once", () => {
    renderBar({ selectedCount: 101 });
    expect((screen.getByTestId("inbox-bulk-close") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/at most 100/)).toBeTruthy();
  });

  it("shows the outcome once the selection is cleared", () => {
    const props = renderBar({
      selectedCount: 0,
      feedback: { tone: "error", message: "Updated 2 conversations." },
    });
    expect(screen.getByTestId("inbox-bulk-feedback").textContent).toContain("Updated 2");
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(props.onDismissFeedback).toHaveBeenCalled();
  });
});

describe("describeBulkResult", () => {
  it("reports partial failures", () => {
    const a = "conv_a" as Id<"conversations">;
    const b = "conv_b" as Id<"conversations">;
    expect(describeBulkResult({ succeeded: [a, b], failed: [] })).toEqual({
      tone: "success",
      message: "Updated 2 conversations.",
    });
    const partial = describeBulkResult({
      succeeded: [a],
      failed: [{ id: b, reason: "not_found" }],
    });
    expect(partial.tone).toBe("error");
    expect(partial.message).toContain("Updated 1 conversation.");
    expect(partial.message).toContain("1 conversation could not be updated");
  });
});

describe("conversation list selection", () => {
  const conversations = ["a", "b", "c"].map(
    (id, index): InboxConversation => ({
      _id: `conv_${id}` as Id<"conversations">,
      createdAt: 1000 - index,
      status: "open",
      visitor: { name: `Visitor ${id}` },
    })
  );

  function renderList(overrides: Partial<React.ComponentProps<typeof InboxConversationListPane>>) {
    const props: React.ComponentProps<typeof InboxConversationListPane> = {
      aiWorkflowFilter: "all",
      onAiWorkflowFilterChange: vi.fn(),
      isConversationsLoading: false,
      conversations,
      selectedConversationId: null,
      readSyncConversationId: null,
      onSelectConversation: vi.fn(),
      getConversationIdentityLabel: (conversation) => conversation.visitor?.name ?? "",
      selection: new Set(),
      selectAllState: "none",
      onToggleSelection: vi.fn(),
      onToggleSelectAll: vi.fn(),
      ...overrides,
    };
    render(<InboxConversationListPane {...props} />);
    return props;
  }

  it("toggles a row with its checkbox, and a range with shift-click, without opening it", () => {
    const props = renderList({});
    fireEvent.click(screen.getByTestId("conversation-select-conv_b"));
    expect(props.onToggleSelection).toHaveBeenLastCalledWith("conv_b", false);
    fireEvent.click(screen.getByTestId("conversation-select-conv_c"), { shiftKey: true });
    expect(props.onToggleSelection).toHaveBeenLastCalledWith("conv_c", true);
    expect(props.onSelectConversation).not.toHaveBeenCalled();
  });

  it("selects all visible conversations, and shows a partial selection", () => {
    const props = renderList({
      selection: new Set(["conv_a" as Id<"conversations">]),
      selectAllState: "some",
    });
    const selectAll = screen.getByTestId("inbox-select-all") as HTMLInputElement;
    expect(selectAll.indeterminate).toBe(true);
    expect((screen.getByTestId("conversation-select-conv_a") as HTMLInputElement).checked).toBe(
      true
    );
    fireEvent.click(selectAll);
    expect(props.onToggleSelectAll).toHaveBeenCalled();
  });
});
