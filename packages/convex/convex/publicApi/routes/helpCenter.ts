// Help center: collections, articles and their translations, statistics, and saved replies
// (snippets) (#33). An article is written in the help center's default language; each
// translation is another language. Publishing is a separate action, as in the app.

import { z } from "zod";
import type { Doc } from "../../_generated/dataModel";
import {
  articleMatchesSearch,
  createArticleRecord,
  publishArticleRecord,
  removeArticleRecord,
  unpublishArticleRecord,
  updateArticleRecord,
} from "../../articles";
import { computeArticleStats } from "../../articleStats";
import {
  publishArticleTranslation,
  saveArticleTranslation,
  unpublishArticleTranslation,
} from "../../articleTranslations";
import { createCollection, removeCollection, updateCollection } from "../../collections";
import {
  getHelpCenterDefaultLanguage,
  getTranslation,
  HELP_CENTER_LANGUAGES,
  listTranslationsOfArticle,
} from "../../lib/helpCenterLanguages";
import { getArticleVisibility } from "../../lib/unifiedArticles";
import { createSnippet, updateSnippet } from "../../snippets";
import { apiError, notFound } from "../errors";
import {
  idParam,
  listOf,
  loadOwned,
  paginate,
  paginationQuery,
  readRoute,
  requireMember,
  writeRoute,
} from "../route";
import {
  loadDefaultLanguage,
  serializeArticle,
  serializeArticleSummary,
  serializeArticleTranslation,
  serializeCollection,
  serializeSnippet,
} from "../serializers";

const ARTICLE_SEARCH_SCAN = 1000;
const ARTICLE_SEARCH_RESULTS = 20;

const collectionIdPath = z.object({ collectionId: idParam("Id of the collection.") });
const articleIdPath = z.object({ articleId: idParam("Id of the article.") });
const snippetIdPath = z.object({ snippetId: idParam("Id of the saved reply.") });
const language = z.enum(HELP_CENTER_LANGUAGES).describe("en, fr, es or de.");
const translationPath = z.object({ articleId: idParam("Id of the article."), language });
const visibility = z
  .enum(["public", "internal"])
  .describe("public: help center and widget; internal: the team and the AI agent only.");
const articleStatus = z.enum(["draft", "published", "archived"]);
const articleTags = z.array(z.string().trim().min(1).max(100)).max(50);
const collectionName = z.string().trim().min(1).max(200);

async function articleWithLanguage(ctx: Parameters<typeof loadDefaultLanguage>[0], article: Doc<"articles">) {
  return serializeArticle(article, await loadDefaultLanguage(ctx, article.workspaceId));
}

