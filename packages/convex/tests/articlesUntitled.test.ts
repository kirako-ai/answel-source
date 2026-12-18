import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

async function seedAdmin() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: now,
    });
    const userId = await ctx.db.insert("users", {
      email: "admin@acme.test",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId,
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return {
      workspaceId,
      identity: { subject: `${userId}|${sessionId}` },
    };
  });
}

describe("untitled article creation and saving (#481)", () => {
  it("creates multiple untitled articles with valid unique slugs and allows saving without a title", async () => {
    const { workspaceId, identity } = await seedAdmin();
    const client = t.withIdentity(identity);

    const firstId = await client.mutation(api.articles.create, {
      workspaceId,
      title: "",
      content: "",
      visibility: "public",
    });
    const secondId = await client.mutation(api.articles.create, {
      workspaceId,
      title: "",
      content: "",
      visibility: "internal",
    });

    const first = await client.query(api.articles.get, { id: firstId, workspaceId });
    const second = await client.query(api.articles.get, { id: secondId, workspaceId });

    expect(first?.title).toBe("");
    expect(first?.slug).toBe("untitled-article");
    expect(second?.title).toBe("");
    expect(second?.slug).toBe("untitled-article-1");

    // Saving body content on an untitled draft succeeds without changing its fallback slug.
    await client.mutation(api.articles.update, {
      id: firstId,
      title: "",
      content: "Draft body before adding a title",
    });

    const updatedDraft = await client.query(api.articles.get, { id: firstId, workspaceId });
    expect(updatedDraft?.title).toBe("");
    expect(updatedDraft?.slug).toBe("untitled-article");
    expect(updatedDraft?.content).toBe("Draft body before adding a title");

    // Adding a title updates the slug; clearing it again falls back to a non-empty unique slug.
    await client.mutation(api.articles.update, {
      id: firstId,
      title: "Billing FAQ",
    });
    const titled = await client.query(api.articles.get, { id: firstId, workspaceId });
    expect(titled?.title).toBe("Billing FAQ");
    expect(titled?.slug).toBe("billing-faq");

    await client.mutation(api.articles.update, {
      id: firstId,
      title: "",
    });
    const cleared = await client.query(api.articles.get, { id: firstId, workspaceId });
    expect(cleared?.title).toBe("");
    expect(cleared?.slug).toBe("untitled-article");
  });
});
