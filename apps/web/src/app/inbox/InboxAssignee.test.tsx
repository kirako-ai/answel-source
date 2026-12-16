import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import {
  InboxAssigneePicker,
  getAssignableMembers,
  getAssigneeInitials,
  getAssigneeName,
} from "./InboxAssignee";
import { InboxConversationListPane } from "./InboxConversationListPane";
import { InboxViewTabs } from "./InboxViewTabs";
import type { InboxConversation } from "./inboxRenderTypes";

vi.mock("./hooks/useInboxConversationListPaneConvex", () => ({
  useInboxConversationListPaneConvex: () => ({ isOnline: false }),
}));

const me = "user-me" as Id<"users">;
const bob = "user-bob" as Id<"users">;
const vera = "user-vera" as Id<"users">;
const members = [
  { userId: me, name: "Alice Martin", email: "alice@example.com", role: "admin" as const },
  { userId: bob, email: "bob@example.com", role: "agent" as const },
  { userId: vera, name: "Vera", email: "vera@example.com", role: "viewer" as const },
];

function renderPicker(overrides: Partial<React.ComponentProps<typeof InboxAssigneePicker>> = {}) {
  const props = {
    assignee: null,
    members,
    currentUserId: me,
    isOpen: true,
    isAssigning: false,
    onOpenChange: vi.fn(),
    onAssign: vi.fn(),
    ...overrides,
  } satisfies React.ComponentProps<typeof InboxAssigneePicker>;
  render(<InboxAssigneePicker {...props} />);
  return props;
}

describe("assignee labels", () => {
  it("uses the name, else the email", () => {
    expect(getAssigneeInitials({ name: "Alice Martin" })).toBe("AM");
    expect(getAssigneeInitials({ name: "alice" })).toBe("A");
    expect(getAssigneeInitials({ email: "bob@example.com" })).toBe("B");
    expect(getAssigneeName({ name: null, email: "bob@example.com" })).toBe("bob@example.com");
  });
});

describe("InboxAssigneePicker", () => {
  it("assigns an unassigned conversation to me", () => {
    const props = renderPicker();
    expect(screen.getByTestId("inbox-assignee-button")).toHaveTextContent("Unassigned");
    expect(screen.queryByTestId("inbox-unassign")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("inbox-assign-to-me"));
    expect(props.onAssign).toHaveBeenCalledWith(me);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("assigns to a teammate or unassigns", () => {
    const props = renderPicker({
      assignee: { _id: me, name: "Alice Martin", email: "alice@example.com", image: null },
    });
    expect(screen.getByTestId("inbox-assignee-button")).toHaveTextContent("Alice Martin");
    // Already mine: no "Assign to me"
    expect(screen.queryByTestId("inbox-assign-to-me")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`inbox-assignee-option-${bob}`));
    expect(props.onAssign).toHaveBeenCalledWith(bob);

    fireEvent.click(screen.getByTestId("inbox-unassign"));
    expect(props.onAssign).toHaveBeenCalledWith(null);
  });

  it("does not reassign to the current assignee", () => {
    const props = renderPicker({
      assignee: { _id: bob, name: null, email: "bob@example.com", image: null },
    });
    fireEvent.click(screen.getByTestId(`inbox-assignee-option-${bob}`));
    expect(props.onAssign).not.toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not offer read-only members (viewers)", () => {
    renderPicker();
    expect(screen.getByTestId(`inbox-assignee-option-${bob}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`inbox-assignee-option-${vera}`)).not.toBeInTheDocument();
    expect(getAssignableMembers(members).map((member) => member.userId)).toEqual([me, bob]);
  });

  it("closes on a click outside", () => {
    const props = renderPicker();
    fireEvent.mouseDown(document.body);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("InboxConversationListPane views", () => {
  const conversations: InboxConversation[] = [
    {
      _id: "conv-1" as Id<"conversations">,
      createdAt: Date.now(),
      status: "open",
      assignee: { _id: bob, name: "Bob Stone", email: null, image: null },
    },
    { _id: "conv-2" as Id<"conversations">, createdAt: Date.now(), status: "open", assignee: null },
  ];

  it("switches between inbox views from the top strip", () => {
    const onViewChange = vi.fn();
    render(<InboxViewTabs view="all" onViewChange={onViewChange} />);

    expect(screen.getByTestId("inbox-view-all")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByTestId("inbox-view-mine"));
    expect(onViewChange).toHaveBeenCalledWith("mine");
    fireEvent.click(screen.getByTestId("inbox-view-unassigned"));
    expect(onViewChange).toHaveBeenCalledWith("unassigned");
    fireEvent.click(screen.getByTestId("inbox-view-tickets"));
    expect(onViewChange).toHaveBeenCalledWith("tickets");
    fireEvent.click(screen.getByTestId("inbox-view-mentions"));
    expect(onViewChange).toHaveBeenCalledWith("mentions");
  });

  it("shows each assignee", () => {
    render(
      <InboxConversationListPane
        assigneeView="all"
        aiWorkflowFilter="all"
        onAiWorkflowFilterChange={vi.fn()}
        isConversationsLoading={false}
        conversations={conversations}
        selectedConversationId={null}
        readSyncConversationId={null}
        onSelectConversation={vi.fn()}
        getConversationIdentityLabel={() => "Visitor"}
      />
    );

    expect(screen.getByTestId("conversation-assignee-conv-1")).toHaveTextContent("BS");
    expect(screen.queryByTestId("conversation-assignee-conv-2")).not.toBeInTheDocument();
  });

  it("says when a view is empty", () => {
    render(
      <InboxConversationListPane
        assigneeView="mine"
        aiWorkflowFilter="all"
        onAiWorkflowFilterChange={vi.fn()}
        isConversationsLoading={false}
        conversations={[]}
        selectedConversationId={null}
        readSyncConversationId={null}
        onSelectConversation={vi.fn()}
        getConversationIdentityLabel={() => "Visitor"}
      />
    );
    expect(screen.getByTestId("inbox-empty-state")).toHaveTextContent(
      "No conversations assigned to you"
    );
  });

  function renderEmptyList(
    overrides: Partial<React.ComponentProps<typeof InboxConversationListPane>> = {}
  ) {
    render(
      <InboxConversationListPane
        assigneeView="all"
        aiWorkflowFilter="all"
        onAiWorkflowFilterChange={vi.fn()}
        isConversationsLoading={false}
        conversations={[]}
        selectedConversationId={null}
        readSyncConversationId={null}
        onSelectConversation={vi.fn()}
        getConversationIdentityLabel={() => "Visitor"}
        {...overrides}
      />
    );
  }

  it("points a member who can set up the workspace to the widget install", () => {
    renderEmptyList({ canInstallWidget: true });
    expect(screen.getByTestId("inbox-empty-state")).toHaveTextContent("No conversations yet");
    expect(screen.getByText(/send yourself a message from your site/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Install the widget" })).toHaveAttribute(
      "href",
      "/onboarding"
    );
  });

  it("shows only the title to a member who cannot set up the workspace", () => {
    renderEmptyList();
    expect(screen.getByTestId("inbox-empty-state")).toHaveTextContent("No conversations yet");
    expect(screen.queryByRole("link", { name: "Install the widget" })).not.toBeInTheDocument();
  });

  it("does not offer the install when a filter hides every conversation", () => {
    renderEmptyList({ canInstallWidget: true, aiWorkflowFilter: "handoff" });
    expect(screen.getByTestId("inbox-empty-state")).toHaveTextContent(
      "No conversations match this filter"
    );
    expect(screen.queryByRole("link", { name: "Install the widget" })).not.toBeInTheDocument();
  });
});
