import { describe, expect, it } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { buildSearchArgs, isSearchActive, toSearchAssignee } from "../inboxSearch";

const workspaceId = "ws_1" as Id<"workspaces">;
const member = "user_bob" as Id<"users">;

describe("mobile inbox search", () => {
  it("keeps the plain list for status and the All/Mine/Unassigned views alone", () => {
    expect(isSearchActive({ text: "", assignee: "all" })).toBe(false);
    expect(isSearchActive({ text: "  ", status: "open", assignee: "mine" })).toBe(false);
    expect(buildSearchArgs(workspaceId, { text: "", assignee: "unassigned" })).toBeNull();
  });

  it("searches as soon as there is text or a filter the list cannot apply", () => {
    expect(isSearchActive({ text: "refund", assignee: "all" })).toBe(true);
    expect(isSearchActive({ text: "", assignee: "all", channel: "email" })).toBe(true);
    expect(isSearchActive({ text: "", assignee: member })).toBe(true);
  });

  it("builds the query arguments with every filter", () => {
    expect(
      buildSearchArgs(workspaceId, {
        text: " refund ",
        status: "closed",
        assignee: "mine",
        channel: "chat",
        tagId: "tag_vip" as Id<"tags">,
        lastMessageFrom: 42,
      })
    ).toEqual({
      workspaceId,
      text: "refund",
      status: "closed",
      assignee: "me",
      channel: "chat",
      tagId: "tag_vip",
      lastMessageFrom: 42,
    });
  });

  it("maps the assignee filter", () => {
    expect(toSearchAssignee("all")).toBeUndefined();
    expect(toSearchAssignee("mine")).toBe("me");
    expect(toSearchAssignee("unassigned")).toBe("unassigned");
    expect(toSearchAssignee(member)).toBe(member);
  });
});
