import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { embedMany } from "ai";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { createEmbeddingClient } from "../lib/aiProviders";
import {
  DEFAULT_CONTENT_EMBEDDING_MODEL,
  hasLegacyContentEmbeddingSetting,
} from "../lib/embeddingModels";
import { isInternalArticle } from "../lib/unifiedArticles";

// Cleanup migration for #310: for every workspace whose setting was a legacy model
// (such as text-embedding-ada-002), re-indexes all of its searchable contents
// (articles, internal articles, translations, snippets, visitor agent website chunks)
// with text-embedding-3-small in bounded, scheduled batches before normalizing the setting.
// Run with: npx convex run migrations/normalizeEmbeddingModel:migrate

const DEFAULT_WORKSPACE_BATCH_SIZE = 25;
const DEFAULT_ITEM_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 50;
const EMBED_CONCURRENCY = 4;

const reindexStageValidator = v.union(
  v.literal("articles"),
  v.literal("legacyInternalArticles"),
  v.literal("articleTranslations"),
  v.literal("snippets"),
  v.literal("websitePageChunks")
);

type ReindexStage =
  | "articles"
  | "legacyInternalArticles"
  | "articleTranslations"
  | "snippets"
  | "websitePageChunks";

type ContentItem = {
  contentType: "article" | "internalArticle" | "snippet";
  contentId: string;
  title: string;
  content: string;
  language?: string;
};

type WebsiteChunkItem = {
  chunkId: Id<"websitePageChunks">;
  title: string;
  content: string;
};

type ReadReindexBatchArgs = {
  settingsId: Id<"aiAgentSettings">;
  workspaceId: Id<"workspaces">;
  stage: ReindexStage;
  cursor?: string | null;
  batchSize?: number;
};

type ReadReindexBatchResult =
  | { skip: true }
  | {
      skip: false;
      contentItems: ContentItem[];
      websiteChunks: WebsiteChunkItem[];
      isDone: boolean;
      continueCursor: string;
      nextStage: ReindexStage | null;
    };

type PatchWebsiteChunkEmbeddingsArgs = {
  updates: Array<{ chunkId: Id<"websitePageChunks">; embedding: number[] }>;
};

type CompleteWorkspaceArgs = {
  settingsId: Id<"aiAgentSettings">;
  workspaceId: Id<"workspaces">;
};

type ReindexWorkspaceBatchArgs = {
  settingsId: Id<"aiAgentSettings">;
  workspaceId: Id<"workspaces">;
  stage: ReindexStage;
  cursor?: string | null;
  batchSize?: number;
};

type MigrateArgs = {
  cursor?: string | null;
  batchSize?: number;
  itemBatchSize?: number;
};

type GenerateEmbeddingArgs = {
  workspaceId: Id<"workspaces">;
  contentType: "article" | "internalArticle" | "snippet";
  contentId: string;
  title: string;
  content: string;
  language?: string;
  force?: boolean;
};

type InternalQueryRef<Args extends Record<string, unknown>, Return = unknown> = FunctionReference<
  "query",
  "internal",
  Args,
  Return
>;
type InternalMutationRef<Args extends Record<string, unknown>, Return = unknown> = FunctionReference<
  "mutation",
  "internal",
  Args,
  Return
>;
type InternalActionRef<Args extends Record<string, unknown>, Return = unknown> = FunctionReference<
  "action",
  "internal",
  Args,
  Return
>;

const READ_REINDEX_BATCH_REF = makeFunctionReference<
  "query",
  ReadReindexBatchArgs,
  ReadReindexBatchResult
>("migrations/normalizeEmbeddingModel:readReindexBatch") as unknown as InternalQueryRef<
  ReadReindexBatchArgs,
  ReadReindexBatchResult
>;

const PATCH_WEBSITE_CHUNKS_REF = makeFunctionReference<
  "mutation",
  PatchWebsiteChunkEmbeddingsArgs,
  null
>("migrations/normalizeEmbeddingModel:patchWebsitePageChunkEmbeddings") as unknown as InternalMutationRef<
  PatchWebsiteChunkEmbeddingsArgs,
  null
>;

