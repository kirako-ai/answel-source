import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import {
  DEFAULT_WIDGET_LANGUAGE,
  WIDGET_LANGUAGES,
  toWidgetLanguage,
  type WidgetLanguage,
} from "@answel/types";
import type { DataModel, Doc, Id } from "../_generated/dataModel";

/**
 * Help center articles in several languages (#189).
 *
 * The languages are the widget's (#22). An article as written is in the workspace's default
 * help center language; `articleTranslations` holds its other languages. A visitor gets the
 * published translation in their language, otherwise the article as written.
 */

export const HELP_CENTER_LANGUAGES = WIDGET_LANGUAGES;
export type HelpCenterLanguage = WidgetLanguage;
export const DEFAULT_HELP_CENTER_LANGUAGE: HelpCenterLanguage = DEFAULT_WIDGET_LANGUAGE;

export const helpCenterLanguageValidator = v.union(
  v.literal("en"),
  v.literal("fr"),
  v.literal("es"),
  v.literal("de")
);

/** Upper bound of translations read for one language of a workspace. */
export const MAX_TRANSLATIONS_PER_LANGUAGE = 1000;

type Reader = GenericDatabaseReader<DataModel>;
type ArticleTranslation = Doc<"articleTranslations">;

export function toHelpCenterLanguage(tag: string | null | undefined): HelpCenterLanguage | null {
  return toWidgetLanguage(tag);
}

export function getHelpCenterDefaultLanguage(
  workspace: Pick<Doc<"workspaces">, "helpCenterDefaultLanguage"> | null | undefined
): HelpCenterLanguage {
  return toHelpCenterLanguage(workspace?.helpCenterDefaultLanguage) ?? DEFAULT_HELP_CENTER_LANGUAGE;
}

/** First supported language among the candidates (most preferred first), else the default. */
export function pickHelpCenterLanguage(
  candidates: ReadonlyArray<string | null | undefined>,
  defaultLanguage: HelpCenterLanguage
): HelpCenterLanguage {
  for (const candidate of candidates) {
    const language = toHelpCenterLanguage(candidate);
    if (language) {
      return language;
    }
  }
  return defaultLanguage;
}

/** URL slug of a translated title: accents dropped ("Créer un compte" -> "creer-un-compte"). */
export function slugifyTranslationTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/, "");
}

const MAX_SLUG_ATTEMPTS = 100;

/** Slug unique among the translations of one language in a workspace. */
export async function ensureUniqueTranslationSlug(
  db: Reader,
  workspaceId: Id<"workspaces">,
  language: HelpCenterLanguage,
  baseSlug: string,
  excludeId?: Id<"articleTranslations">
): Promise<string> {
  const base = baseSlug || "article";
  let slug = base;
  for (let counter = 1; counter <= MAX_SLUG_ATTEMPTS; counter++) {
    const existing = await db
      .query("articleTranslations")
      .withIndex("by_workspace_and_language_and_slug", (q) =>
        q.eq("workspaceId", workspaceId).eq("language", language).eq("slug", slug)
      )
      .first();
    if (!existing || existing._id === excludeId) {
      return slug;
    }
    slug = `${base}-${counter}`;
  }
  throw new Error(`Could not generate unique slug after ${MAX_SLUG_ATTEMPTS} attempts`);
}

export async function getTranslation(
  db: Reader,
  articleId: Id<"articles">,
  language: HelpCenterLanguage
): Promise<ArticleTranslation | null> {
  return await db
    .query("articleTranslations")
    .withIndex("by_article_and_language", (q) =>
      q.eq("articleId", articleId).eq("language", language)
    )
    .unique();
}

export async function listTranslationsOfArticle(
  db: Reader,
  articleId: Id<"articles">
): Promise<ArticleTranslation[]> {
  return await db
    .query("articleTranslations")
    .withIndex("by_article_and_language", (q) => q.eq("articleId", articleId))
    .take(HELP_CENTER_LANGUAGES.length);
}

/** Published translations of one language, by article. */
export async function loadPublishedTranslations(
  db: Reader,
  workspaceId: Id<"workspaces">,
  language: HelpCenterLanguage
): Promise<Map<Id<"articles">, ArticleTranslation>> {
  const rows = await db
    .query("articleTranslations")
    .withIndex("by_workspace_and_language_and_status", (q) =>
      q.eq("workspaceId", workspaceId).eq("language", language).eq("status", "published")
    )
    .take(MAX_TRANSLATIONS_PER_LANGUAGE);
  return new Map(rows.map((row) => [row.articleId, row] as const));
}

/** An article in the language it is shown in: a published translation, or the article as written. */
export type LocalizedArticle = Doc<"articles"> & {
  /** Language of the title and content. */
  language: HelpCenterLanguage;
  /** Slug of the article as written, whatever the language shown. */
  defaultSlug: string;
  isTranslation: boolean;
};

export function localizeArticle(
  article: Doc<"articles">,
  translation: ArticleTranslation | null | undefined,
  defaultLanguage: HelpCenterLanguage
): LocalizedArticle {
  if (!translation || translation.status !== "published") {
    return {
      ...article,
      language: defaultLanguage,
      defaultSlug: article.slug,
      isTranslation: false,
    };
  }
  return {
    ...article,
    title: translation.title,
    slug: translation.slug,
    content: translation.content,
    updatedAt: translation.updatedAt,
    publishedAt: translation.publishedAt ?? article.publishedAt,
    language: translation.language,
    defaultSlug: article.slug,
    isTranslation: true,
  };
}

/**
 * Articles in `language`, falling back to the article as written when it has no published
 * translation in that language.
 */
export async function localizeArticles(
  db: Reader,
  workspaceId: Id<"workspaces">,
  articles: Doc<"articles">[],
  language: HelpCenterLanguage,
  defaultLanguage: HelpCenterLanguage
): Promise<LocalizedArticle[]> {
  if (language === defaultLanguage || articles.length === 0) {
    return articles.map((article) => localizeArticle(article, null, defaultLanguage));
  }
  const translations = await loadPublishedTranslations(db, workspaceId, language);
  return articles.map((article) =>
    localizeArticle(article, translations.get(article._id), defaultLanguage)
  );
}

export async function localizeArticleById(
  db: Reader,
  article: Doc<"articles">,
  language: HelpCenterLanguage,
  defaultLanguage: HelpCenterLanguage
): Promise<LocalizedArticle> {
  if (language === defaultLanguage) {
    return localizeArticle(article, null, defaultLanguage);
  }
  return localizeArticle(article, await getTranslation(db, article._id, language), defaultLanguage);
}

/** Collection name and description in `language`, when translated. */
export function localizeCollection<
  Collection extends Pick<Doc<"collections">, "name" | "description" | "translations">,
>(collection: Collection, language: HelpCenterLanguage, defaultLanguage: HelpCenterLanguage) {
  if (language === defaultLanguage) {
    return collection;
  }
  const translation = collection.translations?.find((entry) => entry.language === language);
  if (!translation || !translation.name.trim()) {
    return collection;
  }
  return {
    ...collection,
    name: translation.name,
    description: translation.description?.trim() ? translation.description : collection.description,
  };
}

/** The content of a translation counts as outdated when the article as written changed after it. */
export function isTranslationOutdated(
  article: Pick<Doc<"articles">, "contentUpdatedAt" | "updatedAt">,
  translation: Pick<ArticleTranslation, "contentUpdatedAt">
): boolean {
  return (article.contentUpdatedAt ?? article.updatedAt) > translation.contentUpdatedAt;
}
