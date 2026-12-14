import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockEmbeddingModelFactory, mockEmbed, mockEmbedMany } = vi.hoisted(() => ({
  mockEmbeddingModelFactory: vi.fn((modelId: string) => ({ modelId })),
  mockEmbed: vi.fn(),
  mockEmbedMany: vi.fn(),
}));

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  embed: (args: { model: { modelId: string }; value: string }) => mockEmbed(args),
  embedMany: (args: { model: { modelId: string }; values: string[] }) => mockEmbedMany(args),
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => ({ embedding: mockEmbeddingModelFactory })),
}));

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  CONTENT_EMBEDDING_INDEX_DIMENSIONS,
  DEFAULT_CONTENT_EMBEDDING_MODEL,
  LEGACY_CONTENT_EMBEDDING_MODEL,
} from "../convex/lib/embeddingModels";

const modules = import.meta.glob("../convex/**/*.ts");

function unitVector(dimensions = CONTENT_EMBEDDING_INDEX_DIMENSIONS, hotIndex = 0): number[] {
  return Array.from({ length: dimensions }, (_, index) => (index === hotIndex ? 1 : 0));
}

async function sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

describe("fixed embedding model (#310)", () => {
  let t: ReturnType<typeof convexTest>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    process.env.OPENAI_API_KEY = "test-openai-key";
    mockEmbeddingModelFactory.mockClear();
    mockEmbed.mockReset();
    mockEmbedMany.mockReset();

    mockEmbed.mockResolvedValue({ embedding: unitVector() });
    mockEmbedMany.mockImplementation(async ({ values }: { values: string[] }) => ({
      embeddings: values.map(() => unitVector()),
    }));

    t = convexTest(schema, modules);
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env.OPENAI_API_KEY;
  });

  async function seedLegacyWorkspace(legacyEmbeddingModel = LEGACY_CONTENT_EMBEDDING_MODEL) {
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Acme",
        createdAt: now,
      });
      const userId = await ctx.db.insert("users", {
        email: "admin@acme.test",
        name: "Admin",
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId,
        role: "owner",
        createdAt: now,
      });
      const authSessionId = await ctx.db.insert("authSessions", {
        userId,
        expirationTime: now + 3_600_000,
      });
      const settingsId = await ctx.db.insert("aiAgentSettings", {
        workspaceId,
        enabled: true,
        knowledgeSources: ["articles"],
        confidenceThreshold: 0.6,
        model: "anthropic/claude-haiku-5-5",
        suggestionsEnabled: true,
        embeddingModel: legacyEmbeddingModel,
        createdAt: now,
        updatedAt: now,
      });
      const visitorId = await ctx.db.insert("visitors", {
        workspaceId,
        sessionId: "visitor-session-1",
        createdAt: now,
      });
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("messages", {
        conversationId,
        workspaceId,
        senderId: visitorId,
        senderType: "visitor",
        content: "How do I reset my password?",
        createdAt: now,
      });
      const articleId = await ctx.db.insert("articles", {
        workspaceId,
        title: "Reset password",
        slug: "reset-password",
        content: "Go to Settings > Security to reset your password.",
        status: "published",
        visibility: "public",
        order: 0,
        authorId: userId,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("contentEmbeddings", {
        workspaceId,
        contentType: "article",
        contentId: articleId,
        embedding: unitVector(),
        textHash: "legacy-hash",
        title: "Reset password",
        snippet: "Go to Settings > Security to reset your password.",
        createdAt: now,
        updatedAt: now,
      });

      return { workspaceId, userId, authSessionId, settingsId, conversationId, articleId };
    });

    return {
      ...ids,
      admin: t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` }),
    };
  }

  it("ignores legacy text-embedding-ada-002 in settings queries and re-indexes before cleaning on save", async () => {
    const { workspaceId, settingsId, admin } = await seedLegacyWorkspace();

    const [settings, publicSettings, runtimeSettings] = await Promise.all([
      admin.query(api.aiAgent.getSettings, { workspaceId }),
      t.query(api.aiAgent.getPublicSettings, { workspaceId }),
      t.query(internal.aiAgent.getRuntimeSettingsForWorkspace, { workspaceId }),
    ]);

    expect(settings.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(publicSettings.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(runtimeSettings.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);

    const freshVector = unitVector(CONTENT_EMBEDDING_INDEX_DIMENSIONS, 1);
    mockEmbedMany.mockImplementation(async ({ values }: { values: string[] }) => ({
      embeddings: values.map(() => freshVector),
    }));

    await admin.mutation(api.aiAgent.updateSettings, {
      workspaceId,
      embeddingModel: LEGACY_CONTENT_EMBEDDING_MODEL,
    });

    // Legacy value stays until scheduled re-indexing finishes
    const storedBeforeScheduled = await t.run(async (ctx) => ctx.db.get(settingsId));
    expect(storedBeforeScheduled?.embeddingModel).toBe(LEGACY_CONTENT_EMBEDDING_MODEL);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const storedAfterScheduled = await t.run(async (ctx) => ctx.db.get(settingsId));
    expect(storedAfterScheduled?.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);

    // Subsequent save on an already-normalized workspace keeps text-embedding-3-small directly
    await admin.mutation(api.aiAgent.updateSettings, {
      workspaceId,
      embeddingModel: LEGACY_CONTENT_EMBEDDING_MODEL,
    });
    const storedAfterSecondUpdate = await t.run(async (ctx) => ctx.db.get(settingsId));
    expect(storedAfterSecondUpdate?.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
  });

  it("forces text-embedding-3-small when generating embeddings and preserves 1536-dim vectors", async () => {
    const { workspaceId } = await seedLegacyWorkspace();

    const result = await t.action(internal.embeddings.generateInternal, {
      workspaceId,
      contentType: "article",
      contentId: "article_new",
      title: "Billing",
      content: "Invoices are sent by email every month.",
      model: LEGACY_CONTENT_EMBEDDING_MODEL,
    });

    expect(result.skipped).toBe(false);
    expect(mockEmbeddingModelFactory).toHaveBeenCalledWith(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(mockEmbeddingModelFactory).not.toHaveBeenCalledWith(LEGACY_CONTENT_EMBEDDING_MODEL);

    const stored = await t.run(async (ctx) => ctx.db.get(result.id));
    expect(stored?.embedding).toHaveLength(CONTENT_EMBEDDING_INDEX_DIMENSIONS);
  });

  it("forces text-embedding-3-small in runtime knowledge retrieval without breaking the 1536-dim index", async () => {
    const { workspaceId, articleId } = await seedLegacyWorkspace();

    const results = await t.action(
      internal.aiAgentActionsKnowledge.getRelevantKnowledgeForRuntimeAction,
      {
        workspaceId,
        query: "How do I reset my password?",
        knowledgeSources: ["articles"],
        embeddingModel: LEGACY_CONTENT_EMBEDDING_MODEL,
      }
    );

    expect(mockEmbeddingModelFactory).toHaveBeenCalledWith(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(mockEmbeddingModelFactory).not.toHaveBeenCalledWith(LEGACY_CONTENT_EMBEDDING_MODEL);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: articleId,
      type: "article",
      title: "Reset password",
    });
  });

  it("forces text-embedding-3-small in conversation suggestions even with legacy workspace settings", async () => {
    const { conversationId, articleId, admin } = await seedLegacyWorkspace();

    const suggestions = await admin.action(api.suggestions.getForConversation, {
      conversationId,
      limit: 5,
    });

    expect(mockEmbeddingModelFactory).toHaveBeenCalledWith(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(mockEmbeddingModelFactory).not.toHaveBeenCalledWith(LEGACY_CONTENT_EMBEDDING_MODEL);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      id: articleId,
      embeddingModel: DEFAULT_CONTENT_EMBEDDING_MODEL,
    });
  });

  it("re-indexes all contents of ada-002 workspaces in bounded scheduled batches before cleaning the setting", async () => {
    const legacy = await seedLegacyWorkspace(LEGACY_CONTENT_EMBEDDING_MODEL);
    const alreadyFixed = await seedLegacyWorkspace(DEFAULT_CONTENT_EMBEDDING_MODEL);
    const oldVector = unitVector(CONTENT_EMBEDDING_INDEX_DIMENSIONS, 0);
    const freshVector = unitVector(CONTENT_EMBEDDING_INDEX_DIMENSIONS, 1);

    const seededIds = await t.run(async (ctx) => {
      const now = Date.now();
      const articleHash = await sha256(
        "Reset password\n\nGo to Settings > Security to reset your password."
      );
      // Match textHash so we prove migration forces re-indexing even when textHash is unchanged.
      const existingArticleEmbeddings = await ctx.db
        .query("contentEmbeddings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", legacy.workspaceId))
        .collect();
      await ctx.db.patch(existingArticleEmbeddings[0]._id, { textHash: articleHash });

      const internalArticleId = await ctx.db.insert("articles", {
        workspaceId: legacy.workspaceId,
        title: "Internal playbook",
        slug: "internal-playbook",
        content: "Escalation steps for support.",
        status: "published",
        visibility: "internal",
        order: 1,
        authorId: legacy.userId,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("contentEmbeddings", {
        workspaceId: legacy.workspaceId,
        contentType: "internalArticle",
        contentId: internalArticleId,
        embedding: oldVector,
        textHash: await sha256("Internal playbook\n\nEscalation steps for support."),
        title: "Internal playbook",
        snippet: "Escalation steps for support.",
        createdAt: now,
        updatedAt: now,
      });

      const legacyInternalId = await ctx.db.insert("internalArticles", {
        workspaceId: legacy.workspaceId,
        title: "Legacy internal note",
        content: "Legacy billing checklist.",
        status: "published",
        authorId: legacy.userId,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("contentEmbeddings", {
        workspaceId: legacy.workspaceId,
        contentType: "internalArticle",
        contentId: legacyInternalId,
        embedding: oldVector,
        textHash: await sha256("Legacy internal note\n\nLegacy billing checklist."),
        title: "Legacy internal note",
        snippet: "Legacy billing checklist.",
        createdAt: now,
        updatedAt: now,
      });

      await ctx.db.insert("articleTranslations", {
        workspaceId: legacy.workspaceId,
        articleId: legacy.articleId,
        language: "fr",
        title: "Reinitialiser le mot de passe",
        slug: "reinitialiser-mot-de-passe",
        content: "Ouvrez Parametres > Securite.",
        status: "published",
        createdAt: now,
        updatedAt: now,
        contentUpdatedAt: now,
        publishedAt: now,
      });
      await ctx.db.insert("contentEmbeddings", {
        workspaceId: legacy.workspaceId,
        contentType: "article",
        contentId: legacy.articleId,
        language: "fr",
        embedding: oldVector,
        textHash: await sha256("Reinitialiser le mot de passe\n\nOuvrez Parametres > Securite."),
        title: "Reinitialiser le mot de passe",
        snippet: "Ouvrez Parametres > Securite.",
        createdAt: now,
        updatedAt: now,
      });

      const snippetId = await ctx.db.insert("snippets", {
        workspaceId: legacy.workspaceId,
        name: "Greeting",
        content: "Hello! How can we help?",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("contentEmbeddings", {
        workspaceId: legacy.workspaceId,
        contentType: "snippet",
        contentId: snippetId,
        embedding: oldVector,
        textHash: await sha256("Greeting\n\nHello! How can we help?"),
        title: "Greeting",
        snippet: "Hello! How can we help?",
        createdAt: now,
        updatedAt: now,
      });

      const sourceId = await ctx.db.insert("websiteSources", {
        workspaceId: legacy.workspaceId,
        url: "https://docs.acme.test/",
        status: "ready",
        pageCount: 1,
        lastCrawledAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const pageId = await ctx.db.insert("websitePages", {
        workspaceId: legacy.workspaceId,
        sourceId,
        url: "https://docs.acme.test/pricing",
        title: "Pricing",
        contentHash: "page-hash-1",
        chunkCount: 2,
        crawlId: now,
        updatedAt: now,
      });
      const chunk1Id = await ctx.db.insert("websitePageChunks", {
        workspaceId: legacy.workspaceId,
        sourceId,
        pageId,
        url: "https://docs.acme.test/pricing",
        title: "Pricing",
        chunkIndex: 0,
        content: "Starter plan costs 29 per month.",
        embedding: oldVector,
      });
      const chunk2Id = await ctx.db.insert("websitePageChunks", {
        workspaceId: legacy.workspaceId,
        sourceId,
        pageId,
        url: "https://docs.acme.test/pricing",
        title: "Pricing",
        chunkIndex: 1,
        content: "Yearly plan includes two months free.",
        embedding: oldVector,
      });

      return { internalArticleId, legacyInternalId, snippetId, chunk1Id, chunk2Id };
    });

    mockEmbedMany.mockImplementation(async ({ values }: { values: string[] }) => ({
      embeddings: values.map(() => freshVector),
    }));

    const before = await t.mutation(
      internal.migrations.normalizeEmbeddingModel.verifyMigration,
      {}
    );
    expect(before.migrationComplete).toBe(false);
    expect(before.legacyEmbeddingModelCount).toBe(1);

    const migrationResult = await t.mutation(
      internal.migrations.normalizeEmbeddingModel.migrate,
      { itemBatchSize: 1 }
    );
    expect(migrationResult).toMatchObject({
      status: "in_progress",
      scheduled: 1,
      normalized: 0,
    });

    // The legacy setting must NOT be cleared before scheduled re-indexing completes.
    const during = await t.run(async (ctx) => ctx.db.get(legacy.settingsId));
    expect(during?.embeddingModel).toBe(LEGACY_CONTENT_EMBEDDING_MODEL);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Every contentEmbeddings doc for the ada-002 workspace now holds a fresh 3-small vector.
    const legacyContentEmbeddings = await t.run(async (ctx) =>
      ctx.db
        .query("contentEmbeddings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", legacy.workspaceId))
        .collect()
    );
    expect(legacyContentEmbeddings).toHaveLength(5);
    expect(
      legacyContentEmbeddings.map((doc) => ({
        contentType: doc.contentType,
        contentId: doc.contentId,
        language: doc.language ?? null,
      }))
    ).toEqual(
      expect.arrayContaining([
        { contentType: "article", contentId: legacy.articleId, language: null },
        { contentType: "internalArticle", contentId: seededIds.internalArticleId, language: null },
        { contentType: "internalArticle", contentId: seededIds.legacyInternalId, language: null },
        { contentType: "article", contentId: legacy.articleId, language: "fr" },
        { contentType: "snippet", contentId: seededIds.snippetId, language: null },
      ])
    );
    for (const doc of legacyContentEmbeddings) {
      expect(doc.embedding).toEqual(freshVector);
    }

    // Website page chunks for the visitor agent were also re-embedded with text-embedding-3-small.
    const [chunk1, chunk2] = await t.run(async (ctx) => [
      await ctx.db.get(seededIds.chunk1Id),
      await ctx.db.get(seededIds.chunk2Id),
    ]);
    expect(chunk1?.embedding).toEqual(freshVector);
    expect(chunk2?.embedding).toEqual(freshVector);

    // The workspace that already used text-embedding-3-small was left untouched.
    const nonLegacyEmbeddings = await t.run(async (ctx) =>
      ctx.db
        .query("contentEmbeddings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", alreadyFixed.workspaceId))
        .collect()
    );
    expect(nonLegacyEmbeddings).toHaveLength(1);
    expect(nonLegacyEmbeddings[0].embedding).toEqual(oldVector);

    expect(mockEmbeddingModelFactory).toHaveBeenCalledWith(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(mockEmbeddingModelFactory).not.toHaveBeenCalledWith(LEGACY_CONTENT_EMBEDDING_MODEL);

    const after = await t.mutation(
      internal.migrations.normalizeEmbeddingModel.verifyMigration,
      {}
    );
    expect(after.migrationComplete).toBe(true);
    expect(after.legacyEmbeddingModelCount).toBe(0);

    const cleaned = await t.run(async (ctx) => ctx.db.get(legacy.settingsId));
    expect(cleaned?.embeddingModel).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
  });
});
