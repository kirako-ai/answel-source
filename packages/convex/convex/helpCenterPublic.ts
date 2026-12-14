import { v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { resolveAssetReferencesInContent } from "./articles";
import { isPublicArticle } from "./lib/unifiedArticles";
import {
  getWorkspaceByHelpCenterSlug,
  normalizeHelpCenterSlug,
  validateHelpCenterSlug,
} from "./lib/helpCenterSlug";
import {
  HELP_CENTER_LANGUAGES,
  getHelpCenterDefaultLanguage,
  listTranslationsOfArticle,
  localizeArticle,
  localizeArticles,
  localizeCollection,
  toHelpCenterLanguage,
  type HelpCenterLanguage,
  type LocalizedArticle,
} from "./lib/helpCenterLanguages";

/**
 * Public help center, read by the server-rendered pages of `help.answel.com/<identifier>` (#188).
 *
 * Every query takes the help center identifier and reads only that workspace: there is no
 * fallback to another workspace. A restricted help center returns its name and policy, never
 * its content. Only published articles with public visibility are returned.
 *
 * Languages (#189): every query takes an optional `language`. Without it, or with the default
 * help center language, articles come as written. With another language, they come in their
 * published translation, or as written when they have none (`language` of each article says
 * which). A language without any published translation answers like an unknown page.
 */

const MAX_PUBLIC_ARTICLES = 1000;
const MAX_PUBLIC_COLLECTIONS = 500;
const MAX_SEARCH_RESULTS = 20;
const MIN_SEARCH_QUERY_LENGTH = 2;
const MAX_SEARCH_QUERY_LENGTH = 100;
const CONTENT_PREVIEW_LENGTH = 600;

export type PublicHelpCenter = {
  workspaceId: Id<"workspaces">;
  name: string;
  slug: string;
  accessPolicy: "public" | "restricted";
  /** Language of the articles as written. */
  defaultLanguage: HelpCenterLanguage;
  /** The default language, then the languages with at least one published translation. */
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
  /** Language of the title and content: the requested one, or the default as a fallback. */
  language: HelpCenterLanguage;
};

function isPublishedPublicArticle(article: Doc<"articles">): boolean {
  return article.status === "published" && isPublicArticle(article);
}

/** True when the workspace has a published translation of a published public article. */
async function hasPublishedTranslations(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  language: HelpCenterLanguage
): Promise<boolean> {
  const translations = ctx.db
    .query("articleTranslations")
    .withIndex("by_workspace_and_language_and_status", (q) =>
      q.eq("workspaceId", workspaceId).eq("language", language).eq("status", "published")
    );
  for await (const translation of translations) {
    const article = await ctx.db.get(translation.articleId);
    if (article && isPublishedPublicArticle(article)) {
      return true;
    }
  }
  return false;
}

async function resolveHelpCenter(
  ctx: QueryCtx,
  helpCenterSlug: string
): Promise<{ workspace: Doc<"workspaces">; helpCenter: PublicHelpCenter } | null> {
  const validation = validateHelpCenterSlug(normalizeHelpCenterSlug(helpCenterSlug));
  if (!validation.valid) {
    return null;
  }
  const workspace = await getWorkspaceByHelpCenterSlug(ctx.db, validation.slug);
  if (!workspace || !workspace.helpCenterSlug) {
    return null;
  }
  const accessPolicy = workspace.helpCenterAccessPolicy ?? "public";
  const defaultLanguage = getHelpCenterDefaultLanguage(workspace);
  const languages: HelpCenterLanguage[] = [defaultLanguage];
  if (accessPolicy === "public") {
    for (const language of HELP_CENTER_LANGUAGES) {
      if (
        language !== defaultLanguage &&
        (await hasPublishedTranslations(ctx, workspace._id, language))
      ) {
        languages.push(language);
      }
    }
  }
  return {
    workspace,
    helpCenter: {
      workspaceId: workspace._id,
      name: workspace.name,
      slug: workspace.helpCenterSlug,
      accessPolicy,
      defaultLanguage,
      languages,
    },
  };
}

function isReadable(helpCenter: PublicHelpCenter): boolean {
  return helpCenter.accessPolicy === "public";
}

/**
 * Language of a request: the default without `language`, null for a language the help
 * center does not have (the page answers "not found").
 */
function resolveRequestLanguage(
  helpCenter: PublicHelpCenter,
  requested: string | undefined
): HelpCenterLanguage | null {
  if (requested === undefined) {
    return helpCenter.defaultLanguage;
  }
  const language = toHelpCenterLanguage(requested);
  if (!language || language !== requested.toLowerCase()) {
    return null;
  }
  return helpCenter.languages.includes(language) ? language : null;
}

async function listLocalizedArticles(
  ctx: QueryCtx,
  helpCenter: PublicHelpCenter,
  language: HelpCenterLanguage
): Promise<LocalizedArticle[]> {
  const articles = await listPublishedPublicArticles(ctx, helpCenter.workspaceId);
  return await localizeArticles(
    ctx.db,
    helpCenter.workspaceId,
    articles,
    language,
    helpCenter.defaultLanguage
  );
}

/** Languages an article can be read in: as written, then its published translations. */
async function listArticleAlternates(
  ctx: QueryCtx,
  helpCenter: PublicHelpCenter,
  article: LocalizedArticle
): Promise<Array<{ language: HelpCenterLanguage; slug: string }>> {
  const translations = await listTranslationsOfArticle(ctx.db, article._id);
  return [
    { language: helpCenter.defaultLanguage, slug: article.defaultSlug },
    ...translations
      .filter(
        (translation) =>
          translation.status === "published" && translation.language !== helpCenter.defaultLanguage
      )
      .sort(
        (left, right) =>
          HELP_CENTER_LANGUAGES.indexOf(left.language) -
          HELP_CENTER_LANGUAGES.indexOf(right.language)
      )
      .map((translation) => ({ language: translation.language, slug: translation.slug })),
  ];
}

const languageArg = v.optional(v.string());

async function listPublishedPublicArticles(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<Doc<"articles">[]> {
  const published = await ctx.db
    .query("articles")
    .withIndex("by_status", (q) => q.eq("workspaceId", workspaceId).eq("status", "published"))
    .take(MAX_PUBLIC_ARTICLES);
  return published
    .filter((article) => isPublicArticle(article))
    .sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
}

function toArticleSummary(article: LocalizedArticle): PublicArticleSummary {
  return {
    _id: article._id,
    slug: article.slug,
    title: article.title,
    collectionId: article.collectionId,
    contentPreview: article.content.slice(0, CONTENT_PREVIEW_LENGTH),
    updatedAt: article.updatedAt,
    language: article.language,
  };
}

/** Collections holding at least one published public article, with their last change. */
async function listPublicCollections(
  ctx: QueryCtx,
  helpCenter: PublicHelpCenter,
  articles: Doc<"articles">[],
  language: HelpCenterLanguage
): Promise<PublicCollection[]> {
  const workspaceId = helpCenter.workspaceId;
  const statsByCollection = new Map<Id<"collections">, { count: number; updatedAt: number }>();
  for (const article of articles) {
    if (!article.collectionId) {
      continue;
    }
    const stats = statsByCollection.get(article.collectionId) ?? { count: 0, updatedAt: 0 };
    stats.count += 1;
    stats.updatedAt = Math.max(stats.updatedAt, article.updatedAt);
    statsByCollection.set(article.collectionId, stats);
  }

  const collections = await ctx.db
    .query("collections")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(MAX_PUBLIC_COLLECTIONS);

  return [...collections]
    .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name))
    .flatMap((collection): PublicCollection[] => {
      const stats = statsByCollection.get(collection._id);
      if (!stats) {
        return [];
      }
      const localized = localizeCollection(collection, language, helpCenter.defaultLanguage);
      return [
        {
          _id: collection._id,
          slug: collection.slug,
          name: localized.name,
          description: localized.description,
          icon: collection.icon,
          parentId: collection.parentId,
          articleCount: stats.count,
          updatedAt: Math.max(collection.updatedAt, stats.updatedAt),
        },
      ];
    });
}

