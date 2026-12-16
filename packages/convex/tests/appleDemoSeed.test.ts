import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { DEMO_ARTICLES, DEMO_TRANSLATIONS } from "../convex/testData/appleDemoCatalog";
import { DEMO_CONTACTS, DEMO_CONVERSATIONS, DEMO_TICKETS } from "../convex/testData/appleDemoContacts";

/** Seed of the product demo workspace "Apple Support" (#417). */

const modules = import.meta.glob("../convex/**/*.ts");

const OWNER_EMAIL = "owner@example.com";
const RUN = makeFunctionReference<
  "action",
  { workspaceId: Id<"workspaces">; confirmOwnerEmail: string },
  Record<string, unknown>
>("testData/appleDemo:run");

let t: ReturnType<typeof convexTest>;

async function setup() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const ownerId = await ctx.db.insert("users", { email: OWNER_EMAIL, name: "Gauthier Test" });
    const workspaceId = await ctx.db.insert("workspaces", { name: "gauthier+test's Workspace", createdAt: now });
    await ctx.db.insert("workspaceMembers", { userId: ownerId, workspaceId, role: "owner", createdAt: now });
    const subscriptionId = await ctx.db.insert("workspaceSubscriptions", {
      workspaceId,
      status: "active",
      trialStartedAt: now,
      trialEndsAt: now,
      createdAt: now,
      updatedAt: now,
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
    } as never);
    await ctx.db.insert("aiUsagePeriods", {
      workspaceId,
      periodStart: now - 5 * 86_400_000,
      periodEnd: now + 25 * 86_400_000,
      responses: 2,
      updatedAt: now,
    });
    // QA leftovers the seed must remove
    const qaVisitor = await ctx.db.insert("visitors", {
      sessionId: "qa-widget-demo",
      workspaceId,
      name: "E2E Test Visitor",
      email: "identified_user@test.example.com",
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId: qaVisitor,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("messages", {
      conversationId,
      workspaceId,
      senderId: String(qaVisitor),
      senderType: "visitor",
      content: "qa",
      createdAt: now,
    });
    await ctx.db.insert("surveys", {
      workspaceId,
      name: "Sondage démo NPS",
      format: "small",
      status: "active",
      questions: [],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("emailCampaigns", {
      workspaceId,
      name: "Campagne recette 2",
      subject: "x",
      content: "x",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("snippets", {
      workspaceId,
      name: "Domaine d'envoi",
      content: "x",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("articles", {
      workspaceId,
      title: "Admin access code",
      slug: "admin-access-code",
      content: "x",
      status: "published",
      order: 0,
      createdAt: now,
      updatedAt: now,
    });
    // An anonymous browsing visitor and an untouched default-named message
    await ctx.db.insert("visitors", {
      sessionId: "anonymous-browser",
      workspaceId,
      createdAt: now,
    });
    await ctx.db.insert("outboundMessages", {
      workspaceId,
      type: "chat",
      name: "New Chat Message",
      content: { text: "Hello! How can we help you today?" },
      status: "paused",
      createdAt: now,
      updatedAt: now,
    });
    const unrelated = await ctx.db.insert("snippets", {
      workspaceId,
      name: "Keep me",
      content: "x",
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, ownerId, subscriptionId, unrelated };
  });
}

async function counts(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) => {
    const byWorkspace = async (table: "conversations" | "visitors" | "articles" | "tickets" | "snippets" | "surveys" | "tags" | "emailCampaigns" | "series" | "tours" | "segments" | "collections") =>
      (
        await ctx.db
          .query(table)
          .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
          .collect()
      ).length;
    const messages = (await ctx.db.query("messages").collect()).length;
    const responses = (await ctx.db.query("surveyResponses").collect()).length;
    return {
      conversations: await byWorkspace("conversations"),
      visitors: await byWorkspace("visitors"),
      articles: await byWorkspace("articles"),
      tickets: await byWorkspace("tickets"),
      snippets: await byWorkspace("snippets"),
      surveys: await byWorkspace("surveys"),
      tags: await byWorkspace("tags"),
      emailCampaigns: await byWorkspace("emailCampaigns"),
      series: await byWorkspace("series"),
      tours: await byWorkspace("tours"),
      segments: await byWorkspace("segments"),
      collections: await byWorkspace("collections"),
      messages,
      responses,
    };
  });
}

beforeEach(() => {
  t = convexTest(schema, modules);
});

describe("Apple Support demo seed", () => {
  it("refuses a workspace whose owner e-mail does not match", async () => {
    const { workspaceId } = await setup();
    await expect(
      t.action(RUN, { workspaceId, confirmOwnerEmail: "someone@example.com" })
    ).rejects.toThrow();
    expect((await counts(workspaceId)).conversations).toBe(1);
  });

  it("removes the QA content, fills the workspace, and gives the same result on a second run", async () => {
    const { workspaceId, subscriptionId, unrelated } = await setup();
    await t.action(RUN, { workspaceId, confirmOwnerEmail: OWNER_EMAIL.toUpperCase() });
    const first = await counts(workspaceId);

    expect(first.conversations).toBe(DEMO_CONVERSATIONS.length);
    expect(first.conversations).toBeGreaterThanOrEqual(40);
    expect(first.visitors).toBe(DEMO_CONTACTS.length);
    expect(first.articles).toBe(DEMO_ARTICLES.length);
    expect(first.articles).toBeGreaterThanOrEqual(20);
    expect(first.tickets).toBe(DEMO_TICKETS.length);
    expect(first.surveys).toBe(1);
    expect(first.responses).toBeGreaterThanOrEqual(60);
    expect(first.emailCampaigns).toBe(2);
    expect(first.series).toBe(1);

    await t.run(async (ctx) => {
      const workspace = await ctx.db.get(workspaceId);
      expect(workspace?.name).toBe("Apple Support");
      // QA content is gone, unrelated content and billing are untouched
      expect(await ctx.db.get(unrelated)).not.toBeNull();
      expect(await ctx.db.get(subscriptionId)).toMatchObject({ stripeSubscriptionId: "sub_test" });
      const surveys = await ctx.db
        .query("surveys")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(surveys.map((survey) => survey.name)).toEqual(["Support NPS"]);
      const snippets = await ctx.db
        .query("snippets")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(snippets.some((snippet) => snippet.name === "Domaine d'envoi")).toBe(false);
      // Nothing can send: campaigns are draft or already sent, the series is a draft
      const campaigns = await ctx.db
        .query("emailCampaigns")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(campaigns.map((campaign) => campaign.status).sort()).toEqual(["draft", "sent"]);
      const series = await ctx.db
        .query("series")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(series.every((row) => row.status === "draft")).toBe(true);
      // Branding through the workspace settings
      const messenger = await ctx.db
        .query("messengerSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .first();
      expect(messenger).toMatchObject({ primaryColor: "#0071E3", backgroundColor: "#F5F5F7", themeMode: "light" });
      expect(messenger?.logoStorageId).toBeDefined();
      // One active outbound message at a time
      const outbound = await ctx.db
        .query("outboundMessages")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(outbound.filter((message) => message.status === "active").map((message) => message.type)).toEqual(["chat"]);
      expect(outbound).toHaveLength(3);
      expect(outbound.some((message) => message.name === "New Chat Message")).toBe(false);
      // Every contact is named and carries a distinct customer number
      const visitors = await ctx.db
        .query("visitors")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(visitors.every((visitor) => visitor.name && /^CUS-\d{6}$/.test(visitor.externalUserId ?? ""))).toBe(true);
      expect(new Set(visitors.map((visitor) => visitor.externalUserId)).size).toBe(visitors.length);
      // Setup card: widget seen, AI enabled, a live (inert) key, onboarding completed
      const now = Date.now();
      const sessions = await ctx.db
        .query("widgetSessions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(sessions.filter((session) => session.expiresAt > now)).toHaveLength(1);
      const keys = await ctx.db
        .query("apiKeys")
        .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
          q.eq("workspaceId", workspaceId).eq("kind", undefined).eq("revokedAt", undefined)
        )
        .collect();
      expect(keys).toHaveLength(1);
      expect(keys[0].keyHash).toBeUndefined();
      expect(workspace).toMatchObject({ hostedOnboardingStatus: "completed" });
      // AI usage counter equals the seeded AI replies of the current period
      const usage = await ctx.db
        .query("aiUsagePeriods")
        .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(usage).toHaveLength(1);
      let expected = 0;
      for (const response of await ctx.db.query("aiResponses").collect()) {
        if (!response.handedOff && response.createdAt >= usage[0].periodStart && response.createdAt < usage[0].periodEnd) {
          expected++;
        }
      }
      expect(usage[0].responses).toBe(expected);
      expect(expected).toBeGreaterThan(0);
      // Nothing scheduled
      expect(await ctx.db.system.query("_scheduled_functions").collect()).toHaveLength(0);
      // Translations point to real articles
      const translations = await ctx.db
        .query("articleTranslations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      expect(translations).toHaveLength(DEMO_TRANSLATIONS.length);
      // Languages are all there
      const languages = new Set(
        (
          await ctx.db
            .query("visitors")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
            .collect()
        ).map((visitor) => visitor.customAttributes?.language)
      );
      expect([...languages].sort()).toEqual(["de", "en", "es", "fr", "ja"]);
    });

    await t.action(RUN, { workspaceId, confirmOwnerEmail: OWNER_EMAIL });
    const second = await counts(workspaceId);
    expect(second).toEqual(first);
  });
});
