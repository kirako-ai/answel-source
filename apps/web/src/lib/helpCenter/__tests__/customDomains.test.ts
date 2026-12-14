// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  HELP_CENTER_BASE_PATH_HEADER,
  HELP_CENTER_ORIGIN_HEADER,
  buildCustomDomainRedirectUrl,
  isCustomDomainCandidate,
  resolveHelpCenterBasePath,
  resolveHelpCenterWorkspace,
} from "../routing";

/** Custom domains of the public help center (#190): host resolution, redirects, canonical URLs. */

const lookups = vi.hoisted(() => ({
  identifierByHost: new Map<string, string>(),
  hostByIdentifier: new Map<string, string>(),
  hostCalls: [] as string[],
  failingHosts: new Set<string>(),
}));

vi.mock("@/lib/helpCenter/customDomains", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../customDomains")>()),
  lookupCustomDomainIdentifier: vi.fn(async (host: string) => {
    lookups.hostCalls.push(host);
    if (lookups.failingHosts.has(host)) {
      return undefined;
    }
    return lookups.identifierByHost.get(host) ?? null;
  }),
  lookupActiveCustomDomain: vi.fn(
    async (identifier: string) => lookups.hostByIdentifier.get(identifier) ?? null
  ),
}));

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));

const HELP_URL = new URL("https://help.answel.com");

describe("isCustomDomainCandidate", () => {
  it("looks up only hosts outside answel's domain", () => {
    expect(isCustomDomainCandidate("help.client.com", HELP_URL)).toBe(true);
    expect(isCustomDomainCandidate("Help.Client.com:443", HELP_URL)).toBe(true);
    expect(isCustomDomainCandidate("help.answel.com", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("app.answel.com", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("answel.com", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("localhost:3000", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("web", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("10.0.1.7:3000", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate("[::1]:3000", HELP_URL)).toBe(false);
    expect(isCustomDomainCandidate(null, HELP_URL)).toBe(false);
  });

  it("is off without a help host", () => {
    expect(isCustomDomainCandidate("help.client.com", null)).toBe(false);
  });
});

describe("resolveHelpCenterWorkspace on a custom domain", () => {
  it("serves the help center at the root of the custom domain", () => {
    expect(
      resolveHelpCenterWorkspace("help.client.com", "/articles/setup", HELP_URL, "acme")
    ).toEqual({
      kind: "help-center",
      identifier: "acme",
      internalPath: "/hc/acme/articles/setup",
      basePathTemplate: "/",
      origin: "https://help.client.com",
    });
    expect(resolveHelpCenterWorkspace("help.client.com", "/", HELP_URL, "acme")).toMatchObject({
      internalPath: "/hc/acme",
    });
    expect(
      resolveHelpCenterWorkspace("help.client.com", "/robots.txt", HELP_URL, "acme")
    ).toMatchObject({ internalPath: "/hc/acme/robots.txt" });
    expect(
      resolveHelpCenterWorkspace("help.client.com", "/sitemap.xml", HELP_URL, "acme")
    ).toMatchObject({ internalPath: "/hc/acme/sitemap.xml" });
  });

  it("keeps another help center out of reach from a custom domain", () => {
    expect(
      resolveHelpCenterWorkspace("help.client.com", "/hc/globex", HELP_URL, "acme")
    ).toMatchObject({ internalPath: "/hc/acme/hc/globex" });
  });

  it("never treats answel hosts as custom domains", () => {
    expect(resolveHelpCenterWorkspace("app.answel.com", "/inbox", HELP_URL, "acme")).toEqual({
      kind: "app",
    });
  });

  it("gives an empty base path, so links and canonical URLs sit at the root", () => {
    expect(resolveHelpCenterBasePath("/", "acme")).toBe("");
  });
});

describe("buildCustomDomainRedirectUrl", () => {
  it("keeps the page path and the query string", () => {
    expect(buildCustomDomainRedirectUrl("/acme/articles/setup", "?ref=1", "help.client.com")).toBe(
      "https://help.client.com/articles/setup?ref=1"
    );
    expect(buildCustomDomainRedirectUrl("/acme", "", "help.client.com")).toBe(
      "https://help.client.com/"
    );
  });
});

describe("middleware", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_HELP_CENTER_URL", "https://help.answel.com");
    lookups.identifierByHost.clear();
    lookups.hostByIdentifier.clear();
    lookups.hostCalls.length = 0;
    lookups.failingHosts.clear();
  });

  async function run(url: string) {
    const { middleware } = await import("../../../middleware");
    const parsed = new URL(url);
    return await middleware(
      new NextRequest(url, { headers: { host: parsed.host, [HELP_CENTER_ORIGIN_HEADER]: "https://evil.test" } })
    );
  }

  it("rewrites an active custom domain to its help center", async () => {
    lookups.identifierByHost.set("help.client.com", "acme");
    const response = await run("https://help.client.com/articles/setup");
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://help.client.com/hc/acme/articles/setup"
    );
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_BASE_PATH_HEADER}`)).toBe("/");
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_ORIGIN_HEADER}`)).toBe(
      "https://help.client.com"
    );
  });

  it("serves a waiting page on a host that is not an active custom domain", async () => {
    const response = await run("https://unknown.example.com/login");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("300");
    expect(response.headers.get("x-middleware-next")).toBeNull();
    expect(await response.text()).toContain("This help center is being set up");
    expect(lookups.hostCalls).toEqual(["unknown.example.com"]);
  });

  it("serves the request as before when the lookup fails", async () => {
    lookups.failingHosts.add("help.client.com");
    const response = await run("https://help.client.com/login");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("does not look up the app host", async () => {
    await run("https://app.answel.com/inbox");
    expect(lookups.hostCalls).toEqual([]);
  });

  it("redirects the shared address permanently once the custom domain is active", async () => {
    lookups.hostByIdentifier.set("acme", "help.client.com");
    const response = await run("https://help.answel.com/acme/articles/setup?q=1");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://help.client.com/articles/setup?q=1");
  });

  it("serves the shared address while no custom domain is active", async () => {
    const response = await run("https://help.answel.com/acme/articles/setup");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://help.answel.com/hc/acme/articles/setup"
    );
  });
});

describe("canonical URLs on a custom domain", () => {
  it("builds absolute URLs and links on the custom domain", async () => {
    requestHeaders.current = new Headers({
      host: "help.client.com",
      [HELP_CENTER_BASE_PATH_HEADER]: "/",
      [HELP_CENTER_ORIGIN_HEADER]: "https://help.client.com",
    });
    const { getHelpCenterRequestContext } = await import("../data");
    const context = await getHelpCenterRequestContext("acme");
    expect(context.basePath).toBe("");
    expect(context.links.home()).toBe("/");
    expect(context.absoluteUrl(context.links.article("setup"))).toBe(
      "https://help.client.com/articles/setup"
    );
    expect(context.absoluteUrl(context.links.sitemap())).toBe(
      "https://help.client.com/sitemap.xml"
    );
  });
});
