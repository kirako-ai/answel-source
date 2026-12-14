import { cache } from "react";
import { headers } from "next/headers";
import type { Id } from "@answel/convex/dataModel";
import { runServerQuery, serverQueryRef } from "@/lib/convex/server";
import {
  HELP_CENTER_BASE_PATH_HEADER,
  HELP_CENTER_IDENTIFIER_PLACEHOLDER,
  HELP_CENTER_INTERNAL_PREFIX,
  HELP_CENTER_ORIGIN_HEADER,
  helpCenterLinks,
  languageBasePath,
  resolveHelpCenterBasePath,
  type HelpCenterLinks,
} from "./routing";
import { HELP_CENTER_LANGUAGES, type HelpCenterLanguage } from "./messages";

const DEFAULT_HELP_CENTER_LANGUAGE: HelpCenterLanguage = "en";

/** Data and request context of the server-rendered public help center (#188, #189). */

export type PublicHelpCenter = {
  workspaceId: Id<"workspaces">;
  name: string;
  slug: string;
  accessPolicy: "public" | "restricted";
  /** Language the articles are written in: its pages have no language prefix. */
  defaultLanguage: HelpCenterLanguage;
  /** Languages with published content, the default one first. */
  languages: HelpCenterLanguage[];
};

export type PublicCollection = {
  _id: Id<"collections">;
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  parentId?: Id<"collections">;
  articleCount: number;
  updatedAt: number;
};

export type PublicArticleSummary = {
  _id: Id<"articles">;
  slug: string;
  title: string;
  collectionId?: Id<"collections">;
  contentPreview: string;
  updatedAt: number;
  /** Language shown: the default one when the article has no translation in the page's. */
  language: HelpCenterLanguage;
};

export type PublicArticle = {
  _id: Id<"articles">;
  slug: string;
  title: string;
  content: string;
  updatedAt: number;
  publishedAt?: number;
  language: HelpCenterLanguage;
  collection: { slug: string; name: string } | null;
  /** Languages the article can be read in, with its slug in each. */
  alternates: Array<{ language: HelpCenterLanguage; slug: string }>;
};

/** `language` is the URL's language segment; omitted for the default language. */
type HelpCenterArgs = { helpCenterSlug: string; language?: string };
/** Language served, null when the requested one has no published content. */
type Localized = { language: HelpCenterLanguage | null };

const GET_HELP_CENTER_REF = serverQueryRef<{ helpCenterSlug: string }, PublicHelpCenter | null>(
  "helpCenterPublic:getHelpCenter"
);
const GET_HOME_REF = serverQueryRef<
  HelpCenterArgs,
  | (Localized & {
      helpCenter: PublicHelpCenter;
      collections: PublicCollection[];
      articles: PublicArticleSummary[];
    })
  | null
>("helpCenterPublic:getHome");
const GET_COLLECTION_REF = serverQueryRef<
  HelpCenterArgs & { collectionSlug: string },
  | (Localized & {
      helpCenter: PublicHelpCenter;
      collection: PublicCollection | null;
      childCollections: PublicCollection[];
      articles: PublicArticleSummary[];
    })
  | null
>("helpCenterPublic:getCollection");
const GET_ARTICLE_REF = serverQueryRef<
  HelpCenterArgs & { articleSlug: string },
  (Localized & { helpCenter: PublicHelpCenter; article: PublicArticle | null }) | null
>("helpCenterPublic:getArticle");
const SEARCH_REF = serverQueryRef<
  HelpCenterArgs & { query: string },
  (Localized & { helpCenter: PublicHelpCenter; results: PublicArticleSummary[] }) | null
>("helpCenterPublic:search");
const GET_SITEMAP_REF = serverQueryRef<
  { helpCenterSlug: string },
  {
    helpCenter: PublicHelpCenter;
    articles: Array<{
      slug: string;
      updatedAt: number;
      translations: Array<{ language: HelpCenterLanguage; slug: string; updatedAt: number }>;
    }>;
    collections: Array<{ slug: string; updatedAt: number }>;
  } | null
