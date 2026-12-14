import type { Metadata } from "next";
import { formatMessage, getHelpCenterMessages } from "./messages";

/**
 * Search engine metadata of the public help center (#191): titles, descriptions, canonical
 * URLs, Open Graph, sitemap.xml and robots.txt.
 *
 * Language alternates (hreflang) of multilingual articles (#189): pass `languages`
 * (language code or `x-default` -> absolute URL) and they go into `alternates.languages` and
 * the sitemap's `xhtml:link` entries.
 */

export const META_DESCRIPTION_MAX_LENGTH = 160;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const value =
        code[1] === "x" || code[1] === "X"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff
        ? String.fromCodePoint(value)
        : entity;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

/** Readable text of a Markdown article, for descriptions and search snippets. */
export function markdownToPlainText(markdown: string): string {
  return decodeEntities(
    markdown
      .replace(/^\uFEFF?---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
      .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, "$2")
      .replace(/^\s*(?:[-*_]\s*){3,}$/gm, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Shortens text at a word boundary, with an ellipsis when cut. */
export function truncateText(text: string, maxLength = META_DESCRIPTION_MAX_LENGTH): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  const cut = normalized.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const head = lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut;
  return `${head.replace(/[\s,.;:!?-]+$/, "")}…`;
}

export function describeArticle(content: string): string {
  return truncateText(markdownToPlainText(content));
}

export type HelpCenterPageSeo = {
  title: string;
  description: string;
  /** Absolute URL. */
  canonicalUrl: string;
  /** Help center name, shown as the Open Graph site name. */
  siteName: string;
  type?: "website" | "article";
  /** Restricted help centers and pages not meant for indexing (search results). */
  noIndex?: boolean;
  publishedTime?: number;
  modifiedTime?: number;
  /** hreflang alternates: language code -> absolute URL (#189). */
  languages?: Record<string, string>;
  /** Language of the page, for Open Graph (`fr` -> `fr_FR`). */
  language?: string;
};

const OPEN_GRAPH_LOCALES: Record<string, string> = {
  en: "en_US",
  fr: "fr_FR",
  es: "es_ES",
  de: "de_DE",
};

/**
 * hreflang alternates of a page available in several languages: each language's URL, plus
 * `x-default` on the default language. Empty when the page exists in one language only.
 */
export function buildLanguageAlternates(
  urls: Array<{ language: string; url: string }>,
  defaultLanguage: string
): Record<string, string> {
  if (urls.length < 2) {
    return {};
  }
  const alternates: Record<string, string> = {};
  for (const { language, url } of urls) {
    alternates[language] = url;
  }
  const defaultUrl = urls.find((entry) => entry.language === defaultLanguage)?.url;
  if (defaultUrl) {
    alternates["x-default"] = defaultUrl;
  }
  return alternates;
}

export function helpCenterTitle(helpCenterName: string, language?: string): string {
  return formatMessage(getHelpCenterMessages(language).helpCenterOf, { name: helpCenterName });
}

export function buildHelpCenterMetadata(seo: HelpCenterPageSeo): Metadata {
  const type = seo.type ?? "website";
  const description = truncateText(seo.description);
  const languages =
    seo.languages && Object.keys(seo.languages).length > 0 ? seo.languages : undefined;

  return {
    title: seo.title,
    description,
    alternates: {
      canonical: seo.canonicalUrl,
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      title: seo.title,
      description,
      url: seo.canonicalUrl,
      siteName: seo.siteName,
      ...(seo.language && OPEN_GRAPH_LOCALES[seo.language]
        ? { locale: OPEN_GRAPH_LOCALES[seo.language] }
        : {}),
      ...(type === "article"
        ? {
            type: "article",
            ...(seo.publishedTime
              ? { publishedTime: new Date(seo.publishedTime).toISOString() }
              : {}),
            ...(seo.modifiedTime ? { modifiedTime: new Date(seo.modifiedTime).toISOString() } : {}),
          }
        : { type: "website" }),
    },
    twitter: {
      card: "summary",
      title: seo.title,
      description,
    },
    robots: seo.noIndex ? { index: false, follow: false } : { index: true, follow: true },
  };
}

export type SitemapEntry = {
  /** Absolute URL. */
  loc: string;
  /** Last change, in milliseconds since the epoch. */
  lastModified?: number;
  /** Versions of the page in other languages, hreflang -> absolute URL (#189). */
  alternates?: Record<string, string>;
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod =
      entry.lastModified !== undefined
        ? `<lastmod>${new Date(entry.lastModified).toISOString()}</lastmod>`
        : "";
    const links = Object.entries(entry.alternates ?? {})
      .map(
        ([hreflang, href]) =>
          `<xhtml:link rel="alternate" hreflang="${escapeXml(hreflang)}" href="${escapeXml(href)}"/>`
      )
      .join("");
    return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmod}${links}</url>`;
  });
  const hasAlternates = entries.some(
    (entry) => entry.alternates && Object.keys(entry.alternates).length > 0
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    hasAlternates
      ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
      : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * robots.txt of one help center. `basePath` is its public prefix on the host (`/acme` on the
 * shared help host, empty on a custom domain).
 */
export function buildHelpCenterRobotsTxt(options: {
  basePath: string;
  restricted: boolean;
  sitemapUrl: string;
}): string {
  const scope = `${options.basePath}/`;
  if (options.restricted) {
    return ["User-agent: *", `Disallow: ${scope}`, ""].join("\n");
  }
  return [
    "User-agent: *",
    `Allow: ${scope}`,
    `Disallow: ${options.basePath}/search`,
    `Disallow: ${options.basePath}/*/search`,
    "",
    `Sitemap: ${options.sitemapUrl}`,
    "",
  ].join("\n");
}

/** robots.txt at the root of the shared help host: each help center decides with noindex. */
export function buildHelpHostRobotsTxt(): string {
  return ["User-agent: *", "Allow: /", "Disallow: /*/search", ""].join("\n");
}
