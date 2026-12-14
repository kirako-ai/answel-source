import { describe, expect, it } from "vitest";
import { canTalkToHuman } from "./helpers";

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
