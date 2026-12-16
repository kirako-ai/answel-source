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

  it("ignores query strings and fragments when the pattern has no question mark", () => {
    expect(
      evaluateRouteMatch(
        "*/pricing.html",
        "https://example.com/pricing.html?utm_source=newsletter#faq"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "*/pricing.html",
        "https://example.com/fr/pricing.html#top"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "/pricing/*.html",
        "https://example.com/pricing/pro.html?utm_source=x#plans"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "https://example.com/pricing.html",
        "https://example.com/pricing.html?utm_source=x#plans"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "*/pricing.html",
        "https://example.com/about.html?ref=/pricing.html"
      )
    ).toEqual({
      matches: false,
      invalidRoute: false,
    });
  });

  it("still compares the query string when the pattern explicitly includes a question mark", () => {
    expect(
      evaluateRouteMatch(
        "*/pricing.html?plan=pro*",
        "https://example.com/pricing.html?plan=pro&utm_source=x#top"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "*/pricing.html?plan=pro",
        "https://example.com/pricing.html?plan=free"
      )
    ).toEqual({
      matches: false,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "/pricing.html?plan=pro",
        "https://example.com/pricing.html"
      )
    ).toEqual({
      matches: false,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "https://example.com/pricing.html?plan=pro",
        "https://example.com/pricing.html?plan=pro#faq"
      )
    ).toEqual({
      matches: true,
      invalidRoute: false,
    });
    expect(
      evaluateRouteMatch(
        "https://example.com/pricing.html?plan=pro",
        "https://example.com/pricing.html?plan=starter"
      )
    ).toEqual({
      matches: false,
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
