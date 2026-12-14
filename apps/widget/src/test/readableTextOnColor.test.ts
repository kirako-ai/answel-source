import { describe, expect, it } from "vitest";
import { readableTextOnColor } from "../hooks/useWidgetSettings";

describe("readableTextOnColor", () => {
  it("keeps white text on dark or saturated colors", () => {
    expect(readableTextOnColor("#792cd4")).toBe("white");
    expect(readableTextOnColor("#0a0a0a")).toBe("white");
    expect(readableTextOnColor("#1d4ed8")).toBe("white");
  });

  it("switches to dark text on light colors", () => {
    expect(readableTextOnColor("#ffffff")).toBe("#0a0a0a");
    expect(readableTextOnColor("#f4f4f5")).toBe("#0a0a0a");
    expect(readableTextOnColor("#fde047")).toBe("#0a0a0a");
    expect(readableTextOnColor("#FFF")).toBe("#0a0a0a");
  });

  it("falls back to white for values it cannot read", () => {
    expect(readableTextOnColor("rgb(255, 255, 255)")).toBe("white");
    expect(readableTextOnColor("")).toBe("white");
  });
});
