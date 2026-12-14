import { describe, expect, it } from "vitest";
import {
  buildHelpCenterMetadata,
  buildHelpCenterRobotsTxt,
  buildHelpHostRobotsTxt,
  buildSitemapXml,
  describeArticle,
  markdownToPlainText,
  META_DESCRIPTION_MAX_LENGTH,
  truncateText,
} from "../seo";

describe("article descriptions", () => {
  it("turns Markdown into plain text", () => {
    const markdown = [
      "---",
      "title: Setup",
      "---",
      "# Getting **started**",
      "",
      "Read the [guide](https://example.com) and run `npm install`.",
      "",
      "```bash",
      "secret-command",
      "```",
      "- One &amp; two",
    ].join("\n");
    expect(markdownToPlainText(markdown)).toBe(
      "Getting started Read the guide and run npm install. One & two"
    );
  });

  it("truncates at a word boundary with an ellipsis", () => {
    const text = "word ".repeat(60);
    const truncated = truncateText(text);
    expect(truncated.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX_LENGTH);
    expect(truncated.endsWith("word…")).toBe(true);
    expect(truncateText("Short text.")).toBe("Short text.");
  });

  it("describes an article from its first text", () => {
    expect(describeArticle("## Title\n\nFirst paragraph.")).toBe("Title First paragraph.");
  });
});

describe("buildHelpCenterMetadata", () => {
  it("sets title, description, canonical URL and Open Graph for an article", () => {
    const metadata = buildHelpCenterMetadata({
      title: "Setup | Acme Help Center",
      description: "How to set up Acme.",
      canonicalUrl: "https://help.answel.com/acme/articles/setup",
      siteName: "Acme Help Center",
      type: "article",
      publishedTime: Date.UTC(2026, 0, 1),
      modifiedTime: Date.UTC(2026, 1, 1),
    });
    expect(metadata.title).toBe("Setup | Acme Help Center");
    expect(metadata.description).toBe("How to set up Acme.");
    expect(metadata.alternates?.canonical).toBe("https://help.answel.com/acme/articles/setup");
    expect(metadata.openGraph).toMatchObject({
      type: "article",
      url: "https://help.answel.com/acme/articles/setup",
      siteName: "Acme Help Center",
      publishedTime: "2026-01-01T00:00:00.000Z",
      modifiedTime: "2026-02-01T00:00:00.000Z",
    });
    expect(metadata.robots).toEqual({ index: true, follow: true });
  });

  it("marks restricted pages noindex", () => {
    const metadata = buildHelpCenterMetadata({
      title: "Acme Help Center",
      description: "Private",
      canonicalUrl: "https://help.answel.com/acme",
      siteName: "Acme Help Center",
      noIndex: true,
    });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.openGraph).toMatchObject({ type: "website" });
  });

  it("adds hreflang alternates when languages are given", () => {
    const metadata = buildHelpCenterMetadata({
      title: "Setup",
      description: "Setup",
      canonicalUrl: "https://help.answel.com/acme/articles/setup",
      siteName: "Acme Help Center",
      languages: { fr: "https://help.answel.com/acme/fr/articles/setup" },
    });
    expect(metadata.alternates?.languages).toEqual({
      fr: "https://help.answel.com/acme/fr/articles/setup",
    });
  });
});

describe("sitemap and robots", () => {
  it("lists URLs with lastmod and escapes XML", () => {
    const xml = buildSitemapXml([
      { loc: "https://help.answel.com/acme", lastModified: Date.UTC(2026, 2, 3) },
      { loc: "https://help.answel.com/acme/articles/a&b" },
    ]);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(
      "<url><loc>https://help.answel.com/acme</loc><lastmod>2026-03-03T00:00:00.000Z</lastmod></url>"
    );
    expect(xml).toContain("<loc>https://help.answel.com/acme/articles/a&amp;b</loc></url>");
  });

  it("points a public help center's robots.txt to its sitemap", () => {
    const robots = buildHelpCenterRobotsTxt({
      basePath: "/acme",
      restricted: false,
      sitemapUrl: "https://help.answel.com/acme/sitemap.xml",
    });
    expect(robots).toContain("Allow: /acme/");
    expect(robots).toContain("Disallow: /acme/search");
    expect(robots).toContain("Sitemap: https://help.answel.com/acme/sitemap.xml");
  });

  it("disallows a restricted help center without a sitemap", () => {
    const robots = buildHelpCenterRobotsTxt({
      basePath: "/acme",
      restricted: true,
      sitemapUrl: "https://help.answel.com/acme/sitemap.xml",
    });
    expect(robots).toContain("Disallow: /acme/");
    expect(robots).not.toContain("Sitemap:");
  });

  it("keeps search results out of the shared host index", () => {
    expect(buildHelpHostRobotsTxt()).toContain("Disallow: /*/search");
  });
});
