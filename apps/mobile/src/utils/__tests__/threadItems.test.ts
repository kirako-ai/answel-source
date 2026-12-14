import { describe, expect, it } from "vitest";
import { buildThreadItems, getNoteSegments } from "../threadItems";
import { getNotificationNavigationTarget } from "../notificationRouting";

describe("thread items", () => {
  it("interleaves messages and internal notes by time", () => {
    const items = buildThreadItems(
      [
        { _id: "m1", createdAt: 1 },
        { _id: "m2", createdAt: 3 },
      ],
      [{ _id: "n1", createdAt: 2 }]
    );
    expect(items.map((item) => item.key)).toEqual(["message-m1", "note-n1", "message-m2"]);
  });

  it("shows mentioned teammates as chips", () => {
    expect(
      getNoteSegments({
        content: "@Alice Martin and @Bob, please check",
        mentions: [
          { userId: "u_bob", name: "Bob" },
          { userId: "u_alice", name: "Alice Martin" },
        ],
      })
    ).toEqual([
      { type: "mention", text: "@Alice Martin", userId: "u_alice" },
      { type: "text", text: " and " },
      { type: "mention", text: "@Bob", userId: "u_bob" },
      { type: "text", text: ", please check" },
    ]);
  });

  it("opens the conversation or the ticket of a mention notification", () => {
    expect(getNotificationNavigationTarget({ type: "mention", conversationId: "conv_1" })).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "conv_1" },
    });
    expect(getNotificationNavigationTarget({ type: "mention", ticketId: "ticket_1" })).toEqual({
      pathname: "/inbox",
      params: { ticketId: "ticket_1" },
    });
  });
});
