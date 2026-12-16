import { describe, expect, it } from "vitest";
import { evaluateRouteMatch } from "@answel/types";

/** Shared URL pattern matching with query strings and fragments (#484). */
describe("evaluateRouteMatch", () => {
  it("ignores query parameters and fragments when the pattern has no ?", () => {
    expect(
      evaluateRouteMatch(
        "*/pricing.html",
        "https://example.com/pricing.html?utm_source=launch&utm_medium=social#plans"
      )
    ).toEqual({ matches: true, invalidRoute: false });

    expect(
      evaluateRouteMatch("*/pricing.html", "https://example.com/pricing.html#faq")
    ).toEqual({ matches: true, invalidRoute: false });

    expect(
      evaluateRouteMatch("/docs/*.html", "https://example.com/docs/setup.html?ref=nav")
    ).toEqual({ matches: true, invalidRoute: false });

    expect(
      evaluateRouteMatch(
        "https://example.com/*/pricing.html",
        "https://example.com/fr/pricing.html?utm_source=email#top"
      )
    ).toEqual({ matches: true, invalidRoute: false });

    expect(
      evaluateRouteMatch("*/pricing.html", "https://example.com/home?next=/pricing.html")
    ).toEqual({ matches: false, invalidRoute: false });
  });

  it("matches against the query string when the pattern contains ?", () => {
    expect(
      evaluateRouteMatch(
        "*/pricing.html?plan=pro*",
        "https://example.com/pricing.html?plan=pro&utm_source=email#top"
      )
    ).toEqual({ matches: true, invalidRoute: false });

    expect(
      evaluateRouteMatch("*/pricing.html?plan=pro", "https://example.com/pricing.html?plan=free")
    ).toEqual({ matches: false, invalidRoute: false });

    expect(
      evaluateRouteMatch("*/pricing.html?plan=pro", "https://example.com/pricing.html")
    ).toEqual({ matches: false, invalidRoute: false });

    expect(
      evaluateRouteMatch(
        "https://example.com/pricing.html?plan=pro",
        "https://example.com/pricing.html?plan=pro#plans"
      )
    ).toEqual({ matches: true, invalidRoute: false });
  });
});