/** Name, access policy and languages of a help center, for metadata and robots.txt. */
export const getHelpCenter = query({
  args: { helpCenterSlug: v.string() },
  handler: async (ctx, args): Promise<PublicHelpCenter | null> => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    return resolved?.helpCenter ?? null;
  },
});

/** Home page: collections and all articles. */
export const getHome = query({
  args: { helpCenterSlug: v.string(), language: languageArg },
  handler: async (ctx, args) => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    if (!resolved) {
      return null;
    }
    const { helpCenter } = resolved;
    const language = resolveRequestLanguage(helpCenter, args.language);
    if (!isReadable(helpCenter) || !language) {
      return { helpCenter, language, collections: [], articles: [] };
    }
    const articles = await listLocalizedArticles(ctx, helpCenter, language);
    return {
      helpCenter,
      language,
      collections: await listPublicCollections(ctx, helpCenter, articles, language),
      articles: articles.map(toArticleSummary),
    };
  },
});

/** Collection page: the collection, its sub-collections and its articles. */
export const getCollection = query({
  args: { helpCenterSlug: v.string(), collectionSlug: v.string(), language: languageArg },
  handler: async (ctx, args) => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    if (!resolved) {
      return null;
    }
    const { helpCenter } = resolved;
    const language = resolveRequestLanguage(helpCenter, args.language);
    if (!isReadable(helpCenter) || !language) {
      return { helpCenter, language, collection: null, childCollections: [], articles: [] };
    }
    const articles = await listLocalizedArticles(ctx, helpCenter, language);
    const collections = await listPublicCollections(ctx, helpCenter, articles, language);
    const collection = collections.find((entry) => entry.slug === args.collectionSlug) ?? null;
    if (!collection) {
      return { helpCenter, language, collection: null, childCollections: [], articles: [] };
    }
    return {
      helpCenter,
      language,
      collection,
      childCollections: collections.filter((entry) => entry.parentId === collection._id),
      articles: articles
        .filter((article) => article.collectionId === collection._id)
        .map(toArticleSummary),
    };
  },
});

