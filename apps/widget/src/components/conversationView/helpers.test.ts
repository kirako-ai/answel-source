import { describe, expect, it } from "vitest";
import {
  canTalkToHuman,
  formatDayLabel,
  isComposerSendKey,
  isSameDay,
  startsMessageGroup,
} from "./helpers";

describe("canTalkToHuman", () => {
  it("offers the button while the AI agent is on and the conversation is not handed off", () => {
    expect(canTalkToHuman(true, "none")).toBe(true);
    expect(canTalkToHuman(true, "ai_handled")).toBe(true);
    expect(canTalkToHuman(true, undefined)).toBe(true);
  });

  it("hides it once the conversation is handed off, so a click cannot double the message (#304)", () => {
    expect(canTalkToHuman(true, "handoff")).toBe(false);
  });

  it("hides it when the AI agent is off", () => {
    expect(canTalkToHuman(false, "none")).toBe(false);
    expect(canTalkToHuman(undefined, "none")).toBe(false);
  });
});

describe("thread grouping and labels", () => {
  const at = (iso: string) => new Date(iso).getTime();

  it("labels today, yesterday, then the date", () => {
    const now = at("2026-12-17T15:00:00");
    const labels = { today: "Today", yesterday: "Yesterday" };
    expect(formatDayLabel(at("2026-12-17T08:00:00"), "en", labels, now)).toBe("Today");
    expect(formatDayLabel(at("2026-12-16T23:59:00"), "en", labels, now)).toBe("Yesterday");
    expect(formatDayLabel(at("2026-12-10T10:00:00"), "en", labels, now)).toMatch(/Dec/);
    expect(formatDayLabel(at("2025-12-10T10:00:00"), "en", labels, now)).toMatch(/2025/);
  });

  it("starts a group on a new sender, after five minutes or on a new day", () => {
    const message = (senderType: string, senderId: string, iso: string) => ({
      senderType,
      senderId,
      _creationTime: at(iso),
    });
    const messages = [
      message("visitor", "v1", "2026-12-17T14:00:00"),
      message("visitor", "v1", "2026-12-17T14:02:00"),
      message("agent", "a1", "2026-12-17T14:03:00"),
      message("agent", "a1", "2026-12-17T14:10:00"),
    ];
    expect(messages.map((_, index) => startsMessageGroup(messages, index))).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(isSameDay(at("2026-12-17T00:01:00"), at("2026-12-17T23:59:00"))).toBe(true);
  });
});

describe("isComposerSendKey", () => {
  it("sends on Enter, adds a line on Shift+Enter, waits while an input method composes", () => {
    expect(isComposerSendKey({ key: "Enter", shiftKey: false })).toBe(true);
    expect(isComposerSendKey({ key: "Enter", shiftKey: true })).toBe(false);
    expect(isComposerSendKey({ key: "Enter", shiftKey: false, isComposing: true })).toBe(false);
    expect(isComposerSendKey({ key: "a", shiftKey: false })).toBe(false);
  });
});
