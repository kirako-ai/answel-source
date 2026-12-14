import { articleOrLegacyInternalArticleIdValidator } from "./lib/unifiedArticles";
import { v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import {
  generateInternalEmbeddingRef,
  getShallowRunAfter,
  removeEmbeddingRef,
} from "./embeddings/functionRefs";
import {
  HELP_CENTER_LANGUAGES,
  ensureUniqueTranslationSlug,
  getHelpCenterDefaultLanguage,
  getTranslation,
  helpCenterLanguageValidator,
  isTranslationOutdated,
  listTranslationsOfArticle,
  slugifyTranslationTitle,
  toHelpCenterLanguage,
  type HelpCenterLanguage,
} from "./lib/helpCenterLanguages";
import { getArticleContentType } from "./lib/unifiedArticles";
import { createError } from "./utils/errors";
import { emitArticleEvent } from "./webhooks/emit";

/**
 * Translations of help center articles (#189). The article itself is the version in the
 * workspace's default help center language; each translation is one other language, with its
 * own title, slug, content and status (draft or published).
 */

const MAX_TITLE_LENGTH = 300;

export type ArticleTranslationSummary = {
  _id: Id<"articleTranslations">;
  language: HelpCenterLanguage;
  title: string;
  slug: string;
  content: string;
  status: "draft" | "published";
  updatedAt: number;
  contentUpdatedAt: number;
  publishedAt?: number;
  /** The article as written changed after this translation's last edit. */
  outdated: boolean;
};

async function resolveArticleWorkspaceId(
  ctx: { db: QueryCtx["db"] },
  articleId: Id<"articles">
): Promise<Id<"workspaces"> | null> {
  const article = await ctx.db.get(articleId);
  return article?.workspaceId ?? null;
}

async function loadArticleAndDefaultLanguage(
  ctx: MutationCtx,
  articleId: Id<"articles">
): Promise<{ article: Doc<"articles">; defaultLanguage: HelpCenterLanguage }> {
  const article = await ctx.db.get(articleId);
  if (!article) {
    throw createError("NOT_FOUND", "Article not found");
  }
  const workspace = await ctx.db.get(article.workspaceId);
  return { article, defaultLanguage: getHelpCenterDefaultLanguage(workspace) };
}

function scheduleEmbedding(
  ctx: MutationCtx,
  article: Doc<"articles">,
  translation: Pick<Doc<"articleTranslations">, "language" | "title" | "content">
) {
  const runAfter = getShallowRunAfter(ctx);
  return runAfter(0, generateInternalEmbeddingRef, {
    workspaceId: article.workspaceId,
    contentType: getArticleContentType(article),
    contentId: article._id,
    title: translation.title,
    content: translation.content,
    language: translation.language,
  });
}

function scheduleEmbeddingRemoval(
  ctx: MutationCtx,
  article: Doc<"articles">,
  language: HelpCenterLanguage
) {
  const runAfter = getShallowRunAfter(ctx);
  return runAfter(0, removeEmbeddingRef, {
    contentType: getArticleContentType(article),
    contentId: article._id,
    language,
  });
}

/**
 * Indexes the published translations of a published article for the AI agent and the
 * article suggestions. Called when the article is published or changes content type.
 */
export async function scheduleArticleTranslationEmbeddings(
  ctx: MutationCtx,
  article: Doc<"articles">
): Promise<void> {
  const translations = await listTranslationsOfArticle(ctx.db, article._id);
  for (const translation of translations) {
    if (translation.status === "published") {
      await scheduleEmbedding(ctx, article, translation);
    }
  }
}

/** Deletes the translations of a deleted article (their embeddings go with the article's). */
export async function deleteArticleTranslations(
  ctx: MutationCtx,
  articleId: Id<"articles">
): Promise<void> {
  const translations = await listTranslationsOfArticle(ctx.db, articleId);
  for (const translation of translations) {
    await ctx.db.delete(translation._id);
  }
}

function toSummary(
  article: Doc<"articles">,
  translation: Doc<"articleTranslations">
): ArticleTranslationSummary {
  return {
    _id: translation._id,
    language: translation.language,
    title: translation.title,
    slug: translation.slug,
    content: translation.content,
    status: translation.status,
    updatedAt: translation.updatedAt,
    contentUpdatedAt: translation.contentUpdatedAt,
    publishedAt: translation.publishedAt,
    outdated: isTranslationOutdated(article, translation),
  };
}

/** Languages of an article for the editor: the default language and each translation. */
export const listForArticle = authQuery({
  args: {
    // The article editor also opens legacy internal articles, which have no translations
    articleId: articleOrLegacyInternalArticleIdValidator,
  },
  permission: "articles.read",
  allowMissingWorkspace: true,
  resolveWorkspaceId: async (ctx, args) => {
    const articleId = ctx.db.normalizeId("articles", args.articleId);
    return articleId ? await resolveArticleWorkspaceId(ctx, articleId) : null;
  },
  handler: async (ctx, args) => {
    const articleId = ctx.db.normalizeId("articles", args.articleId);
    const article = articleId ? await ctx.db.get(articleId) : null;
    if (!article) {
      return null;
    }
    const workspace = await ctx.db.get(article.workspaceId);
    const defaultLanguage = getHelpCenterDefaultLanguage(workspace);
    const translations = await listTranslationsOfArticle(ctx.db, article._id);
    return {
      defaultLanguage,
      languages: [...HELP_CENTER_LANGUAGES],
      articleContentUpdatedAt: article.contentUpdatedAt ?? article.updatedAt,
      translations: translations
        // A translation left in the language that became the default is hidden (see
        // workspaces:updateHelpCenterDefaultLanguage, which refuses that case).
        .filter((translation) => translation.language !== defaultLanguage)
        .map((translation) => toSummary(article, translation))
        .sort(
          (left, right) =>
            HELP_CENTER_LANGUAGES.indexOf(left.language) -
            HELP_CENTER_LANGUAGES.indexOf(right.language)
        ),
    };
  },
});

/** Creates or edits the translation of an article in one language. New translations are drafts. */
export const save = authMutation({
  args: {
    articleId: v.id("articles"),
    language: helpCenterLanguageValidator,
    title: v.string(),
    content: v.string(),
  },
  permission: "articles.create",
  resolveWorkspaceId: async (ctx, args) => await resolveArticleWorkspaceId(ctx, args.articleId),
  handler: async (ctx, args): Promise<Id<"articleTranslations">> => {
    return await saveArticleTranslation(ctx, args);
  },
});

/**
 * Creates or edits the translation of an article in one language. Shared by `save` and the
 * public API (#33); the caller checks the permission.
 */
export async function saveArticleTranslation(
  ctx: MutationCtx,
  args: { articleId: Id<"articles">; language: HelpCenterLanguage; title: string; content: string }
): Promise<Id<"articleTranslations">> {
  const { article, defaultLanguage } = await loadArticleAndDefaultLanguage(ctx, args.articleId);
  if (args.language === defaultLanguage) {
    throw createError(
      "INVALID_INPUT",
      "This is the help center's default language: edit the article itself."
    );
  }
  const title = args.title.trim();
  if (!title) {
    throw createError("INVALID_INPUT", "The translated title is required.");
  }
  if (title.length > MAX_TITLE_LENGTH) {
    throw createError(
      "INVALID_INPUT",
      `The title is longer than ${MAX_TITLE_LENGTH} characters.`
    );
  }

  // Articles not edited since translations exist get their content date now, so later
  // changes of status or order do not mark their translations as outdated.
  if (article.contentUpdatedAt === undefined) {
    await ctx.db.patch(article._id, { contentUpdatedAt: article.updatedAt });
  }

  const now = Date.now();
  const existing = await getTranslation(ctx.db, article._id, args.language);
  if (!existing) {
    const slug = await ensureUniqueTranslationSlug(
      ctx.db,
      article.workspaceId,
      args.language,
      slugifyTranslationTitle(title) || article.slug
    );
    return await ctx.db.insert("articleTranslations", {
      workspaceId: article.workspaceId,
      articleId: article._id,
      language: args.language,
      title,
      slug,
      content: args.content,
      status: "draft",
      createdAt: now,
      updatedAt: now,
      contentUpdatedAt: now,
    });
  }

  const titleChanged = existing.title !== title;
  const contentChanged = titleChanged || existing.content !== args.content;
  if (!contentChanged) {
    return existing._id;
  }
  const slug = titleChanged
    ? await ensureUniqueTranslationSlug(
        ctx.db,
        article.workspaceId,
        args.language,
        slugifyTranslationTitle(title) || article.slug,
        existing._id
      )
    : existing.slug;
  await ctx.db.patch(existing._id, {
    title,
    slug,
    content: args.content,
    updatedAt: now,
    contentUpdatedAt: now,
  });
  if (existing.status === "published" && article.status === "published") {
    await scheduleEmbedding(ctx, article, {
      language: args.language,
      title,
      content: args.content,
    });
    await emitArticleEvent(ctx, "article.updated", article._id, args.language);
  }
  return existing._id;
}

const languageArgs = {
  articleId: v.id("articles"),
  language: helpCenterLanguageValidator,
};

async function requireTranslation(
  ctx: MutationCtx,
  articleId: Id<"articles">,
  language: HelpCenterLanguage
) {
  const { article } = await loadArticleAndDefaultLanguage(ctx, articleId);
  const translation = await getTranslation(ctx.db, article._id, language);
  if (!translation) {
    throw createError("NOT_FOUND", "Translation not found");
  }
  return { article, translation };
}

/** Publishes a translation. Visitors see it once the article itself is published too. */
export const publish = authMutation({
  args: languageArgs,
  permission: "articles.publish",
  resolveWorkspaceId: async (ctx, args) => await resolveArticleWorkspaceId(ctx, args.articleId),
  handler: async (ctx, args) => {
    return await publishArticleTranslation(ctx, args.articleId, args.language);
  },
});

export const unpublish = authMutation({
  args: languageArgs,
  permission: "articles.publish",
  resolveWorkspaceId: async (ctx, args) => await resolveArticleWorkspaceId(ctx, args.articleId),
  handler: async (ctx, args) => {
    return await unpublishArticleTranslation(ctx, args.articleId, args.language);
  },
});

export const remove = authMutation({
  args: languageArgs,
  permission: "articles.delete",
  resolveWorkspaceId: async (ctx, args) => await resolveArticleWorkspaceId(ctx, args.articleId),
  handler: async (ctx, args) => {
    const { article, translation } = await requireTranslation(ctx, args.articleId, args.language);
    await ctx.db.delete(translation._id);
    await scheduleEmbeddingRemoval(ctx, article, args.language);
    if (translation.status === "published" && article.status === "published") {
      await emitArticleEvent(ctx, "article.unpublished", article._id, args.language);
    }
    return { success: true };
  },
});

// Shared by the mutations above and the public API (#33). The caller checks the permission.

/** Publishes a translation. Visitors see it once the article itself is published too. */
export async function publishArticleTranslation(
  ctx: MutationCtx,
  articleId: Id<"articles">,
  language: HelpCenterLanguage
): Promise<Id<"articleTranslations">> {
  const { article, translation } = await requireTranslation(ctx, articleId, language);
  const now = Date.now();
  await ctx.db.patch(translation._id, { status: "published", publishedAt: now, updatedAt: now });
  if (article.status === "published") {
    await scheduleEmbedding(ctx, article, translation);
    // Visitors see a translation once the article itself is published
    await emitArticleEvent(ctx, "article.published", article._id, language);
  }
  return translation._id;
}

export async function unpublishArticleTranslation(
  ctx: MutationCtx,
  articleId: Id<"articles">,
  language: HelpCenterLanguage
): Promise<Id<"articleTranslations">> {
  const { article, translation } = await requireTranslation(ctx, articleId, language);
  await ctx.db.patch(translation._id, {
    status: "draft",
    publishedAt: undefined,
    updatedAt: Date.now(),
  });
  await scheduleEmbeddingRemoval(ctx, article, language);
  if (translation.status === "published" && article.status === "published") {
    await emitArticleEvent(ctx, "article.unpublished", article._id, language);
  }
  return translation._id;
}

/**
 * Language of the articles the AI agent reads for a conversation (#189): the language detected
 * in the visitor's latest message (#69), else the widget's language (#22). Null when unknown.
 */
export const getConversationArticleLanguage = internalQuery({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args): Promise<HelpCenterLanguage | null> => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      return null;
    }
    const detected = toHelpCenterLanguage(conversation.visitorLanguage);
    if (detected) {
      return detected;
    }
    const visitor = conversation.visitorId ? await ctx.db.get(conversation.visitorId) : null;
    return toHelpCenterLanguage(visitor?.language);
  },
});
