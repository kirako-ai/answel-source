import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { TAG_DEPENDENTS_BATCH } from "../convex/tags";

// #265: an article without a collection is ordered from its own workspace, and deleting a tag
// removes every conversation link and auto-tag rule without leaving any behind.

const modules = import.meta.glob("../convex/**/*.ts");
const START = Date.UTC(2026, 11, 13, 12, 0, 0);
const OTHER_ARTICLES = 120;

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  t = convexTest(schema, modules);
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addAdmin(workspaceId: Id<"workspaces">, email: string): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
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
      expirationTime: now + 365 * 24 * 60 * 60 * 1000,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

describe("article order without a collection", () => {
  it("uses only the articles of that workspace", async () => {
    const { workspaceId, otherWorkspaceId } = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
      const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
      await startWorkspaceTrial(ctx, workspaceId, now);
      const collectionId = await ctx.db.insert("collections", {
        workspaceId,
        name: "Guides",
        slug: "guides",
        order: 0,
        createdAt: now,
        updatedAt: now,
      });
      const article = (
        owner: Id<"workspaces">,
        slug: string,
        order: number,
        inCollection: Id<"collections"> | undefined
      ) =>
        ctx.db.insert("articles", {
          workspaceId: owner,
          ...(inCollection ? { collectionId: inCollection } : {}),
          title: slug,
          slug,
          content: "body",
          status: "draft" as const,
          order,
          createdAt: now,
          updatedAt: now,
        });
      await article(workspaceId, "local-note", 2, undefined);
      await article(workspaceId, "in-collection", 4000, collectionId);
      for (let i = 0; i < OTHER_ARTICLES; i += 1) {
        await article(otherWorkspaceId, `other-${i}`, 5000 + i, undefined);
      }
      return { workspaceId, otherWorkspaceId };
    });
    const member = await addAdmin(workspaceId, "admin@acme.test");

    const articleId = await as(member).mutation(api.articles.create, {
      workspaceId,
      title: "Shipping policy",
      content: "How shipping works",
    });

    const result = await t.run(async (ctx) => {
      const created = await ctx.db.get(articleId);
      const home = await ctx.db
        .query("articles")
        .withIndex("by_workspace_and_collection", (q) =>
          q.eq("workspaceId", workspaceId).eq("collectionId", undefined)
        )
        .collect();
      const other = await ctx.db
        .query("articles")
        .withIndex("by_workspace_and_collection", (q) =>
          q.eq("workspaceId", otherWorkspaceId).eq("collectionId", undefined)
        )
        .collect();
      return {
        order: created?.order,
        collectionId: created?.collectionId,
        home: home.length,
        other: other.length,
      };
    });

    expect(result.collectionId).toBeUndefined();
    expect(result.order).toBe(3);
    expect(result.home).toBe(2);
    expect(result.other).toBe(OTHER_ARTICLES);
  });
});

describe("tag deletion", () => {
  it("removes many links and rules without leaving orphans", async () => {
    const linkCount = TAG_DEPENDENTS_BATCH + 30;
    const ruleCount = TAG_DEPENDENTS_BATCH + 5;
    const keptLinks = 2;
    const keptRules = 2;
    const foreignRules = 4;

    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
      const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
      await startWorkspaceTrial(ctx, workspaceId, now);
      const tagId = await ctx.db.insert("tags", {
        workspaceId,
        name: "billing",
        createdAt: now,
        updatedAt: now,
      });
      const keptTagId = await ctx.db.insert("tags", {
        workspaceId,
        name: "urgent",
        createdAt: now,
        updatedAt: now,
      });
      const foreignTagId = await ctx.db.insert("tags", {
        workspaceId: otherWorkspaceId,
        name: "billing",
        createdAt: now,
        updatedAt: now,
      });
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      const foreignConversationId = await ctx.db.insert("conversations", {
        workspaceId: otherWorkspaceId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      const link = (ownerConversation: Id<"conversations">, ownerTag: Id<"tags">) =>
        ctx.db.insert("conversationTags", {
          conversationId: ownerConversation,
          tagId: ownerTag,
          appliedBy: "manual" as const,
          createdAt: now,
        });
      const rule = (owner: Id<"workspaces">, ownerTag: Id<"tags">, name: string) =>
        ctx.db.insert("autoTagRules", {
          workspaceId: owner,
          name,
          enabled: true,
          conditions: [{ field: "message.content", operator: "contains", value: "invoice" }],
          tagId: ownerTag,
          createdAt: now,
          updatedAt: now,
        });
      for (let i = 0; i < linkCount; i += 1) {
        await link(conversationId, tagId);
      }
      for (let i = 0; i < ruleCount; i += 1) {
        await rule(workspaceId, tagId, `billing-${i}`);
      }
      for (let i = 0; i < keptLinks; i += 1) {
        await link(conversationId, keptTagId);
      }
      for (let i = 0; i < keptRules; i += 1) {
        await rule(workspaceId, keptTagId, `urgent-${i}`);
      }
      for (let i = 0; i < foreignRules; i += 1) {
        await rule(otherWorkspaceId, foreignTagId, `foreign-${i}`);
      }
      await link(foreignConversationId, foreignTagId);
      return { workspaceId, tagId, keptTagId, foreignTagId };
    });
    const admin = await addAdmin(ids.workspaceId, "admin@acme.test");

    await as(admin).mutation(api.tags.remove, { id: ids.tagId });
    const midway = await dependents(ids.tagId);
    expect(midway.tag).toBe(true);
    expect(midway.links + midway.rules).toBeGreaterThan(0);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await dependents(ids.tagId)).toEqual({ tag: false, links: 0, rules: 0 });
    expect(await dependents(ids.keptTagId)).toEqual({
      tag: true,
      links: keptLinks,
      rules: keptRules,
    });
    expect(await dependents(ids.foreignTagId)).toEqual({
      tag: true,
      links: 1,
      rules: foreignRules,
    });
  });
});

async function dependents(tagId: Id<"tags">) {
  return await t.run(async (ctx) => {
    const tag = await ctx.db.get(tagId);
    const links = await ctx.db
      .query("conversationTags")
      .withIndex("by_tag", (q) => q.eq("tagId", tagId))
      .collect();
    const rules = await ctx.db
      .query("autoTagRules")
      .withIndex("by_tag", (q) => q.eq("tagId", tagId))
      .collect();
    return { tag: tag !== null, links: links.length, rules: rules.length };
  });
}
