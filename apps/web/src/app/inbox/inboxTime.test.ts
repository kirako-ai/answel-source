import { describe, expect, it } from "vitest";
import { formatInboxTimestamp } from "./inboxTime";

const now = new Date(2026, 11, 14, 18, 30, 0).getTime();

describe("formatInboxTimestamp", () => {
  it("is relative for the last hours", () => {
    expect(formatInboxTimestamp(now - 10_000, now)).toBe("Just now");
    expect(formatInboxTimestamp(now - 5 * 60_000, now)).toBe("5m");
    expect(formatInboxTimestamp(now - 2 * 3_600_000, now)).toBe("2h");
  });

  it("names yesterday and shows older days as a short date", () => {
    expect(formatInboxTimestamp(new Date(2026, 11, 13, 23, 0).getTime(), now)).toBe("Yesterday");
    expect(formatInboxTimestamp(new Date(2026, 11, 12, 10, 0).getTime(), now)).toBe("Dec 12");
    expect(formatInboxTimestamp(new Date(2025, 5, 3, 10, 0).getTime(), now)).toBe("Jun 3, 2025");
  });
});
