import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { slugifyTranslationTitle } from "../convex/lib/helpCenterLanguages";

/** Help center articles in several languages (#189). */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  // Keeps the embedding jobs scheduled by the mutations from running (no AI provider here).
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addMember(
  workspaceId: Id<"workspaces">,
  email: string,
  role: "admin" | "agent" | "viewer"
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      workspaceId,
      role: role === "admin" ? "admin" : "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

const SESSION_TOKEN = "wst_translations";

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now() - 60_000;
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: now,
      helpCenterSlug: "acme",
    });
    const collectionId = await ctx.db.insert("collections", {
      workspaceId,
      name: "Billing",
      slug: "billing",
      description: "Invoices and payments",
      order: 1,
      translations: [{ language: "fr", name: "Facturation", description: "Factures et paiements" }],
      createdAt: now,
      updatedAt: now,
    });
    const insertArticle = (slug: string, title: string, content: string) =>
      ctx.db.insert("articles", {
        workspaceId,
        collectionId,
        title,
        slug,
        content,
        visibility: "public",
        status: "published",
        order: 1,
        createdAt: now,
        updatedAt: now,
      });
    const refundId = await insertArticle(
      "refund-policy",
      "Refund policy",
      "How refunds work for annual plans."
    );
    const invoiceId = await insertArticle(
      "download-invoices",
      "Download invoices",
      "Find your invoices in the billing page."
    );
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "visitor-session",
      workspaceId,
      createdAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token: SESSION_TOKEN,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: Date.now() + 3_600_000,
      createdAt: now,
    });
    return { workspaceId, collectionId, refundId, invoiceId, visitorId };
  });
  const admin = await addMember(ids.workspaceId, "admin@example.com", "admin");
  return { ...ids, admin };
}

async function translateRefundToFrench(
  admin: Member,
  refundId: Id<"articles">,
  options: { publish?: boolean } = {}
) {
  await as(admin).mutation(api.articleTranslations.save, {
    articleId: refundId,
    language: "fr",
    title: "Politique de remboursement",
    content: "Comment fonctionnent les remboursements des plans annuels.",
  });
  if (options.publish ?? true) {
    await as(admin).mutation(api.articleTranslations.publish, {
      articleId: refundId,
      language: "fr",
    });
  }
}

describe("translation slugs", () => {
  it("drops accents and punctuation", () => {
    expect(slugifyTranslationTitle("Créer un compte !")).toBe("creer-un-compte");
    expect(slugifyTranslationTitle("Über die Rückerstattung")).toBe("uber-die-ruckerstattung");
    expect(slugifyTranslationTitle("¿")).toBe("");
  });
});

