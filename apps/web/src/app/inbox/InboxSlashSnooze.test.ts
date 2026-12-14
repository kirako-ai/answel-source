import { describe, expect, it } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import {
  applySlashSnippet,
  filterSlashSnippets,
  getSlashTrigger,
} from "./InboxSlashSnippetMenu";
import { formatSnoozeUntil, getSnoozeOptions } from "./InboxSnoozeMenu";
import type { InboxSnippet } from "./inboxRenderTypes";

const snippet = (name: string, content: string, shortcut?: string): InboxSnippet => ({
  _id: name as Id<"snippets">,
  name,
  content,
  shortcut,
});

describe("slash snippet trigger", () => {
  it("detects a trailing slash at the start or after whitespace", () => {
    expect(getSlashTrigger("/")).toEqual({ start: 0, query: "" });
    expect(getSlashTrigger("Hi there /pric")).toEqual({ start: 9, query: "pric" });
    expect(getSlashTrigger("see https://a.com/path")).toBeNull();
    expect(getSlashTrigger("/pricing and more")).toBeNull();
  });

  it("filters on name, shortcut and content, capped at 6", () => {
    const snippets = [
      snippet("Pricing", "Our plans start at 9", "price"),
      snippet("Refund", "Refunds within 14 days"),
      ...Array.from({ length: 8 }, (_, i) => snippet(`Plan ${i}`, "plan text")),
    ];
    expect(filterSlashSnippets(snippets, "price").map((s) => s.name)).toEqual(["Pricing"]);
    expect(filterSlashSnippets(snippets, "refunds")).toHaveLength(1);
    expect(filterSlashSnippets(snippets, "")).toHaveLength(6);
  });

  it("replaces the /query with the snippet content", () => {
    const trigger = getSlashTrigger("Hello /pri")!;
    expect(applySlashSnippet("Hello /pri", trigger, snippet("P", "Our pricing"))).toBe(
      "Hello Our pricing"
    );
  });
});

describe("snooze options", () => {
  it("offers 18:00 before 18:00 and 20:00 after, then tomorrow and next Monday", () => {
    const morning = getSnoozeOptions(new Date(2026, 11, 14, 10, 5)); // Monday
    expect(morning.map((o) => o.id)).toEqual(["hour", "later-today", "tomorrow", "next-monday"]);
    expect(morning[1].at.getHours()).toBe(18);
    expect(morning[3].at.getDate()).toBe(21);
    expect(morning[3].at.getHours()).toBe(9);

    const evening = getSnoozeOptions(new Date(2026, 11, 14, 19, 0));
    expect(evening[1].at.getHours()).toBe(20);
  });

  it("finds Monday from a Sunday", () => {
    const options = getSnoozeOptions(new Date(2026, 11, 13, 10, 0)); // Sunday
    expect(options[options.length - 1].at.getDate()).toBe(14);
  });
});

describe("snooze wake-up label", () => {
  const now = new Date(2026, 11, 14, 10, 5); // Monday

  it("shows the time alone today, then Tomorrow, then the weekday", () => {
    expect(formatSnoozeUntil(new Date(2026, 11, 14, 18, 0), now)).toBe("18:00");
    expect(formatSnoozeUntil(new Date(2026, 11, 15, 9, 0), now)).toBe("Tomorrow 09:00");
    expect(formatSnoozeUntil(new Date(2026, 11, 17, 9, 0), now)).toBe("Thu 09:00");
  });

  it("adds the date a week or more ahead", () => {
    expect(formatSnoozeUntil(new Date(2026, 11, 21, 9, 0), now)).toBe("21 Dec 09:00");
  });
});
