import { describe, expect, it } from "vitest";
import { evaluateRouteMatch } from "@answel/types";

describe("evaluateRouteMatch", () => {
  it("matches relative routes against the current pathname", () => {
    expect(evaluateRouteMatch("/pricing", "https://example.com/pricing")).toEqual({
      matches: true,
      invalidRoute: false,
    });
  });

  it("matches wildcard absolute URLs", () => {
    expect(
      evaluateRouteMatch(
        "https://example.com/docs/*",
        "https://example.com/docs/widget?tab=tours"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
  });

  it("flags invalid absolute route patterns", () => {
    expect(evaluateRouteMatch("https://[", "https://example.com/docs")).toEqual({
      matches: false,
      invalidRoute: true,
    });
  });

  it("supports callers that want missing current URLs to soft-match", () => {
    expect(evaluateRouteMatch("/docs", undefined)).toEqual({
      matches: false,
      invalidRoute: false,
    });
    expect(evaluateRouteMatch("/docs", undefined, { matchWhenCurrentUrlMissing: true })).toEqual({
      matches: true,
      invalidRoute: false,
    });
  });
});