describe("translation CRUD", () => {
  it("creates a draft, publishes, unpublishes and deletes a translation", async () => {
    const { admin, refundId } = await seed();

    await translateRefundToFrench(admin, refundId, { publish: false });
    let languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.defaultLanguage).toBe("en");
    expect(languages?.languages).toEqual(["en", "fr", "es", "de"]);
    expect(languages?.translations).toHaveLength(1);
    expect(languages?.translations[0]).toMatchObject({
      language: "fr",
      title: "Politique de remboursement",
      slug: "politique-de-remboursement",
      status: "draft",
      outdated: false,
    });

    await as(admin).mutation(api.articleTranslations.publish, {
      articleId: refundId,
      language: "fr",
    });
    languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations[0].status).toBe("published");

    await as(admin).mutation(api.articleTranslations.unpublish, {
      articleId: refundId,
      language: "fr",
    });
    languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations[0].status).toBe("draft");

    await as(admin).mutation(api.articleTranslations.remove, {
      articleId: refundId,
      language: "fr",
    });
    languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations).toEqual([]);
  });

  it("keeps slugs unique per language and refuses the default language", async () => {
    const { admin, refundId, invoiceId } = await seed();
    await translateRefundToFrench(admin, refundId);
    await as(admin).mutation(api.articleTranslations.save, {
      articleId: invoiceId,
      language: "fr",
      title: "Politique de remboursement",
      content: "Autre article",
    });
    await as(admin).mutation(api.articleTranslations.save, {
      articleId: invoiceId,
      language: "es",
      title: "Politique de remboursement",
      content: "Otro artículo",
    });
    const invoiceLanguages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: invoiceId,
    });
    expect(invoiceLanguages?.translations.map((entry) => [entry.language, entry.slug])).toEqual([
      ["fr", "politique-de-remboursement-1"],
      ["es", "politique-de-remboursement"],
    ]);

    await expect(
      as(admin).mutation(api.articleTranslations.save, {
        articleId: refundId,
        language: "en",
        title: "Refund",
        content: "x",
      })
    ).rejects.toThrow(/default language/);
    await expect(
      as(admin).mutation(api.articleTranslations.save, {
        articleId: refundId,
        language: "de",
        title: "   ",
        content: "x",
      })
    ).rejects.toThrow(/title is required/);
  });

  it("flags a translation as outdated when the article as written changes after it", async () => {
    const { admin, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);

    // Publishing again only changes the status: the translation stays up to date
    await as(admin).mutation(api.articles.unpublish, { id: refundId });
    await as(admin).mutation(api.articles.publish, { id: refundId });
    let languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations[0].outdated).toBe(false);

    vi.setSystemTime(Date.now() + 10_000);
    await as(admin).mutation(api.articles.update, {
      id: refundId,
      content: "How refunds work for annual and monthly plans.",
    });
    languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations[0].outdated).toBe(true);

    vi.setSystemTime(Date.now() + 10_000);
    await as(admin).mutation(api.articleTranslations.save, {
      articleId: refundId,
      language: "fr",
      title: "Politique de remboursement",
      content: "Comment fonctionnent les remboursements des plans annuels et mensuels.",
    });
    languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations[0].outdated).toBe(false);
    vi.useRealTimers();
  });

  it("deletes the translations with their article", async () => {
    const { admin, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);
    await as(admin).mutation(api.articles.remove, { id: refundId });
    const remaining = await t.run(async (ctx) => ctx.db.query("articleTranslations").collect());
    expect(remaining).toEqual([]);
  });

  it("schedules one embedding per published translation", async () => {
    const { admin, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);
    const scheduled = await t.run(async (ctx) =>
      ctx.db.system.query("_scheduled_functions").collect()
    );
    const embeddingJobs = scheduled.filter((job) => job.name.includes("generateInternal"));
    expect(embeddingJobs.map((job) => (job.args[0] as { language?: string }).language)).toContain(
      "fr"
    );
  });
});

describe("permissions", () => {
  it("lets viewers read but not write translations, and refuses other workspaces", async () => {
    const { workspaceId, refundId, admin } = await seed();
    await translateRefundToFrench(admin, refundId);
    const viewer = await addMember(workspaceId, "viewer@example.com", "viewer");

    const languages = await as(viewer).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.translations).toHaveLength(1);
    await expect(
      as(viewer).mutation(api.articleTranslations.save, {
        articleId: refundId,
        language: "de",
        title: "Rückerstattung",
        content: "x",
      })
    ).rejects.toThrow();
    await expect(
      as(viewer).mutation(api.articleTranslations.publish, { articleId: refundId, language: "fr" })
    ).rejects.toThrow();

    const otherWorkspaceId = await t.run(async (ctx) =>
      ctx.db.insert("workspaces", { name: "Other", createdAt: Date.now() })
    );
    const outsider = await addMember(otherWorkspaceId, "outsider@example.com", "admin");
    await expect(
      as(outsider).query(api.articleTranslations.listForArticle, { articleId: refundId })
    ).rejects.toThrow();
    await expect(
      as(outsider).mutation(api.articleTranslations.remove, { articleId: refundId, language: "fr" })
    ).rejects.toThrow();
    await expect(
      t.mutation(api.articleTranslations.save, {
        articleId: refundId,
        language: "de",
        title: "Rückerstattung",
        content: "x",
      })
    ).rejects.toThrow();
  });
});

