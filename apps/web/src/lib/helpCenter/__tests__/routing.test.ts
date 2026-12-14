import { describe, expect, it } from "vitest";
import {
  buildPublicHelpCenterUrl,
  getConfiguredHelpCenterUrl,
  helpCenterLinks,
  resolveHelpCenterBasePath,
  resolveHelpCenterWorkspace,
} from "../routing";

const HELP_URL = new URL("https://help.answel.com");

describe("getConfiguredHelpCenterUrl", () => {
  it("parses a valid URL and ignores empty or invalid values", () => {
    expect(getConfiguredHelpCenterUrl("https://help.answel.com")?.host).toBe("help.answel.com");
    expect(getConfiguredHelpCenterUrl("  ")).toBeNull();
    expect(getConfiguredHelpCenterUrl(undefined)).toBeNull();
    expect(getConfiguredHelpCenterUrl("not a url")).toBeNull();
  });
});

describe("resolveHelpCenterWorkspace", () => {
  it("maps help host paths to the internal routes", () => {
    expect(resolveHelpCenterWorkspace("help.answel.com", "/acme/articles/setup", HELP_URL)).toEqual(
      {
        kind: "help-center",
        identifier: "acme",
        internalPath: "/hc/acme/articles/setup",
        basePathTemplate: "/{helpCenter}",
        origin: "https://help.answel.com",
      }
    );
  });

  it("matches the help host case-insensitively and lowercases the identifier", () => {
    const resolution = resolveHelpCenterWorkspace("Help.Answel.com", "/Acme", HELP_URL);
    expect(resolution).toMatchObject({ kind: "help-center", identifier: "acme" });
  });

  it("serves the host-level robots.txt and the help host root", () => {
    expect(resolveHelpCenterWorkspace("help.answel.com", "/robots.txt", HELP_URL)).toMatchObject({
      kind: "help-center",
      identifier: null,
      internalPath: "/hc/robots.txt",
    });
    expect(resolveHelpCenterWorkspace("help.answel.com", "/", HELP_URL)).toMatchObject({
      kind: "help-center",
      identifier: null,
      internalPath: "/hc",
    });
  });

  it("leaves app routes to the app, including the admin preview", () => {
    expect(resolveHelpCenterWorkspace("app.answel.com", "/inbox", HELP_URL)).toEqual({
      kind: "app",
    });
    expect(resolveHelpCenterWorkspace("app.answel.com", "/help/setup", HELP_URL)).toEqual({
      kind: "app",
    });
    expect(resolveHelpCenterWorkspace("app.answel.com", "/hcx", HELP_URL)).toEqual({
      kind: "app",
    });
  });

  it("hides the internal routes on other hosts when a help host is configured", () => {
    expect(resolveHelpCenterWorkspace("app.answel.com", "/hc/acme", HELP_URL)).toEqual({
      kind: "not-found",
    });
  });

  it("serves the internal routes in place without a help host", () => {
    expect(resolveHelpCenterWorkspace("localhost:3000", "/hc/acme/search", null)).toEqual({
      kind: "help-center",
      identifier: "acme",
      internalPath: "/hc/acme/search",
      basePathTemplate: "/hc/{helpCenter}",
      origin: null,
    });
  });

  it("survives malformed percent-encoding", () => {
    expect(resolveHelpCenterWorkspace("help.answel.com", "/%E0%A4%A", HELP_URL)).toMatchObject({
      kind: "help-center",
    });
  });
});

describe("public help center URLs", () => {
  it("builds the public URL with or without a help host", () => {
    expect(buildPublicHelpCenterUrl("acme", "", HELP_URL)).toBe("https://help.answel.com/acme");
    expect(buildPublicHelpCenterUrl("acme", "articles/setup", HELP_URL)).toBe(
      "https://help.answel.com/acme/articles/setup"
    );
    expect(buildPublicHelpCenterUrl("acme", "/articles/setup", null)).toBe(
      "/hc/acme/articles/setup"
    );
  });

  it("fills the base path template with the stored identifier", () => {
    expect(resolveHelpCenterBasePath("/{helpCenter}", "acme")).toBe("/acme");
    expect(resolveHelpCenterBasePath("/hc/{helpCenter}", "acme")).toBe("/hc/acme");
    expect(resolveHelpCenterBasePath("", "acme")).toBe("");
  });

  it("builds page links under the base path and encodes slugs", () => {
    const links = helpCenterLinks("/acme");
    expect(links.home()).toBe("/acme");
    expect(links.article("set up")).toBe("/acme/articles/set%20up");
    expect(links.collection("billing")).toBe("/acme/collections/billing");
    expect(links.search()).toBe("/acme/search");
    expect(links.search("reset password")).toBe("/acme/search?q=reset%20password");
    expect(links.sitemap()).toBe("/acme/sitemap.xml");
    expect(helpCenterLinks("").home()).toBe("/");
  });
});
