import { describe, expect, it } from "vitest";
import { getErrorCode, getErrorMessage, normalizeUnknownError } from "./errorFeedback";

describe("normalizeUnknownError", () => {
  it("uses fallback when unknown values do not contain a usable message", () => {
    const normalized = normalizeUnknownError(undefined, {
      fallbackMessage: "Failed to save settings",
      nextAction: "Review your inputs and try again.",
    });

    expect(normalized).toEqual({
      message: "Failed to save settings",
      nextAction: "Review your inputs and try again.",
    });
  });

  it("prefers explicit error messages from Error instances", () => {
    const normalized = normalizeUnknownError(new Error("Request timed out"), {
      fallbackMessage: "Failed to save settings",
    });

    expect(normalized).toEqual({
      message: "Request timed out",
      nextAction: undefined,
    });
  });

  it("extracts message from object-like thrown values", () => {
    const normalized = normalizeUnknownError(
      { message: "Upload failed" },
      {
        fallbackMessage: "Failed to upload logo",
        nextAction: "Try a smaller image and retry.",
      }
    );

    expect(normalized).toEqual({
      message: "Upload failed",
      nextAction: "Try a smaller image and retry.",
    });
  });
});

class FakeConvexError extends Error {
  data: unknown;
  constructor(data: unknown) {
    super(`[CONVEX M(surveys:exportResponsesCsv)] [Request ID: 1] Server Error Uncaught ConvexError: ${JSON.stringify(data)}`);
    this.name = "ConvexError";
    this.data = data;
  }
}

describe("getErrorMessage", () => {
  it("reads the message of a ConvexError with code and message", () => {
    const error = new FakeConvexError({ code: "PERMISSION_DENIED", message: "Permission denied: data.export" });
    expect(getErrorMessage(error, "Failed to export")).toBe("Permission denied: data.export");
    expect(getErrorCode(error)).toBe("PERMISSION_DENIED");
  });

  it("reads a ConvexError whose data is a string", () => {
    expect(getErrorMessage(new FakeConvexError("Survey not found"), "Failed")).toBe("Survey not found");
  });

  it("falls back for a ConvexError without a readable message", () => {
    expect(getErrorMessage(new FakeConvexError({ code: "X" }), "Failed to save")).toBe("Failed to save");
  });

  it("falls back for a masked server error", () => {
    const error = new Error("[CONVEX M(snippets:create)] [Request ID: 2] Server Error\n  Called by client");
    expect(getErrorMessage(error, "Failed to save snippet")).toBe("Failed to save snippet");
    expect(getErrorCode(error)).toBeUndefined();
  });

  it("keeps plain client-side error messages", () => {
    expect(getErrorMessage(new Error("Network unavailable"), "Failed")).toBe("Network unavailable");
  });
});
