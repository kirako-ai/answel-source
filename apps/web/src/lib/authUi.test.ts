import { describe, expect, it } from "vitest";
import { getPostAuthPath } from "./authUi";

describe("getPostAuthPath", () => {
  it("returns to the invitation page when asked", () => {
    expect(getPostAuthPath("?next=%2Finvite%2Faccept")).toBe("/invite/accept");
  });

  it("returns to the consent page of an OAuth authorization request", () => {
    const next = `/oauth/consent?request=${"a1B2".repeat(8)}`;
    expect(getPostAuthPath(`?next=${encodeURIComponent(next)}`)).toBe(next);
    for (const other of [
      "/oauth/consent",
      "/oauth/consent?request=short",
      `/oauth/consent?request=${"a".repeat(32)}&x=1`,
      `//evil.example/oauth/consent?request=${"a".repeat(32)}`,
    ]) {
      expect(getPostAuthPath(`?next=${encodeURIComponent(other)}`)).toBe("/");
    }
  });

  it("goes home for any other target, to avoid open redirects", () => {
    expect(getPostAuthPath("")).toBe("/");
    expect(getPostAuthPath("?next=https%3A%2F%2Fevil.example")).toBe("/");
    expect(getPostAuthPath("?next=%2F%2Fevil.example")).toBe("/");
    expect(getPostAuthPath("?next=%2Fsettings")).toBe("/");
  });
});