const COMPLETE_WORKSPACE_REF = makeFunctionReference<
  "mutation",
  CompleteWorkspaceArgs,
  null
>("migrations/normalizeEmbeddingModel:completeWorkspaceNormalization") as unknown as InternalMutationRef<
  CompleteWorkspaceArgs,
  null
>;

const REINDEX_WORKSPACE_BATCH_REF = makeFunctionReference<
  "action",
  ReindexWorkspaceBatchArgs,
  null
>("migrations/normalizeEmbeddingModel:reindexWorkspaceBatch") as unknown as InternalActionRef<
  ReindexWorkspaceBatchArgs,
  null
>;

const MIGRATE_REF = makeFunctionReference<"mutation", MigrateArgs, unknown>(
  "migrations/normalizeEmbeddingModel:migrate"
) as unknown as InternalMutationRef<MigrateArgs, unknown>;

const GENERATE_EMBEDDING_REF = makeFunctionReference<"action", GenerateEmbeddingArgs, unknown>(
  "embeddings:generateInternal"
) as unknown as InternalActionRef<GenerateEmbeddingArgs, unknown>;

function getShallowRunQuery(ctx: { runQuery: unknown }) {
  return ctx.runQuery as <Args extends Record<string, unknown>, Return>(
    ref: InternalQueryRef<Args, Return>,
    args: Args
  ) => Promise<Return>;
}

function getShallowRunMutation(ctx: { runMutation: unknown }) {
  return ctx.runMutation as <Args extends Record<string, unknown>, Return>(
    ref: InternalMutationRef<Args, Return>,
    args: Args
  ) => Promise<Return>;
}

function getShallowRunAction(ctx: { runAction: unknown }) {
  return ctx.runAction as <Args extends Record<string, unknown>, Return>(
    ref: InternalActionRef<Args, Return>,
    args: Args
  ) => Promise<Return>;
}

function getShallowRunAfter(ctx: { scheduler: { runAfter: unknown } }) {
  return ctx.scheduler.runAfter as <
    Type extends "action" | "mutation",
    Args extends Record<string, unknown>,
    Return = unknown,
  >(
    delayMs: number,
    ref: FunctionReference<Type, "internal", Args, Return>,
    args: Args
  ) => Promise<unknown>;
}

function clampBatchSize(value: number | undefined, fallback: number): number {
  return Math.min(Math.max(value ?? fallback, 1), MAX_BATCH_SIZE);
}

const NEXT_STAGE: Record<ReindexStage, ReindexStage | null> = {
  articles: "legacyInternalArticles",
  legacyInternalArticles: "articleTranslations",
  articleTranslations: "snippets",
  snippets: "websitePageChunks",
  websitePageChunks: null,
};

