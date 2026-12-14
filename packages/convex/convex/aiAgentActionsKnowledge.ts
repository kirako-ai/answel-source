import { internalAction } from "./_generated/server";
import { v } from "convex/values";
import { embed } from "ai";
import { createEmbeddingClient } from "./lib/aiProviders";
import { DEFAULT_CONTENT_EMBEDDING_MODEL, resolveContentEmbeddingModel } from "./lib/embeddingModels";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import type { Id } from "./_generated/dataModel";

const RUNTIME_KNOWLEDGE_DEFAULT_LIMIT = 5;
const RUNTIME_KNOWLEDGE_MAX_LIMIT = 20;

export const knowledgeSourceValidator = v.union(
  v.literal("articles"),
  v.literal("internalArticles"),
  v.literal("snippets")
);

type SuggestionContentType = "article" | "internalArticle" | "snippet";
type SuggestionContentRecord = { content: string; title: string } | null;
type EmbeddingRecord = {
  contentType: SuggestionContentType;
  contentId: string;
} | null;
type RuntimeKnowledgeResult = {
  id: string;
  type: SuggestionContentType | "webPage";
  title: string;
  content: string;
  relevanceScore: number;
  // Address of a website page (#250)
  url?: string;
};

type WebsiteChunk = { id: Id<"websitePageChunks">; url: string; title: string; content: string };

type GetChunksByIdsArgs = { ids: Id<"websitePageChunks">[] };
type InternalQueryRef<Args extends Record<string, unknown>, Return = unknown> = FunctionReference<
  "query",
  "internal" | "public",
  Args,
  Return
>;

type GetContentByIdArgs = {
  contentType: SuggestionContentType;
  contentId: string;
  language?: string;
};

type ConversationArgs = {
  conversationId: Id<"conversations">;
};

type GetEmbeddingByIdArgs = {
  id: Id<"contentEmbeddings">;
};

function getShallowRunQuery(ctx: { runQuery: unknown }) {
  return ctx.runQuery as <Args extends Record<string, unknown>, Return>(
    queryRef: InternalQueryRef<Args, Return>,
    queryArgs: Args
  ) => Promise<Return>;
}

const GET_CONTENT_BY_ID_REF = makeFunctionReference<
  "query",
  GetContentByIdArgs,
  SuggestionContentRecord
>("suggestions:getContentById") as InternalQueryRef<GetContentByIdArgs, SuggestionContentRecord>;

const GET_CONVERSATION_ARTICLE_LANGUAGE_REF = makeFunctionReference<
  "query",
  ConversationArgs,
  string | null
>("articleTranslations:getConversationArticleLanguage") as InternalQueryRef<
  ConversationArgs,
  string | null
>;

const GET_WEBSITE_CHUNKS_BY_IDS_REF = makeFunctionReference<
  "query",
  GetChunksByIdsArgs,
  WebsiteChunk[]
>("websiteSources:getChunksByIds") as InternalQueryRef<GetChunksByIdsArgs, WebsiteChunk[]>;

const GET_EMBEDDING_BY_ID_REF = makeFunctionReference<
  "query",
  GetEmbeddingByIdArgs,
  EmbeddingRecord
>("suggestions:getEmbeddingById") as InternalQueryRef<GetEmbeddingByIdArgs, EmbeddingRecord>;

export const getRelevantKnowledgeForRuntimeAction = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    knowledgeSources: v.optional(v.array(knowledgeSourceValidator)),
    limit: v.optional(v.number()),
    embeddingModel: v.optional(v.string()),
    // Articles are read in the conversation's language when translated (#189)
    conversationId: v.optional(v.id("conversations")),
    // Pages of the customer's website, for the visitor agent (#250)
    includeWebsite: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<RuntimeKnowledgeResult[]> => {
    const aiClient = createEmbeddingClient();
    const runQuery = getShallowRunQuery(ctx);
    const language = args.conversationId
      ? await runQuery(GET_CONVERSATION_ARTICLE_LANGUAGE_REF, {
          conversationId: args.conversationId,
        })
      : null;

    const embeddingModel = resolveContentEmbeddingModel(
      args.embeddingModel?.trim() || DEFAULT_CONTENT_EMBEDDING_MODEL
    );

    // 1. Embed the query
    const { embedding } = await embed({
      model: aiClient.embedding(embeddingModel),
      value: args.query,
    });

    const limit = Math.max(
      1,
      Math.min(args.limit ?? RUNTIME_KNOWLEDGE_DEFAULT_LIMIT, RUNTIME_KNOWLEDGE_MAX_LIMIT)
    );

    // 2. Vector search
    const results = await ctx.vectorSearch("contentEmbeddings", "by_embedding", {
      vector: embedding,
      limit: limit * 8,
      filter: (q) => q.eq("workspaceId", args.workspaceId),
    });

    // 3. Fetch full embedding docs to get contentType and filter them
    const docs = await Promise.all(
      results.map(async (r) => {
        const doc = await runQuery(GET_EMBEDDING_BY_ID_REF, { id: r._id });
        if (!doc) return null;
        return { ...doc, _score: r._score };
      })
    );

    let filteredDocs = docs.filter((d): d is NonNullable<(typeof docs)[number]> => d !== null);

    // Without a list every type is searched; an empty list searches none (#288)
    if (args.knowledgeSources) {
      const sourceSet = new Set(
        args.knowledgeSources.map((s) =>
          s === "articles" ? "article" : s === "internalArticles" ? "internalArticle" : "snippet"
        )
      );
      filteredDocs = filteredDocs.filter((d) => sourceSet.has(d.contentType));
    }

    const dedupedDocs: typeof filteredDocs = [];
    const seen = new Set<string>();
    for (const doc of filteredDocs) {
      const key = `${doc.contentType}:${doc.contentId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      dedupedDocs.push(doc);
      if (dedupedDocs.length >= limit) {
        break;
      }
    }

    // 4. Fetch the actual content
    const enrichedResults = await Promise.all(
      dedupedDocs.map(async (doc) => {
        const content = await runQuery(GET_CONTENT_BY_ID_REF, {
          contentType: doc.contentType,
          contentId: doc.contentId,
          ...(language ? { language } : {}),
        });

        if (!content) return null;

        return {
          id: doc.contentId,
          type:
            doc.contentType === "article"
              ? "article"
              : doc.contentType === "internalArticle"
                ? "internalArticle"
                : "snippet",
          title: content.title,
          content: content.content,
          relevanceScore: doc._score * 100, // Roughly map vector search score to legacy 0-100 scale
        };
      })
    );

    const knowledge = enrichedResults.filter((r): r is RuntimeKnowledgeResult => r !== null);
    if (!args.includeWebsite) {
      return knowledge;
    }

    // 5. Website pages: same query vector, merged with the articles by score
    const websiteResults = await ctx.vectorSearch("websitePageChunks", "by_embedding", {
      vector: embedding,
      limit,
      filter: (q) => q.eq("workspaceId", args.workspaceId),
    });
    const scores = new Map(websiteResults.map((result) => [result._id, result._score]));
    const chunks = await runQuery(GET_WEBSITE_CHUNKS_BY_IDS_REF, {
      ids: websiteResults.map((result) => result._id),
    });
    const websiteKnowledge: RuntimeKnowledgeResult[] = chunks.map((chunk) => ({
      id: chunk.id,
      type: "webPage",
      title: chunk.title,
      content: chunk.content,
      url: chunk.url,
      relevanceScore: (scores.get(chunk.id) ?? 0) * 100,
    }));
    return [...knowledge, ...websiteKnowledge]
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit);
  },
});
