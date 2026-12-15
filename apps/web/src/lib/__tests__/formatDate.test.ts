import { describe, expect, it } from "vitest";
import { formatLongDate, formatMediumDate, formatShortDate } from "../formatDate";

describe("formatDate", () => {
  const DEC_28_2026 = Date.UTC(2026, 11, 28, 12, 0, 0);

  it("formats long dates in English (en-US)", () => {
    expect(formatLongDate(DEC_28_2026, { timeZone: "UTC" })).toBe("December 28, 2026");
  });

  it("formats medium dates in English (en-US)", () => {
    expect(formatMediumDate(DEC_28_2026)).toMatch(/^Dec 2[789], 2026$/);
  });

  it("formats short dates in English (en-US)", () => {
    expect(formatShortDate(DEC_28_2026)).toMatch(/^Dec 2[789]$/);
  });
});
