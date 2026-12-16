import { describe, expect, it } from "vitest";
import { UNCATEGORIZED_COLLECTION_LABELS } from "@answel/types";
import {
  formatMessage,
  getHelpCenterMessages,
  HELP_CENTER_MESSAGE_DICTIONARIES,
} from "../messages";
import { helpCenterLinks, languageBasePath } from "../routing";
import {
  buildHelpCenterMetadata,
  buildHelpCenterRobotsTxt,
  buildLanguageAlternates,
  buildSitemapXml,
  helpCenterTitle,
} from "../seo";

/** Public help center in several languages (#189). */

describe("language addresses", () => {
  it("keeps the default language without prefix and prefixes the others", () => {
    expect(languageBasePath("/acme", "en", "en")).toBe("/acme");
    expect(languageBasePath("/acme", "fr", "en")).toBe("/acme/fr");
    expect(languageBasePath("", "de", "fr")).toBe("/de");
    expect(helpCenterLinks(languageBasePath("/acme", "fr", "en")).article("remboursement")).toBe(
      "/acme/fr/articles/remboursement"
    );
  });
});

describe("hreflang", () => {
  const versions = [
    { language: "en", url: "https://help.answel.com/acme/articles/refunds" },
    { language: "fr", url: "https://help.answel.com/acme/fr/articles/remboursements" },
  ];

  it("lists every version and the default one as x-default", () => {
    expect(buildLanguageAlternates(versions, "en")).toEqual({
      en: "https://help.answel.com/acme/articles/refunds",
      fr: "https://help.answel.com/acme/fr/articles/remboursements",
      "x-default": "https://help.answel.com/acme/articles/refunds",
    });
  });

  it("adds nothing for a page in one language", () => {
    expect(buildLanguageAlternates(versions.slice(0, 1), "en")).toEqual({});
  });

  it("puts the alternates and the page language in the metadata", () => {
    const metadata = buildHelpCenterMetadata({
      title: "Remboursements | Centre d'aide Acme",
      description: "Comment fonctionnent les remboursements.",
      canonicalUrl: versions[1].url,
      siteName: helpCenterTitle("Acme", "fr"),
      type: "article",
      language: "fr",
      languages: buildLanguageAlternates(versions, "en"),
    });
    expect(metadata.alternates).toEqual({
      canonical: versions[1].url,
      languages: {
        en: versions[0].url,
        fr: versions[1].url,
        "x-default": versions[0].url,
      },
    });
    expect(metadata.openGraph).toMatchObject({ locale: "fr_FR", siteName: "Centre d'aide Acme" });
  });

  it("lists each version with its alternates in the sitemap", () => {
    const alternates = buildLanguageAlternates(versions, "en");
    const xml = buildSitemapXml(versions.map((version) => ({ loc: version.url, alternates })));
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="fr" href="https://help.answel.com/acme/fr/articles/remboursements"/>'
    );
    expect(xml).toContain('hreflang="x-default"');
  });

  it("keeps the plain sitemap namespace without translations", () => {
    expect(buildSitemapXml([{ loc: versions[0].url }])).not.toContain("xmlns:xhtml");
  });

  it("keeps translated search pages out of the index", () => {
    const robots = buildHelpCenterRobotsTxt({
      basePath: "/acme",
      restricted: false,
      sitemapUrl: "https://help.answel.com/acme/sitemap.xml",
    });
    expect(robots).toContain("Disallow: /acme/*/search");
  });
});

describe("page texts", () => {
  it("translate every text with the same placeholders", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
    const english = HELP_CENTER_MESSAGE_DICTIONARIES.en;
    for (const messages of Object.values(HELP_CENTER_MESSAGE_DICTIONARIES)) {
      expect(Object.keys(messages).sort()).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english) as Array<keyof typeof english>) {
        expect(messages[key].trim(), key).not.toBe("");
        expect(placeholders(messages[key]), key).toBe(placeholders(english[key]));
      }
    }
  });

  it("falls back to English for an unknown language", () => {
    expect(getHelpCenterMessages("it").helpCenter).toBe("Help Center");
    expect(formatMessage(getHelpCenterMessages("fr").helpCenterOf, { name: "Acme" })).toBe(
      "Centre d'aide Acme"
    );
  });

  it("shares the translated uncategorized label across every language", () => {
    for (const [language, label] of Object.entries(UNCATEGORIZED_COLLECTION_LABELS)) {
      expect(getHelpCenterMessages(language).uncategorized).toBe(label);
    }
  });
});
