import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import { getErrorMessage } from "../src/internal/errorMessage";

describe("getErrorMessage", () => {
  it("reads the message of a user-facing ConvexError", () => {
    const error = new ConvexError({ code: "PERMISSION_DENIED", message: "Permission denied" });
    expect(getErrorMessage(error, "Fallback")).toBe("Permission denied");
  });

  it("reads a ConvexError carrying a string", () => {
    expect(getErrorMessage(new ConvexError("Survey not found"), "Fallback")).toBe("Survey not found");
  });

  it("hides a masked Convex server error", () => {
    const error = new Error("[CONVEX M(surveys:exportResponsesCsv)] [Request ID: abc] Server Error");
    expect(getErrorMessage(error, "Fallback")).toBe("Fallback");
  });

  it("keeps a plain client-side error message", () => {
    expect(getErrorMessage(new Error("Network unavailable"), "Fallback")).toBe("Network unavailable");
  });

  it("falls back for an empty or unknown error", () => {
    expect(getErrorMessage(new ConvexError({ code: "X" }), "Fallback")).toBe("Fallback");
    expect(getErrorMessage(undefined, "Fallback")).toBe("Fallback");
  });
});
