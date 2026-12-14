import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import {
  generateUniqueHelpCenterSlug,
  slugifyHelpCenterName,
  validateHelpCenterSlug,
} from "../convex/lib/helpCenterSlug";

/** Public help center address per workspace and its public queries (#188, #191). */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addMember(
  workspaceId: Id<"workspaces">,
  email: string,
  role: "admin" | "agent"
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { email, workspaceId, role, createdAt: now });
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

describe("help center identifier format", () => {
  it("generates identifiers from workspace names", () => {
    expect(slugifyHelpCenterName("Acme Inc.")).toBe("acme-inc");
    expect(slugifyHelpCenterName("Société Générale")).toBe("societe-generale");
    expect(slugifyHelpCenterName("gauthier's Workspace")).toBe("gauthier-s-workspace");
    expect(slugifyHelpCenterName("AB")).toBe("ab-help");
    expect(slugifyHelpCenterName("API")).toBe("api-help");
    expect(slugifyHelpCenterName("!!!")).toBe("help-center");
    const long = slugifyHelpCenterName("a".repeat(30) + " " + "b".repeat(30));
    expect(long.length).toBeLessThanOrEqual(48);
    expect(validateHelpCenterSlug(long).valid).toBe(true);
  });

  it("accepts lowercase letters, digits and single hyphens", () => {
    expect(validateHelpCenterSlug("acme-2")).toEqual({ valid: true, slug: "acme-2" });
    expect(validateHelpCenterSlug("  ACME ")).toEqual({ valid: true, slug: "acme" });
  });

  it("refuses malformed and reserved identifiers", () => {
    for (const value of ["ac", "acme--x", "-acme", "acme-", "acme_x", "acmé", "a".repeat(49)]) {
      expect(validateHelpCenterSlug(value).valid).toBe(false);
    }
    for (const value of ["help", "api", "admin", "sitemap", "www", "answel"]) {
      const result = validateHelpCenterSlug(value);
      expect(result.valid).toBe(false);
      expect(result.valid ? "" : result.reason).toMatch(/reserved/);
    }
  });
});

describe("help center identifier uniqueness", () => {
  it("numbers identifiers already taken", async () => {
    const slugs = await t.run(async (ctx) => {
      const generated: string[] = [];
      for (let i = 0; i < 3; i++) {
        const helpCenterSlug = await generateUniqueHelpCenterSlug(ctx.db, "Acme");
        await ctx.db.insert("workspaces", { name: "Acme", createdAt: Date.now(), helpCenterSlug });
        generated.push(helpCenterSlug);
      }
      return generated;
    });
    expect(slugs).toEqual(["acme", "acme-2", "acme-3"]);
  });

  it("gives an identifier to workspaces created by a signed-in user", async () => {
    const workspaceId = await t.run(async (ctx) =>
      ctx.db.insert("workspaces", { name: "Seed", createdAt: Date.now(), helpCenterSlug: "seed" })
    );
    const admin = await addMember(workspaceId, "admin@example.com", "admin");
    const createdId = await as(admin).mutation(api.workspaces.create, { name: "Seed" + " Two" });
    const created = await t.run(async (ctx) => ctx.db.get(createdId));
    expect(created?.helpCenterSlug).toBe("seed-two");
  });

  it("backfills workspaces created before identifiers existed", async () => {
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaces", { name: "Acme", createdAt: 1, helpCenterSlug: "acme" });
      await ctx.db.insert("workspaces", { name: "Acme", createdAt: 2 });
      await ctx.db.insert("workspaces", { name: "Beta", createdAt: 3 });
    });

    const result = await t.mutation(internal.migrations.backfillHelpCenterSlugs.migrate, {});
    expect(result).toMatchObject({ status: "complete", processed: 2, remaining: 0 });

    const slugs = await t.run(async (ctx) =>
      (await ctx.db.query("workspaces").collect()).map((workspace) => workspace.helpCenterSlug)
    );
    expect(slugs).toEqual(["acme", "acme-2", "beta"]);
  });
});