describe("widget articles in the visitor's language", () => {
  it("shows published translations and falls back to the default language", async () => {
    const { admin, workspaceId, refundId, invoiceId, visitorId } = await seed();
    await translateRefundToFrench(admin, refundId);
    // A draft translation is never shown
    await as(admin).mutation(api.articleTranslations.save, {
      articleId: invoiceId,
      language: "fr",
      title: "Télécharger les factures",
      content: "Brouillon",
    });

    const visitorArgs = { workspaceId, visitorId, sessionToken: SESSION_TOKEN };
    const french = await t.query(api.articles.listForVisitor, { ...visitorArgs, language: "fr" });
    expect(french.map((article) => [article.title, article.language])).toEqual([
      ["Politique de remboursement", "fr"],
      ["Download invoices", "en"],
    ]);
    expect(french[0].renderedContent).toContain("remboursements");

    const english = await t.query(api.articles.listForVisitor, { ...visitorArgs, language: "en" });
    expect(english.map((article) => article.title)).toEqual(["Refund policy", "Download invoices"]);

    const german = await t.query(api.articles.getForVisitor, {
      ...visitorArgs,
      id: refundId,
      language: "de",
    });
    expect(german?.title).toBe("Refund policy");

    const detail = await t.query(api.articles.getForVisitor, {
      ...visitorArgs,
      id: refundId,
      language: "fr-CA",
    });
    expect(detail?.title).toBe("Politique de remboursement");
  });

  it("uses the language recorded on the visitor when the widget sends none", async () => {
    const { admin, workspaceId, refundId, visitorId } = await seed();
    await translateRefundToFrench(admin, refundId);
    await t.run(async (ctx) => ctx.db.patch(visitorId, { language: "fr" }));

    const articles = await t.query(api.articles.listForVisitor, {
      workspaceId,
      visitorId,
      sessionToken: SESSION_TOKEN,
    });
    expect(articles[0].title).toBe("Politique de remboursement");
  });

  it("searches the articles in the visitor's language", async () => {
    const { admin, workspaceId, refundId, visitorId } = await seed();
    await translateRefundToFrench(admin, refundId);
    const visitorArgs = { workspaceId, visitorId, sessionToken: SESSION_TOKEN };

    const frenchHits = await t.query(api.articles.searchForVisitor, {
      ...visitorArgs,
      query: "remboursement",
      language: "fr",
    });
    expect(frenchHits.map((article) => article.title)).toEqual(["Politique de remboursement"]);

    const englishHits = await t.query(api.articles.searchForVisitor, {
      ...visitorArgs,
      query: "remboursement",
      language: "en",
    });
    expect(englishHits).toEqual([]);

    // Untranslated articles are searched as written
    const fallbackHits = await t.query(api.articles.searchForVisitor, {
      ...visitorArgs,
      query: "invoices",
      language: "fr",
    });
    expect(fallbackHits.map((article) => article.title)).toEqual(["Download invoices"]);
  });

  it("translates collection names", async () => {
    const { workspaceId, visitorId } = await seed();
    const collections = await t.query(api.collections.listHierarchyForVisitor, {
      workspaceId,
      visitorId,
      sessionToken: SESSION_TOKEN,
      language: "fr",
    });
    expect(collections.map((collection) => [collection.name, collection.description])).toEqual([
      ["Facturation", "Factures et paiements"],
    ]);
    const spanish = await t.query(api.collections.listHierarchyForVisitor, {
      workspaceId,
      visitorId,
      sessionToken: SESSION_TOKEN,
      language: "es",
    });
    expect(spanish[0].name).toBe("Billing");
  });
});