export const readReindexBatch = internalQuery({
  args: {
    settingsId: v.id("aiAgentSettings"),
    workspaceId: v.id("workspaces"),
    stage: reindexStageValidator,
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<ReadReindexBatchResult> => {
    const settings = await ctx.db.get(args.settingsId);
    if (
      !settings ||
      settings.workspaceId !== args.workspaceId ||
      !hasLegacyContentEmbeddingSetting(settings.embeddingModel)
    ) {
      return { skip: true };
    }

    const numItems = clampBatchSize(args.batchSize, DEFAULT_ITEM_BATCH_SIZE);
    const cursor = args.cursor ?? null;
    const contentItems: ContentItem[] = [];
    const websiteChunks: WebsiteChunkItem[] = [];
    let isDone = true;
    let continueCursor = "";

    if (args.stage === "articles") {
      const page = await ctx.db
        .query("articles")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .paginate({ cursor, numItems });
      for (const article of page.page) {
        if (article.status !== "published") {
          continue;
        }
        contentItems.push({
          contentType: isInternalArticle(article) ? "internalArticle" : "article",
          contentId: article._id,
          title: article.title,
          content: article.content,
        });
      }
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else if (args.stage === "legacyInternalArticles") {
      const page = await ctx.db
        .query("internalArticles")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .paginate({ cursor, numItems });
      for (const legacyArticle of page.page) {
        if (legacyArticle.status !== "published") {
          continue;
        }
        const migrated = await ctx.db
          .query("articles")
          .withIndex("by_legacy_internal_article", (q) =>
            q.eq("legacyInternalArticleId", legacyArticle._id)
          )
          .first();
        if (migrated) {
          continue;
        }
        contentItems.push({
          contentType: "internalArticle",
          contentId: legacyArticle._id,
          title: legacyArticle.title,
          content: legacyArticle.content,
        });
      }
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else if (args.stage === "articleTranslations") {
      const page = await ctx.db
        .query("articleTranslations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .paginate({ cursor, numItems });
      for (const translation of page.page) {
        if (translation.status !== "published") {
          continue;
        }
        const article = await ctx.db.get(translation.articleId);
        if (!article || article.status !== "published") {
          continue;
        }
        contentItems.push({
          contentType: isInternalArticle(article) ? "internalArticle" : "article",
          contentId: article._id,
          title: translation.title,
          content: translation.content,
          language: translation.language,
        });
      }
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else if (args.stage === "snippets") {
      const page = await ctx.db
        .query("snippets")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .paginate({ cursor, numItems });
      for (const snippet of page.page) {
        contentItems.push({
          contentType: "snippet",
          contentId: snippet._id,
          title: snippet.name,
          content: snippet.content,
        });
      }
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else {
      const page = await ctx.db
        .query("websitePageChunks")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .paginate({ cursor, numItems });
      for (const chunk of page.page) {
        websiteChunks.push({
          chunkId: chunk._id,
          title: chunk.title,
          content: chunk.content,
        });
      }
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    }

    return {
      skip: false,
      contentItems,
      websiteChunks,
      isDone,
      continueCursor,
      nextStage: NEXT_STAGE[args.stage],
    };
  },
});

export const patchWebsitePageChunkEmbeddings = internalMutation({
  args: {
    updates: v.array(
      v.object({
        chunkId: v.id("websitePageChunks"),
        embedding: v.array(v.float64()),
      })
    ),
  },
  handler: async (ctx, args): Promise<null> => {
    for (const update of args.updates) {
      const chunk = await ctx.db.get(update.chunkId);
      if (chunk) {
        await ctx.db.patch(update.chunkId, { embedding: update.embedding });
      }
    }
    return null;
  },
});

export const completeWorkspaceNormalization = internalMutation({
  args: {
    settingsId: v.id("aiAgentSettings"),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args): Promise<null> => {
    const settings = await ctx.db.get(args.settingsId);
    if (
      !settings ||
      settings.workspaceId !== args.workspaceId ||
      settings.embeddingModel === DEFAULT_CONTENT_EMBEDDING_MODEL
    ) {
      return null;
    }
    await ctx.db.patch(args.settingsId, {
      embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
      updatedAt: Date.now(),
    });
    return null;
  },
});

async function runLimited<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  let nextIndex = 0;
  const workers = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (nextIndex < items.length) {
        const current = items[nextIndex++];
        await worker(current);
      }
    })
  );
}

export const reindexWorkspaceBatch = internalAction({
  args: {
    settingsId: v.id("aiAgentSettings"),
    workspaceId: v.id("workspaces"),
    stage: reindexStageValidator,
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<null> => {
    const runQuery = getShallowRunQuery(ctx);
    const batchSize = clampBatchSize(args.batchSize, DEFAULT_ITEM_BATCH_SIZE);
    const batch = await runQuery(READ_REINDEX_BATCH_REF, {
      settingsId: args.settingsId,
      workspaceId: args.workspaceId,
      stage: args.stage,
      cursor: args.cursor ?? null,
      batchSize,
    });

    if (batch.skip) {
      return null;
    }

    const runAction = getShallowRunAction(ctx);
    if (batch.contentItems.length > 0) {
      await runLimited(batch.contentItems, EMBED_CONCURRENCY, async (item) => {
        await runAction(GENERATE_EMBEDDING_REF, {
          workspaceId: args.workspaceId,
          contentType: item.contentType,
          contentId: item.contentId,
          title: item.title,
          content: item.content,
          ...(item.language ? { language: item.language } : {}),
          force: true,
        });
      });
    }

    if (batch.websiteChunks.length > 0) {
      const aiClient = createEmbeddingClient();
      const { embeddings } = await embedMany({
        model: aiClient.embedding(DEFAULT_CONTENT_EMBEDDING_MODEL),
        values: batch.websiteChunks.map((chunk) => `${chunk.title}\n\n${chunk.content}`),
      });
      const runMutation = getShallowRunMutation(ctx);
      await runMutation(PATCH_WEBSITE_CHUNKS_REF, {
        updates: batch.websiteChunks.map((chunk, index) => ({
          chunkId: chunk.chunkId,
          embedding: embeddings[index],
        })),
      });
    }

    if (!batch.isDone) {
      const runAfter = getShallowRunAfter(ctx);
      await runAfter(0, REINDEX_WORKSPACE_BATCH_REF, {
        settingsId: args.settingsId,
        workspaceId: args.workspaceId,
        stage: args.stage,
        cursor: batch.continueCursor,
        batchSize,
      });
      return null;
    }

    if (batch.nextStage !== null) {
      const runAfter = getShallowRunAfter(ctx);
      await runAfter(0, REINDEX_WORKSPACE_BATCH_REF, {
        settingsId: args.settingsId,
        workspaceId: args.workspaceId,
        stage: batch.nextStage,
        cursor: null,
        batchSize,
      });
      return null;
    }

    const runMutation = getShallowRunMutation(ctx);
    await runMutation(COMPLETE_WORKSPACE_REF, {
      settingsId: args.settingsId,
      workspaceId: args.workspaceId,
    });
    return null;
  },
});

export const migrate = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    itemBatchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const batchSize = clampBatchSize(args.batchSize, DEFAULT_WORKSPACE_BATCH_SIZE);
    const itemBatchSize = clampBatchSize(args.itemBatchSize, DEFAULT_ITEM_BATCH_SIZE);
    const page = await ctx.db
      .query("aiAgentSettings")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    let scheduled = 0;
    let normalized = 0;
    const runAfter = getShallowRunAfter(ctx);

    for (const doc of page.page) {
      if (
        doc.embeddingModel === undefined ||
        doc.embeddingModel === DEFAULT_CONTENT_EMBEDDING_MODEL
      ) {
        continue;
      }

      if (hasLegacyContentEmbeddingSetting(doc.embeddingModel)) {
        // Read the legacy setting before cleaning: only normalize after re-indexing completes.
        await runAfter(scheduled * 200, REINDEX_WORKSPACE_BATCH_REF, {
          settingsId: doc._id,
          workspaceId: doc.workspaceId,
          stage: "articles",
          cursor: null,
          batchSize: itemBatchSize,
        });
        scheduled += 1;
      } else {
        await ctx.db.patch(doc._id, {
          embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
          updatedAt: Date.now(),
        });
        normalized += 1;
      }
    }

    if (!page.isDone) {
      await runAfter(0, MIGRATE_REF, {
        cursor: page.continueCursor,
        batchSize,
        itemBatchSize,
      });
    }

    const inProgress = !page.isDone || scheduled > 0;
    return {
      status: inProgress ? "in_progress" : "complete",
      message: `Scheduled re-indexing for ${scheduled} workspace(s), normalized ${normalized} empty setting(s)`,
      scheduled,
      normalized,
    };
  },
});

export const verifyMigration = internalMutation({
  args: {},
  handler: async (ctx) => {
    let totalSettings = 0;
    let legacyEmbeddingModelCount = 0;
    const sampleIds: Id<"aiAgentSettings">[] = [];

    for await (const doc of ctx.db.query("aiAgentSettings")) {
      totalSettings += 1;
      if (
        doc.embeddingModel !== undefined &&
        doc.embeddingModel !== DEFAULT_CONTENT_EMBEDDING_MODEL
      ) {
        legacyEmbeddingModelCount += 1;
        if (sampleIds.length < 10) {
          sampleIds.push(doc._id);
        }
      }
    }

    return {
      totalSettings,
      legacyEmbeddingModelCount,
      migrationComplete: legacyEmbeddingModelCount === 0,
      sampleIds,
    };
  },
});