describe("workspaces.updateHelpCenterSlug", () => {
  async function seedTwoWorkspaces() {
    return await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Acme",
        createdAt: now,
        helpCenterSlug: "acme",
      });
      await startWorkspaceTrial(ctx, workspaceId, now);
      await ctx.db.insert("workspaces", { name: "Other", createdAt: now, helpCenterSlug: "other" });
      return workspaceId;
    });
  }

  it("lets an admin change the identifier", async () => {
    const workspaceId = await seedTwoWorkspaces();
    const admin = await addMember(workspaceId, "admin@example.com", "admin");

    const slug = await as(admin).mutation(api.workspaces.updateHelpCenterSlug, {
      workspaceId,
      slug: " Acme-Docs ",
    });

    expect(slug).toBe("acme-docs");
    const workspace = await t.run(async (ctx) => ctx.db.get(workspaceId));
    expect(workspace?.helpCenterSlug).toBe("acme-docs");
  });

  it("refuses invalid, reserved and taken identifiers", async () => {
    const workspaceId = await seedTwoWorkspaces();
    const admin = await addMember(workspaceId, "admin@example.com", "admin");
    const update = (slug: string) =>
      as(admin).mutation(api.workspaces.updateHelpCenterSlug, { workspaceId, slug });

    await expect(update("a")).rejects.toThrow(/3 to 48 characters/);
    await expect(update("acme_docs")).rejects.toThrow(/lowercase letters/);
    await expect(update("help")).rejects.toThrow(/reserved/);
    await expect(update("other")).rejects.toThrow(/already taken/);
    // Keeping its own identifier is not a conflict.
    await expect(update("acme")).resolves.toBe("acme");
  });

  it("refuses members without the workspace settings permission", async () => {
    const workspaceId = await seedTwoWorkspaces();
    const agent = await addMember(workspaceId, "agent@example.com", "agent");

    await expect(
      as(agent).mutation(api.workspaces.updateHelpCenterSlug, { workspaceId, slug: "acme-docs" })
    ).rejects.toThrow();
  });
});