async function findArticle(
  ctx: QueryCtx,
  helpCenter: PublicHelpCenter,
  language: HelpCenterLanguage,
  articleSlug: string
): Promise<LocalizedArticle | null> {
  if (language === helpCenter.defaultLanguage) {
    const article = await ctx.db
      .query("articles")
      .withIndex("by_slug", (q) =>
        q.eq("workspaceId", helpCenter.workspaceId).eq("slug", articleSlug)
      )
      .first();
    return article && isPublishedPublicArticle(article)
      ? localizeArticle(article, null, helpCenter.defaultLanguage)
      : null;
  }
  const translation = await ctx.db
    .query("articleTranslations")
    .withIndex("by_workspace_and_language_and_slug", (q) =>
      q.eq("workspaceId", helpCenter.workspaceId).eq("language", language).eq("slug", articleSlug)
    )
    .first();
  if (!translation || translation.status !== "published") {
    return null;
  }
  const article = await ctx.db.get(translation.articleId);
  if (!article || article.workspaceId !== helpCenter.workspaceId) {
    return null;
  }
  return isPublishedPublicArticle(article)
    ? localizeArticle(article, translation, helpCenter.defaultLanguage)
    : null;
}

/**
 * Article page. `content` has its uploaded images resolved to their storage URLs.
 * `alternates` lists the languages the article can be read in, for hreflang and the language
 * switcher. In another language than the default, only a published translation is found: an
 * article without one is read at its default-language address.
 */
