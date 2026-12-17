// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Id } from "@answel/convex/dataModel";
import type { PublicHelpCenter } from "../data";
import { resolveDocumentLanguage } from "../htmlLanguage";
import {
  HELP_CENTER_IDENTIFIER_HEADER,
  HELP_CENTER_LANGUAGE_HEADER,
  extractHelpCenterPathLanguage,
} from "../routing";

/** Public help center `<html lang>` follows the served page language (#483). */

vi.mock("@/lib/helpCenter/customDomains", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../customDomains")>()),
  lookupCustomDomainIdentifier: vi.fn(async (host: string) =>
    host === "help.client.com" ? "acme" : null
  ),
  lookupActiveCustomDomain: vi.fn(async () => null),
}));

function makeHelpCenter(overrides: Partial<PublicHelpCenter> = {}): PublicHelpCenter {
  return {
    workspaceId: "ws_1" as Id<"workspaces">,
    name: "Acme",
    slug: "acme",
    accessPolicy: "public",
    defaultLanguage: "en",
    languages: ["en", "fr"],
    ...overrides,
  };
}

describe("extractHelpCenterPathLanguage", () => {
  it("extracts supported language prefixes after the help center slug", () => {
    expect(extractHelpCenterPathLanguage("/hc/acme/fr")).toBe("fr");
    expect(extractHelpCenterPathLanguage("/hc/acme/fr/articles/remboursements")).toBe("fr");
    expect(extractHelpCenterPathLanguage("/hc/acme/de/collections/facturation")).toBe("de");
    expect(extractHelpCenterPathLanguage("/hc/acme/es/search")).toBe("es");
  });

  it("returns null for default-language paths and unknown segments", () => {
    expect(extractHelpCenterPathLanguage("/hc/acme")).toBeNull();
    expect(extractHelpCenterPathLanguage("/hc/acme/articles/setup")).toBeNull();
    expect(extractHelpCenterPathLanguage("/hc/acme/collections/billing")).toBeNull();
    expect(extractHelpCenterPathLanguage("/hc/acme/search")).toBeNull();
    expect(extractHelpCenterPathLanguage("/hc/acme/FR/articles/setup")).toBeNull();
    expect(extractHelpCenterPathLanguage("/inbox")).toBeNull();
  });
});

describe("resolveDocumentLanguage", () => {
  it("returns en for non-help-center requests without querying Convex", async () => {
    const loader = vi.fn();
    const lang = await resolveDocumentLanguage(new Headers(), loader);
    expect(lang).toBe("en");
    expect(loader).not.toHaveBeenCalled();
  });

  it("returns fr for a French prefixed page on an English-default help center", async () => {
    const headers = new Headers({
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
      [HELP_CENTER_LANGUAGE_HEADER]: "fr",
    });
    const lang = await resolveDocumentLanguage(headers, async () => makeHelpCenter());
    expect(lang).toBe("fr");
  });

  it("returns fr for an unprefixed page on a French-default help center", async () => {
    const headers = new Headers({
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
    });
    const lang = await resolveDocumentLanguage(headers, async () =>
      makeHelpCenter({ defaultLanguage: "fr", languages: ["fr", "en"] })
    );
    expect(lang).toBe("fr");
  });

  it("falls back to the default language when the requested language is not published", async () => {
    const headers = new Headers({
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
      [HELP_CENTER_LANGUAGE_HEADER]: "de",
    });
    const lang = await resolveDocumentLanguage(headers, async () =>
      makeHelpCenter({ defaultLanguage: "fr", languages: ["fr"] })
    );
    expect(lang).toBe("fr");
  });

  it("returns en for restricted help centers whose notice is rendered in English", async () => {
    const headers = new Headers({
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
      [HELP_CENTER_LANGUAGE_HEADER]: "fr",
    });
    const lang = await resolveDocumentLanguage(headers, async () =>
      makeHelpCenter({ accessPolicy: "restricted" })
    );
    expect(lang).toBe("en");
  });

  it("falls back to the URL language segment if loading the help center fails", async () => {
    const headers = new Headers({
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
      [HELP_CENTER_LANGUAGE_HEADER]: "fr",
    });
    const lang = await resolveDocumentLanguage(headers, async () => {
      throw new Error("network error");
    });
    expect(lang).toBe("fr");
  });
});

describe("middleware help center language headers", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_HELP_CENTER_URL", "https://help.answel.com");
  });

  async function runMiddleware(url: string, extraHeaders: Record<string, string> = {}) {
    const { middleware } = await import("../../../middleware");
    const parsed = new URL(url);
    return await middleware(
      new NextRequest(url, { headers: { host: parsed.host, ...extraHeaders } })
    );
  }

  it("forwards identifier and language on a localized help host URL", async () => {
    const response = await runMiddleware("https://help.answel.com/acme/fr/articles/remboursements");
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_IDENTIFIER_HEADER}`)).toBe(
      "acme"
    );
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_LANGUAGE_HEADER}`)).toBe("fr");
  });

  it("forwards identifier and language on a localized custom domain URL", async () => {
    const response = await runMiddleware("https://help.client.com/fr/articles/remboursements");
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_IDENTIFIER_HEADER}`)).toBe(
      "acme"
    );
    expect(response.headers.get(`x-middleware-request-${HELP_CENTER_LANGUAGE_HEADER}`)).toBe("fr");
  });

  it("strips spoofed help center language headers on default-language and app requests", async () => {
    const hcDefault = await runMiddleware("https://help.answel.com/acme/articles/setup", {
      [HELP_CENTER_LANGUAGE_HEADER]: "fr",
    });
    expect(hcDefault.headers.get(`x-middleware-request-${HELP_CENTER_IDENTIFIER_HEADER}`)).toBe(
      "acme"
    );
    expect(hcDefault.headers.get(`x-middleware-request-${HELP_CENTER_LANGUAGE_HEADER}`)).toBeNull();

    const appResponse = await runMiddleware("https://app.answel.com/inbox", {
      [HELP_CENTER_IDENTIFIER_HEADER]: "acme",
      [HELP_CENTER_LANGUAGE_HEADER]: "fr",
    });
    expect(
      appResponse.headers.get(`x-middleware-request-${HELP_CENTER_IDENTIFIER_HEADER}`)
    ).toBeNull();
    expect(
      appResponse.headers.get(`x-middleware-request-${HELP_CENTER_LANGUAGE_HEADER}`)
    ).toBeNull();
  });
});