describe("public help center queries", () => {
  async function seedHelpCenters() {
    return await t.run(async (ctx) => {
      const now = Date.now();
      const acmeId = await ctx.db.insert("workspaces", {
        name: "Acme",
        createdAt: now,
        helpCenterSlug: "acme",
        helpCenterAccessPolicy: "public",
      });
      const privateId = await ctx.db.insert("workspaces", {
        name: "Private Co",
        createdAt: now,
        helpCenterSlug: "private-co",
        helpCenterAccessPolicy: "restricted",
      });
      const otherId = await ctx.db.insert("workspaces", {
        name: "Other",
        createdAt: now,
        helpCenterSlug: "other",
      });

      const gettingStarted = await ctx.db.insert("collections", {
        workspaceId: acmeId,
        name: "Getting started",
        slug: "getting-started",
        order: 1,
        createdAt: now,
        updatedAt: now - 10_000,
      });
      const advanced = await ctx.db.insert("collections", {
        workspaceId: acmeId,
        name: "Advanced",
        slug: "advanced",
        parentId: gettingStarted,
        order: 2,
        createdAt: now,
        updatedAt: now,
      });
      const emptyCollection = await ctx.db.insert("collections", {
        workspaceId: acmeId,
        name: "Drafts only",
        slug: "drafts-only",
        order: 3,
        createdAt: now,
        updatedAt: now,
      });

      const article = (
        workspaceId: Id<"workspaces">,
        slug: string,
        fields: {
          status?: "draft" | "published" | "archived";
          visibility?: "public" | "internal";
          collectionId?: Id<"collections">;
          updatedAt?: number;
          content?: string;
        } = {}
      ) =>
        ctx.db.insert("articles", {
          workspaceId,
          collectionId: fields.collectionId,
          title: slug.replace(/-/g, " "),
          slug,
          content: fields.content ?? `Guide content for ${slug}`,
          visibility: fields.visibility,
          status: fields.status ?? "published",
          order: 0,
          createdAt: now,
          updatedAt: fields.updatedAt ?? now,
        });

      await article(acmeId, "install-guide", { collectionId: gettingStarted, updatedAt: now - 5_000 });
      await article(acmeId, "advanced-guide", { collectionId: advanced, updatedAt: now - 1_000 });
      await article(acmeId, "loose-guide");
      await article(acmeId, "draft-guide", { status: "draft", collectionId: emptyCollection });
      await article(acmeId, "archived-guide", { status: "archived" });
      await article(acmeId, "internal-guide", { visibility: "internal" });
      await article(privateId, "private-guide");
      await article(otherId, "other-guide");

      return { acmeId, privateId, otherId, gettingStarted, advanced };
    });
  }

  it("returns only published public content of the requested help center", async () => {
    const { acmeId } = await seedHelpCenters();

    const home = await t.query(api.helpCenterPublic.getHome, { helpCenterSlug: "acme" });

    expect(home?.helpCenter).toEqual({
      workspaceId: acmeId,
      name: "Acme",
      slug: "acme",
      accessPolicy: "public",
      defaultLanguage: "en",
      languages: ["en"],
    });
    expect(home?.articles.map((article) => article.slug).sort()).toEqual([
      "advanced-guide",
      "install-guide",
      "loose-guide",
    ]);
    expect(home?.collections.map((collection) => [collection.slug, collection.articleCount])).toEqual(
      [
        ["getting-started", 1],
        ["advanced", 1],
      ]
    );
  });

  it("resolves identifiers case-insensitively and ignores unknown or reserved ones", async () => {
    await seedHelpCenters();

    expect(
      (await t.query(api.helpCenterPublic.getHome, { helpCenterSlug: "ACME" }))?.helpCenter.slug
    ).toBe("acme");
    expect(await t.query(api.helpCenterPublic.getHome, { helpCenterSlug: "nobody" })).toBeNull();
    expect(await t.query(api.helpCenterPublic.getHome, { helpCenterSlug: "help" })).toBeNull();
    expect(await t.query(api.helpCenterPublic.getHome, { helpCenterSlug: "" })).toBeNull();
  });

  it("never reads another workspace's articles", async () => {
    await seedHelpCenters();
    const getArticle = (helpCenterSlug: string, articleSlug: string) =>
      t.query(api.helpCenterPublic.getArticle, { helpCenterSlug, articleSlug });

    expect((await getArticle("acme", "install-guide"))?.article?.title).toBe("install guide");
    expect((await getArticle("acme", "other-guide"))?.article).toBeNull();
    expect((await getArticle("acme", "private-guide"))?.article).toBeNull();
    expect((await getArticle("other", "install-guide"))?.article).toBeNull();

    const search = await t.query(api.helpCenterPublic.search, {
      helpCenterSlug: "acme",
      query: "guide",
    });
    expect(search?.results.map((result) => result.slug)).toEqual([
      "loose-guide",
      "advanced-guide",
      "install-guide",
    ]);
  });

  it("hides drafts, archived and internal articles", async () => {
    await seedHelpCenters();
    for (const articleSlug of ["draft-guide", "archived-guide", "internal-guide"]) {
      const result = await t.query(api.helpCenterPublic.getArticle, {
        helpCenterSlug: "acme",
        articleSlug,
      });
      expect(result?.article).toBeNull();
    }
    const collection = await t.query(api.helpCenterPublic.getCollection, {
      helpCenterSlug: "acme",
      collectionSlug: "drafts-only",
    });
    expect(collection?.collection).toBeNull();
  });

  it("returns the article with its collection", async () => {
    await seedHelpCenters();
    const result = await t.query(api.helpCenterPublic.getArticle, {
      helpCenterSlug: "acme",
      articleSlug: "advanced-guide",
    });
    expect(result?.article).toMatchObject({
      slug: "advanced-guide",
      content: "Guide content for advanced-guide",
      collection: { slug: "advanced", name: "Advanced" },
    });
  });

  it("lists a collection with its sub-collections and articles", async () => {
    await seedHelpCenters();
    const result = await t.query(api.helpCenterPublic.getCollection, {
      helpCenterSlug: "acme",
      collectionSlug: "getting-started",
    });
    expect(result?.collection?.name).toBe("Getting started");
    expect(result?.childCollections.map((collection) => collection.slug)).toEqual(["advanced"]);
    expect(result?.articles.map((article) => article.slug)).toEqual(["install-guide"]);
  });

  it("keeps a restricted help center's content private", async () => {
    await seedHelpCenters();
    const helpCenterSlug = "private-co";

    const home = await t.query(api.helpCenterPublic.getHome, { helpCenterSlug });
    expect(home).toMatchObject({
      helpCenter: { accessPolicy: "restricted", name: "Private Co" },
      collections: [],
      articles: [],
    });
    const article = await t.query(api.helpCenterPublic.getArticle, {
      helpCenterSlug,
      articleSlug: "private-guide",
    });
    expect(article?.article).toBeNull();
    const search = await t.query(api.helpCenterPublic.search, { helpCenterSlug, query: "guide" });
    expect(search?.results).toEqual([]);
    const sitemap = await t.query(api.helpCenterPublic.getSitemap, { helpCenterSlug });
    expect(sitemap).toMatchObject({ articles: [], collections: [] });
  });

  it("lists sitemap entries with their last change", async () => {
    await seedHelpCenters();
    const sitemap = await t.query(api.helpCenterPublic.getSitemap, { helpCenterSlug: "acme" });

    expect(sitemap?.articles.map((entry) => entry.slug).sort()).toEqual([
      "advanced-guide",
      "install-guide",
      "loose-guide",
    ]);
    const gettingStarted = sitemap?.collections.find((entry) => entry.slug === "getting-started");
    const install = sitemap?.articles.find((entry) => entry.slug === "install-guide");
    // The collection changed before its article: its last change is the article's.
    expect(gettingStarted?.updatedAt).toBe(install?.updatedAt);
  });

  it("ignores search queries shorter than two characters", async () => {
    await seedHelpCenters();
    const search = await t.query(api.helpCenterPublic.search, {
      helpCenterSlug: "acme",
      query: " g ",
    });
    expect(search?.results).toEqual([]);
  });
});