>("helpCenterPublic:getSitemap");

const languageArgs = (language: string | undefined) => (language ? { language } : {});

// cache(): metadata and page of a request share one call.
export const fetchHelpCenter = cache((helpCenterSlug: string) =>
  runServerQuery(GET_HELP_CENTER_REF, { helpCenterSlug })
);
export const fetchHelpCenterHome = cache((helpCenterSlug: string, language?: string) =>
  runServerQuery(GET_HOME_REF, { helpCenterSlug, ...languageArgs(language) })
);
export const fetchHelpCenterCollection = cache(
  (helpCenterSlug: string, collectionSlug: string, language?: string) =>
    runServerQuery(GET_COLLECTION_REF, {
      helpCenterSlug,
      collectionSlug,
      ...languageArgs(language),
    })
);
export const fetchHelpCenterArticle = cache(
  (helpCenterSlug: string, articleSlug: string, language?: string) =>
    runServerQuery(GET_ARTICLE_REF, { helpCenterSlug, articleSlug, ...languageArgs(language) })
);
export const searchHelpCenter = cache((helpCenterSlug: string, query: string, language?: string) =>
  runServerQuery(SEARCH_REF, { helpCenterSlug, query, ...languageArgs(language) })
);
export const fetchHelpCenterSitemap = cache((helpCenterSlug: string) =>
  runServerQuery(GET_SITEMAP_REF, { helpCenterSlug })
);

export type HelpCenterRequestContext = {
  /** Public path prefix of the help center (`/acme`, or `/hc/acme` without a help host). */
  basePath: string;
  /** Public origin, for absolute URLs (canonical, Open Graph, sitemap). */
  origin: string;
  /** Links of the default language (no language prefix). */
  links: HelpCenterLinks;
  /** Links of one language of the help center (`/acme/fr/...`). */
  linksFor: (language: string) => HelpCenterLinks;
  /** Absolute URL of a public path of this help center. */
  absoluteUrl: (path: string) => string;
};

function requestOrigin(requestHeaders: Headers): string {
  const configured = requestHeaders.get(HELP_CENTER_ORIGIN_HEADER);
  if (configured) {
    return configured;
  }
  const host =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol =
    requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${protocol}://${host}`;
}

/**
 * Base path and origin of the help center for this request, from the headers set by the
 * middleware. Pass the identifier as stored (`helpCenter.slug`) to keep URLs canonical.
 */
export async function getHelpCenterRequestContext(
  helpCenterSlug: string,
  defaultLanguage: string = DEFAULT_HELP_CENTER_LANGUAGE
): Promise<HelpCenterRequestContext> {
  const requestHeaders = await headers();
  const template =
    requestHeaders.get(HELP_CENTER_BASE_PATH_HEADER) ??
    `${HELP_CENTER_INTERNAL_PREFIX}/${HELP_CENTER_IDENTIFIER_PLACEHOLDER}`;
  const basePath = resolveHelpCenterBasePath(template, helpCenterSlug);
  const origin = requestOrigin(requestHeaders);
  return {
    basePath,
    origin,
    links: helpCenterLinks(basePath),
    linksFor: (language: string) =>
      helpCenterLinks(languageBasePath(basePath, language, defaultLanguage)),
    absoluteUrl: (path: string) => `${origin}${path}`,
  };
}

/**
 * Language of a `/<identifier>/<lang>/...` URL: one of the help center languages, written
 * exactly (`fr`, not `FR` or `fr-CA`). Anything else is not a page of the help center.
 */
export function parseLanguageSegment(value: string): HelpCenterLanguage | null {
  const language = decodeRouteParam(value);
  return (HELP_CENTER_LANGUAGES as readonly string[]).includes(language)
    ? (language as HelpCenterLanguage)
    : null;
}

/** Route parameter as typed in the URL, decoded once. */
export function decodeRouteParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