export const getArticle = query({
  args: { helpCenterSlug: v.string(), articleSlug: v.string(), language: languageArg },
  handler: async (ctx, args) => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    if (!resolved) {
      return null;
    }
    const { helpCenter } = resolved;
    const language = resolveRequestLanguage(helpCenter, args.language);
    if (!isReadable(helpCenter) || !language) {
      return { helpCenter, language, article: null };
    }
    const article = await findArticle(ctx, helpCenter, language, args.articleSlug);
    if (!article) {
      return { helpCenter, language, article: null };
    }

    const collectionDoc = article.collectionId ? await ctx.db.get(article.collectionId) : null;
    const collection =
      collectionDoc && collectionDoc.workspaceId === helpCenter.workspaceId
        ? {
            slug: collectionDoc.slug,
            name: localizeCollection(collectionDoc, language, helpCenter.defaultLanguage).name,
          }
        : null;

    return {
      helpCenter,
      language,
      article: {
        _id: article._id,
        slug: article.slug,
        title: article.title,
        content: await resolveAssetReferencesInContent(
          ctx,
          helpCenter.workspaceId,
          article.content
        ),
        updatedAt: article.updatedAt,
        publishedAt: article.publishedAt,
        language: article.language,
        collection,
        alternates: await listArticleAlternates(ctx, helpCenter, article),
      },
    };
  },
});

/** Search in titles and content of published public articles, in the requested language. */
export const search = query({
  args: { helpCenterSlug: v.string(), query: v.string(), language: languageArg },
  handler: async (ctx, args) => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    if (!resolved) {
      return null;
    }
    const { helpCenter } = resolved;
    const language = resolveRequestLanguage(helpCenter, args.language);
    const searchTerm = args.query.trim().toLowerCase().slice(0, MAX_SEARCH_QUERY_LENGTH);
    if (!isReadable(helpCenter) || !language || searchTerm.length < MIN_SEARCH_QUERY_LENGTH) {
      return { helpCenter, language, results: [] };
    }
    const articles = await listLocalizedArticles(ctx, helpCenter, language);
    const results = articles
      .filter(
        (article) =>
          article.title.toLowerCase().includes(searchTerm) ||
          article.content.toLowerCase().includes(searchTerm)
      )
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .slice(0, MAX_SEARCH_RESULTS)
      .map(toArticleSummary);
    return { helpCenter, language, results };
  },
});

/**
 * Entries of the sitemap, every language included: each article with its translations, each
 * collection (same slug in every language). Empty for a restricted help center.
 */
export const getSitemap = query({
  args: { helpCenterSlug: v.string() },
  handler: async (ctx, args) => {
    const resolved = await resolveHelpCenter(ctx, args.helpCenterSlug);
    if (!resolved) {
      return null;
    }
    const { helpCenter } = resolved;
    if (!isReadable(helpCenter)) {
      return { helpCenter, articles: [], collections: [] };
    }
    const articles = await listPublishedPublicArticles(ctx, helpCenter.workspaceId);
    const collections = await listPublicCollections(
      ctx,
      helpCenter,
      articles,
      helpCenter.defaultLanguage
    );
    const translatedLanguages = helpCenter.languages.filter(
      (language) => language !== helpCenter.defaultLanguage
    );
    const translationsByArticle = new Map<
      Id<"articles">,
      Array<{ language: HelpCenterLanguage; slug: string; updatedAt: number }>
    >();
    for (const language of translatedLanguages) {
      const localized = await localizeArticles(
        ctx.db,
        helpCenter.workspaceId,
        articles,
        language,
        helpCenter.defaultLanguage
      );
      for (const article of localized) {
        if (!article.isTranslation) {
          continue;
        }
        const entries = translationsByArticle.get(article._id) ?? [];
        entries.push({ language, slug: article.slug, updatedAt: article.updatedAt });
        translationsByArticle.set(article._id, entries);
      }
    }
    return {
      helpCenter,
      articles: articles.map((article) => ({
        slug: article.slug,
        updatedAt: article.updatedAt,
        translations: translationsByArticle.get(article._id) ?? [],
      })),
      collections: collections.map((collection) => ({
        slug: collection.slug,
        updatedAt: collection.updatedAt,
      })),
    };
  },
});
