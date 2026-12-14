import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

/** Inbox knowledge search (#226): the text search takes over when the embeddings fail. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  // No embedding provider key: the embeddings step throws.
  vi.stubEnv("OPENAI_API_KEY", "");
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function seed() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: "agent@example.com",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await ctx.db.insert("articles", {
      workspaceId,
      title: "How to track my order",
      slug: "how-to-track-my-order",
      content: "Open your account and follow the parcel with the tracking number.",
      visibility: "public",
      status: "published",
      order: 1,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("snippets", {
      workspaceId,
      name: "Refund",
      content: "Your refund is on its way.",
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, subject: `${userId}|${sessionId}` };
  });
}

describe("knowledge search with embeddings", () => {
  it("returns the text search results when the embeddings fail", async () => {
    const { workspaceId, subject } = await seed();

    const results = await t.withIdentity({ subject }).action(api.knowledge.searchWithEmbeddings, {
      workspaceId,
      query: "track",
      limit: 20,
    });

    expect(results.map((result) => result.title)).toEqual(["How to track my order"]);
    expect(results[0]?.type).toBe("article");
  });

  it("keeps the content type filter in the fallback", async () => {
    const { workspaceId, subject } = await seed();
    const asAgent = t.withIdentity({ subject });

    const snippets = await asAgent.action(api.knowledge.searchWithEmbeddings, {
      workspaceId,
      query: "refund",
      contentTypes: ["snippet"],
    });
    const articles = await asAgent.action(api.knowledge.searchWithEmbeddings, {
      workspaceId,
      query: "refund",
      contentTypes: ["article"],
    });

    expect(snippets.map((result) => result.title)).toEqual(["Refund"]);
    expect(articles).toEqual([]);
  });

  it("does not search another workspace", async () => {
    const { subject } = await seed();
    const otherWorkspaceId: Id<"workspaces"> = await t.run((ctx) =>
      ctx.db.insert("workspaces", { name: "Other", createdAt: Date.now() })
    );

    await expect(
      t.withIdentity({ subject }).action(api.knowledge.searchWithEmbeddings, {
        workspaceId: otherWorkspaceId,
        query: "track",
      })
    ).rejects.toThrow();
  });
});