export const helpCenterRoutes = [
  // ---- Collections ----

  readRoute({
    operationId: "listCollections",
    method: "GET",
    path: "/v1/collections",
    tag: "Help center",
    summary: "List collections",
    description: "Oldest first; parentId gives the tree.",
    input: { query: z.object(paginationQuery).strict() },
    response: "CollectionList",
    handler: async (ctx, api, input) => {
      const { page, nextCursor } = await paginate(
        ctx.db.query("collections").withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId)),
        input.query
      );
      return listOf(page.map(serializeCollection), nextCursor);
    },
  }),

  readRoute({
    operationId: "getCollection",
    method: "GET",
    path: "/v1/collections/{collectionId}",
    tag: "Help center",
    summary: "Get a collection",
    input: { path: collectionIdPath },
    response: "Collection",
    handler: async (ctx, api, input) =>
      serializeCollection(
        await loadOwned(ctx, api, "collections", input.path.collectionId, "Collection")
      ),
  }),

  writeRoute({
    operationId: "createCollection",
    method: "POST",
    path: "/v1/collections",
    tag: "Help center",
    summary: "Create a collection",
    input: {
      body: z
        .object({
          name: collectionName,
          description: z.string().max(2000).optional(),
          icon: z.string().max(100).optional(),
          parentId: z.string().min(1).max(64).optional(),
        })
        .strict(),
    },
    response: "Collection",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const parent = input.body.parentId
        ? await loadOwned(ctx, api, "collections", input.body.parentId, "Collection", "parentId")
        : null;
      const collectionId = await createCollection(ctx, api.workspaceId, {
        name: input.body.name,
        description: input.body.description,
        icon: input.body.icon,
        parentId: parent?._id,
      });
      return serializeCollection((await ctx.db.get(collectionId))!);
    },
  }),

  writeRoute({
    operationId: "updateCollection",
    method: "PATCH",
    path: "/v1/collections/{collectionId}",
    tag: "Help center",
    summary: "Update a collection",
    description:
      "translations replaces the names in the other languages; an entry with an empty name removes that language.",
    input: {
      path: collectionIdPath,
      body: z
        .object({
          name: collectionName.optional(),
          description: z.string().max(2000).optional(),
          icon: z.string().max(100).optional(),
          parentId: z.string().min(1).max(64).nullable().optional(),
          translations: z
            .array(
              z.object({
                language,
                name: z.string().max(200),
                description: z.string().max(2000).optional(),
              })
            )
            .max(HELP_CENTER_LANGUAGES.length)
            .optional(),
        })
        .strict(),
    },
    response: "Collection",
    handler: async (ctx, api, input) => {
      const collection = await loadOwned(ctx, api, "collections", input.path.collectionId, "Collection");
      const parentId =
        input.body.parentId === undefined || input.body.parentId === null
          ? input.body.parentId
          : (await loadOwned(ctx, api, "collections", input.body.parentId, "Collection", "parentId"))._id;
      await updateCollection(ctx, collection, { ...input.body, parentId });
      return serializeCollection((await ctx.db.get(collection._id))!);
    },
  }),

  writeRoute({
    operationId: "deleteCollection",
    method: "DELETE",
    path: "/v1/collections/{collectionId}",
    tag: "Help center",
    summary: "Delete a collection",
    description: "Refused (409) while it holds collections or articles.",
    input: { path: collectionIdPath },
    response: "DeletedCollection",
    handler: async (ctx, api, input) => {
      const collection = await loadOwned(ctx, api, "collections", input.path.collectionId, "Collection");
      await removeCollection(ctx, collection);
      return { object: "collection", id: collection._id, deleted: true };
    },
  }),

  // ---- Articles ----

  readRoute({
    operationId: "listArticles",
    method: "GET",
    path: "/v1/articles",
    tag: "Help center",
    summary: "List articles",
    description:
      "Most recently created first, without their body (get an article for it). Filter by slug to sync articles from files: find by slug, then create or update.",
    input: {
      query: z
        .object({
          ...paginationQuery,
          collectionId: z.string().min(1).max(64).optional(),
          status: articleStatus.optional(),
          visibility: visibility.optional(),
          slug: z.string().min(1).max(300).optional(),
        })
        .strict(),
    },
    response: "ArticleSummaryList",
    handler: async (ctx, api, input) => {
      const filters = input.query;
      // A collection of another workspace answers 404, as an unknown one
      const collectionId = filters.collectionId
        ? (
            await loadOwned(ctx, api, "collections", filters.collectionId, "Collection", "collectionId")
          )._id
        : undefined;
      const query = filters.slug
        ? ctx.db
            .query("articles")
            .withIndex("by_slug", (q) => q.eq("workspaceId", api.workspaceId).eq("slug", filters.slug!))
        : collectionId
          ? ctx.db
              .query("articles")
              .withIndex("by_workspace_and_collection", (q) =>
                q.eq("workspaceId", api.workspaceId).eq("collectionId", collectionId)
              )
          : filters.status
            ? ctx.db
                .query("articles")
                .withIndex("by_status", (q) =>
                  q.eq("workspaceId", api.workspaceId).eq("status", filters.status!)
                )
            : ctx.db.query("articles").withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId));
      const { page, nextCursor } = await paginate(query.order("desc"), filters);
      const defaultLanguage = await loadDefaultLanguage(ctx, api.workspaceId);
      const articles = page.filter(
        (article) =>
          article.workspaceId === api.workspaceId &&
          (!collectionId || article.collectionId === collectionId) &&
          (!filters.status || article.status === filters.status) &&
          (!filters.visibility || getArticleVisibility(article) === filters.visibility)
      );
      return listOf(
        articles.map((article) => serializeArticleSummary(article, defaultLanguage)),
        nextCursor
      );
    },
  }),

  readRoute({
    operationId: "searchArticles",
    method: "GET",
    path: "/v1/articles/search",
    tag: "Help center",
    summary: "Search articles",
    description: `Articles whose title or body contains the text, most recently updated first, ${ARTICLE_SEARCH_RESULTS} at most. Counts against the search rate limit.`,
    input: {
      query: z
        .object({
          q: z.string().trim().min(1).max(200),
          status: articleStatus.optional(),
          visibility: visibility.optional(),
        })
        .strict(),
    },
    response: "ArticleSummaryList",
    rateLimit: "search",
    handler: async (ctx, api, input) => {
      const term = input.query.q.toLowerCase();
      const scanned = await ctx.db
        .query("articles")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId))
        .order("desc")
        .take(ARTICLE_SEARCH_SCAN);
      const defaultLanguage = await loadDefaultLanguage(ctx, api.workspaceId);
      const found = scanned
        .filter(
          (article) =>
            (!input.query.status || article.status === input.query.status) &&
            (!input.query.visibility || getArticleVisibility(article) === input.query.visibility) &&
            articleMatchesSearch(article, term)
        )
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, ARTICLE_SEARCH_RESULTS);
      return listOf(found.map((article) => serializeArticleSummary(article, defaultLanguage)));
    },
  }),

  readRoute({
    operationId: "getArticle",
    method: "GET",
    path: "/v1/articles/{articleId}",
    tag: "Help center",
    summary: "Get an article",
    input: { path: articleIdPath },
    response: "Article",
    handler: async (ctx, api, input) =>
      await articleWithLanguage(ctx, await loadOwned(ctx, api, "articles", input.path.articleId, "Article")),
  }),

  writeRoute({
    operationId: "createArticle",
    method: "POST",
    path: "/v1/articles",
    tag: "Help center",
    summary: "Create an article",
    description: "Created as a draft: publish it with the publish action.",
    input: {
      body: z
        .object({
          title: z.string().trim().min(1).max(300),
          body: z.string().max(500_000).describe("Markdown."),
          collectionId: z.string().min(1).max(64).optional(),
          visibility: visibility.optional(),
          tags: articleTags.optional(),
          authorId: idParam("Member shown as the author.").optional(),
        })
        .strict(),
    },
    response: "Article",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const collection = input.body.collectionId
        ? await loadOwned(ctx, api, "collections", input.body.collectionId, "Collection", "collectionId")
        : null;
      const author = input.body.authorId
        ? (await requireMember(ctx, api, input.body.authorId, "authorId")).userId
        : api.actorId;
      const articleId = await createArticleRecord(ctx, api.workspaceId, {
        title: input.body.title,
        content: input.body.body,
        collectionId: collection?._id,
        visibility: input.body.visibility,
        tags: input.body.tags,
        authorId: author,
      });
      return await articleWithLanguage(ctx, (await ctx.db.get(articleId))!);
    },
  }),

  writeRoute({
    operationId: "updateArticle",
    method: "PATCH",
    path: "/v1/articles/{articleId}",
    tag: "Help center",
    summary: "Update an article",
    description:
      "A new title changes the slug. Changing the title or body marks the translations as outdated; a published article is indexed again for the AI agent.",
    input: {
      path: articleIdPath,
      body: z
        .object({
          title: z.string().trim().min(1).max(300).optional(),
          body: z.string().max(500_000).optional(),
          collectionId: z.string().min(1).max(64).optional(),
          visibility: visibility.optional(),
          tags: articleTags.optional(),
        })
        .strict(),
    },
    response: "Article",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const collection = input.body.collectionId
        ? await loadOwned(ctx, api, "collections", input.body.collectionId, "Collection", "collectionId")
        : null;
      await updateArticleRecord(ctx, article, {
        title: input.body.title,
        content: input.body.body,
        collectionId: collection?._id,
        visibility: input.body.visibility,
        tags: input.body.tags,
      });
      return await articleWithLanguage(ctx, (await ctx.db.get(article._id))!);
    },
  }),

  writeRoute({
    operationId: "deleteArticle",
    method: "DELETE",
    path: "/v1/articles/{articleId}",
    tag: "Help center",
    summary: "Delete an article",
    description: "With its translations.",
    input: { path: articleIdPath },
    response: "DeletedArticle",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      await removeArticleRecord(ctx, article);
      return { object: "article", id: article._id, deleted: true };
    },
  }),

  writeRoute({
    operationId: "publishArticle",
    method: "POST",
    path: "/v1/articles/{articleId}/publish",
    tag: "Help center",
    summary: "Publish an article",
    description: "In the help center and the widget (public) and for the AI agent.",
    input: { path: articleIdPath },
    response: "Article",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      await publishArticleRecord(ctx, { kind: "article", article });
      return await articleWithLanguage(ctx, (await ctx.db.get(article._id))!);
    },
  }),

  writeRoute({
    operationId: "unpublishArticle",
    method: "POST",
    path: "/v1/articles/{articleId}/unpublish",
    tag: "Help center",
    summary: "Unpublish an article",
    description: "Back to draft.",
    input: { path: articleIdPath },
    response: "Article",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      await unpublishArticleRecord(ctx, { kind: "article", article });
      return await articleWithLanguage(ctx, (await ctx.db.get(article._id))!);
    },
  }),

  readRoute({
    operationId: "getArticleStats",
    method: "GET",
    path: "/v1/articles/{articleId}/stats",
    tag: "Help center",
    summary: "Views and votes of an article",
    input: {
      path: articleIdPath,
      query: z
        .object({
          days: z.enum(["7", "30", "90"]).optional().describe("Period in days (default 30)."),
        })
        .strict(),
    },
    response: "ArticleStats",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const days = Number(input.query.days ?? "30") as 7 | 30 | 90;
      const stats = await computeArticleStats(ctx, article._id, days);
      return { object: "article_stats", articleId: article._id, days, ...stats };
    },
  }),

  // ---- Translations ----

  readRoute({
    operationId: "listArticleTranslations",
    method: "GET",
    path: "/v1/articles/{articleId}/translations",
    tag: "Help center",
    summary: "List the translations of an article",
    input: { path: articleIdPath },
    response: "ArticleTranslationList",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const defaultLanguage = getHelpCenterDefaultLanguage(await ctx.db.get(api.workspaceId));
      const translations = await listTranslationsOfArticle(ctx.db, article._id);
      return listOf(
        translations
          .filter((translation) => translation.language !== defaultLanguage)
          .map((translation) => serializeArticleTranslation(article, translation))
      );
    },
  }),

  readRoute({
    operationId: "getArticleTranslation",
    method: "GET",
    path: "/v1/articles/{articleId}/translations/{language}",
    tag: "Help center",
    summary: "Get the translation of an article in one language",
    input: { path: translationPath },
    response: "ArticleTranslation",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const translation = await getTranslation(ctx.db, article._id, input.path.language);
      if (!translation) {
        throw notFound("Translation", "language");
      }
      return serializeArticleTranslation(article, translation);
    },
  }),

  writeRoute({
    operationId: "putArticleTranslation",
    method: "PUT",
    path: "/v1/articles/{articleId}/translations/{language}",
    tag: "Help center",
    summary: "Create or replace the translation of an article",
    description:
      "A new translation is a draft: publish it with the publish action. Refused for the help center's default language: update the article itself.",
    input: {
      path: translationPath,
      body: z
        .object({
          title: z.string().trim().min(1).max(300),
          body: z.string().max(500_000).describe("Markdown."),
        })
        .strict(),
    },
    response: "ArticleTranslation",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const translationId = await saveArticleTranslation(ctx, {
        articleId: article._id,
        language: input.path.language,
        title: input.body.title,
        content: input.body.body,
      });
      const translation = await ctx.db.get(translationId);
      if (!translation) {
        throw apiError(500, "internal_error", "The translation was not saved.");
      }
      return serializeArticleTranslation((await ctx.db.get(article._id))!, translation);
    },
  }),

  writeRoute({
    operationId: "publishArticleTranslation",
    method: "POST",
    path: "/v1/articles/{articleId}/translations/{language}/publish",
    tag: "Help center",
    summary: "Publish a translation",
    description: "Visible once the article itself is published too.",
    input: { path: translationPath },
    response: "ArticleTranslation",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const translationId = await publishArticleTranslation(ctx, article._id, input.path.language);
      return serializeArticleTranslation(article, (await ctx.db.get(translationId))!);
    },
  }),

  writeRoute({
    operationId: "unpublishArticleTranslation",
    method: "POST",
    path: "/v1/articles/{articleId}/translations/{language}/unpublish",
    tag: "Help center",
    summary: "Unpublish a translation",
    input: { path: translationPath },
    response: "ArticleTranslation",
    handler: async (ctx, api, input) => {
      const article = await loadOwned(ctx, api, "articles", input.path.articleId, "Article");
      const translationId = await unpublishArticleTranslation(ctx, article._id, input.path.language);
      return serializeArticleTranslation(article, (await ctx.db.get(translationId))!);
    },
  }),

  // ---- Saved replies ----

  readRoute({
    operationId: "listSnippets",
    method: "GET",
    path: "/v1/snippets",
    tag: "Saved replies",
    summary: "List saved replies",
    description: "Replies the team reuses; an agent can answer with them as the team does.",
    input: { query: z.object(paginationQuery).strict() },
    response: "SnippetList",
    handler: async (ctx, api, input) => {
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("snippets")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId))
          .order("desc"),
        input.query
      );
      return listOf(page.map(serializeSnippet), nextCursor);
    },
  }),

  readRoute({
    operationId: "getSnippet",
    method: "GET",
    path: "/v1/snippets/{snippetId}",
    tag: "Saved replies",
    summary: "Get a saved reply",
    input: { path: snippetIdPath },
    response: "Snippet",
    handler: async (ctx, api, input) =>
      serializeSnippet(await loadOwned(ctx, api, "snippets", input.path.snippetId, "Saved reply")),
  }),

  writeRoute({
    operationId: "createSnippet",
    method: "POST",
    path: "/v1/snippets",
    tag: "Saved replies",
    summary: "Create a saved reply",
    input: {
      body: z
        .object({
          name: z.string().trim().min(1).max(200),
          body: z.string().min(1).max(50_000),
          shortcut: z.string().trim().min(1).max(50).optional(),
        })
        .strict(),
    },
    response: "Snippet",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const snippetId = await createSnippet(ctx, api.workspaceId, {
        name: input.body.name,
        content: input.body.body,
        shortcut: input.body.shortcut,
        createdBy: api.actorId,
      });
      return serializeSnippet((await ctx.db.get(snippetId))!);
    },
  }),

  writeRoute({
    operationId: "updateSnippet",
    method: "PATCH",
    path: "/v1/snippets/{snippetId}",
    tag: "Saved replies",
    summary: "Update a saved reply",
    input: {
      path: snippetIdPath,
      body: z
        .object({
          name: z.string().trim().min(1).max(200).optional(),
          body: z.string().min(1).max(50_000).optional(),
          shortcut: z.string().trim().min(1).max(50).optional(),
        })
        .strict(),
    },
    response: "Snippet",
    handler: async (ctx, api, input) => {
      const snippet = await loadOwned(ctx, api, "snippets", input.path.snippetId, "Saved reply");
      await updateSnippet(ctx, snippet, {
        name: input.body.name,
        content: input.body.body,
        shortcut: input.body.shortcut,
      });
      return serializeSnippet((await ctx.db.get(snippet._id))!);
    },
  }),

  writeRoute({
    operationId: "deleteSnippet",
    method: "DELETE",
    path: "/v1/snippets/{snippetId}",
    tag: "Saved replies",
    summary: "Delete a saved reply",
    input: { path: snippetIdPath },
    response: "DeletedSnippet",
    handler: async (ctx, api, input) => {
      const snippet = await loadOwned(ctx, api, "snippets", input.path.snippetId, "Saved reply");
      await ctx.db.delete(snippet._id);
      return { object: "snippet", id: snippet._id, deleted: true };
    },
  }),
];
