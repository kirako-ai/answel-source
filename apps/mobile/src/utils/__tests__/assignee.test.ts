import { describe, expect, it } from "vitest";
import { getAssigneeInitials, getAssigneeName, toInboxAssigneeFilter } from "../assignee";

describe("assignee helpers", () => {
  it("turns an inbox view into the listForInbox assignee filter", () => {
    expect(toInboxAssigneeFilter("all")).toBeUndefined();
    expect(toInboxAssigneeFilter("mine")).toBe("me");
    expect(toInboxAssigneeFilter("unassigned")).toBe("unassigned");
  });

  it("shows the assignee's name, else their email", () => {
    expect(getAssigneeName({ name: "Alice Martin", email: "alice@example.com" })).toBe(
      "Alice Martin"
    );
    expect(getAssigneeName({ name: null, email: "bob@example.com" })).toBe("bob@example.com");
    expect(getAssigneeName({})).toBe("Former member");
  });

  it("builds initials for the avatar", () => {
    expect(getAssigneeInitials({ name: "Alice Martin" })).toBe("AM");
    expect(getAssigneeInitials({ name: "alice" })).toBe("A");
    expect(getAssigneeInitials({ email: "bob@example.com" })).toBe("B");
    expect(getAssigneeInitials({})).toBe("?");
  });
});
