import { beforeEach, describe, expect, it } from "vitest";
import { getHelpCenterViewerKey } from "./helpCenterViewerKey";

describe("getHelpCenterViewerKey", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("creates a random key once and keeps it", () => {
    const key = getHelpCenterViewerKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(getHelpCenterViewerKey()).toBe(key);
  });

  it("replaces a malformed stored key", () => {
    window.localStorage.setItem("answel_help_center_viewer", "bad key!");
    expect(getHelpCenterViewerKey()).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });
});