describe("AI agent knowledge in the visitor's language", () => {
  it("reads the published translation, else the article as written", async () => {
    const { admin, refundId, invoiceId } = await seed();
    await translateRefundToFrench(admin, refundId);

    const translated = await t.query(internal.suggestions.getContentById, {
      contentType: "article",
      contentId: refundId,
      language: "fr",
    });
    expect(translated).toMatchObject({
      title: "Politique de remboursement",
      translationLanguage: "fr",
    });
    const fallback = await t.query(internal.suggestions.getContentById, {
      contentType: "article",
      contentId: invoiceId,
      language: "fr",
    });
    expect(fallback).toEqual({
      title: "Download invoices",
      content: "Find your invoices in the billing page.",
      slug: "download-invoices",
    });
  });

  it("takes the conversation's language", async () => {
    const { workspaceId, visitorId } = await seed();
    const conversationId = await t.run(async (ctx) => {
      await ctx.db.patch(visitorId, { language: "de" });
      return await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        status: "open",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    expect(
      await t.query(internal.articleTranslations.getConversationArticleLanguage, { conversationId })
    ).toBe("de");
    await t.run(async (ctx) => ctx.db.patch(conversationId, { visitorLanguage: "es" }));
    expect(
      await t.query(internal.articleTranslations.getConversationArticleLanguage, { conversationId })
    ).toBe("es");
  });

  it("removes only the embeddings of one language", async () => {
    const { workspaceId, refundId } = await seed();
    await t.run(async (ctx) => {
      for (const language of [undefined, "fr"]) {
        await ctx.db.insert("contentEmbeddings", {
          workspaceId,
          contentType: "article",
          contentId: refundId,
          embedding: [0.1],
          textHash: "hash",
          title: "Refund",
          snippet: "Refund",
          ...(language ? { language } : {}),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    });
    const french = await t.query(internal.embeddings.listByContent, {
      contentType: "article",
      contentId: refundId,
      language: "fr",
    });
    expect(french).toHaveLength(1);
    await t.mutation(internal.embeddings.remove, {
      contentType: "article",
      contentId: refundId,
      language: "fr",
    });
    const remaining = await t.run(async (ctx) => ctx.db.query("contentEmbeddings").collect());
    expect(remaining.map((row) => row.language)).toEqual([undefined]);
  });
});

describe("public help center languages", () => {
  it("serves each language at its own address with alternates", async () => {
    const { admin, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);

    const helpCenter = await t.query(api.helpCenterPublic.getHelpCenter, {
      helpCenterSlug: "acme",
    });
    expect(helpCenter?.languages).toEqual(["en", "fr"]);

    const french = await t.query(api.helpCenterPublic.getArticle, {
      helpCenterSlug: "acme",
      articleSlug: "politique-de-remboursement",
      language: "fr",
    });
    expect(french?.article?.title).toBe("Politique de remboursement");
    expect(french?.article?.collection?.name).toBe("Facturation");
    expect(french?.article?.alternates).toEqual([
      { language: "en", slug: "refund-policy" },
      { language: "fr", slug: "politique-de-remboursement" },
    ]);

    // The default slug is not an address in French, and languages without content do not exist
    const wrongSlug = await t.query(api.helpCenterPublic.getArticle, {
      helpCenterSlug: "acme",
      articleSlug: "refund-policy",
      language: "fr",
    });
    expect(wrongSlug?.article).toBeNull();
    const spanishHome = await t.query(api.helpCenterPublic.getHome, {
      helpCenterSlug: "acme",
      language: "es",
    });
    expect(spanishHome?.language).toBeNull();
    const unknown = await t.query(api.helpCenterPublic.getHome, {
      helpCenterSlug: "acme",
      language: "xx",
    });
    expect(unknown?.language).toBeNull();

    const frenchHome = await t.query(api.helpCenterPublic.getHome, {
      helpCenterSlug: "acme",
      language: "fr",
    });
    expect(frenchHome?.articles.map((article) => [article.slug, article.language])).toEqual([
      ["download-invoices", "en"],
      ["politique-de-remboursement", "fr"],
    ]);
    expect(frenchHome?.collections[0].name).toBe("Facturation");

    const frenchSearch = await t.query(api.helpCenterPublic.search, {
      helpCenterSlug: "acme",
      query: "remboursements",
      language: "fr",
    });
    expect(frenchSearch?.results.map((article) => article.slug)).toEqual([
      "politique-de-remboursement",
    ]);

    const sitemap = await t.query(api.helpCenterPublic.getSitemap, { helpCenterSlug: "acme" });
    const refundEntry = sitemap?.articles.find((article) => article.slug === "refund-policy");
    expect(refundEntry?.translations.map((entry) => [entry.language, entry.slug])).toEqual([
      ["fr", "politique-de-remboursement"],
    ]);
  });

  it("hides translations of unpublished articles", async () => {
    const { admin, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);
    await as(admin).mutation(api.articles.unpublish, { id: refundId });

    const helpCenter = await t.query(api.helpCenterPublic.getHelpCenter, {
      helpCenterSlug: "acme",
    });
    expect(helpCenter?.languages).toEqual(["en"]);
    const french = await t.query(api.helpCenterPublic.getArticle, {
      helpCenterSlug: "acme",
      articleSlug: "politique-de-remboursement",
      language: "fr",
    });
    expect(french?.language).toBeNull();
    expect(french?.article).toBeNull();
  });
});

describe("default help center language", () => {
  it("changes the default language unless translations exist in it", async () => {
    const { admin, workspaceId, refundId } = await seed();
    await translateRefundToFrench(admin, refundId);

    await expect(
      as(admin).mutation(api.workspaces.updateHelpCenterDefaultLanguage, {
        workspaceId,
        language: "fr",
      })
    ).rejects.toThrow(/translation in this language/);

    await as(admin).mutation(api.workspaces.updateHelpCenterDefaultLanguage, {
      workspaceId,
      language: "de",
    });
    const languages = await as(admin).query(api.articleTranslations.listForArticle, {
      articleId: refundId,
    });
    expect(languages?.defaultLanguage).toBe("de");

    const agent = await addMember(workspaceId, "agent@example.com", "agent");
    await expect(
      as(agent).mutation(api.workspaces.updateHelpCenterDefaultLanguage, {
        workspaceId,
        language: "es",
      })
    ).rejects.toThrow();
  });
});
