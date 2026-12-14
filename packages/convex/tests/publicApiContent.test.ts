import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import {
  call,
  insertContact,
  newTestConvex,
  seedWorkspace,
  type TestConvex,
  type Workspace,
} from "./helpers/publicApi";

/**
 * Public API (#33): help center (collections, articles, translations, statistics, saved
 * replies), tags, surveys, campaigns and product messages (read and status only).
 */

let t: TestConvex;
let previousStripeKey: string | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = newTestConvex();
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

describe("help center", () => {
  it("manages collections", async () => {
    const acme = await seedWorkspace(t);
    const guides = await call(t, acme.writeKey, "POST", "/v1/collections", {
      body: { name: "Guides", description: "How to" },
    });
    expect(guides.status).toBe(201);
    expect(guides.body).toMatchObject({ object: "collection", name: "Guides", slug: "guides" });
    const billing = await call(t, acme.writeKey, "POST", "/v1/collections", {
      body: { name: "Billing", parentId: guides.body.id },
    });
    expect(billing.body.parentId).toBe(guides.body.id);

    const renamed = await call(t, acme.writeKey, "PATCH", `/v1/collections/${billing.body.id}`, {
      body: {
        name: "Payments",
        parentId: null,
        translations: [{ language: "fr", name: "Paiements" }],
      },
    });
    expect(renamed.body).toMatchObject({
      name: "Payments",
      slug: "payments",
      parentId: null,
      translations: [{ language: "fr", name: "Paiements", description: null }],
    });

    expect((await call(t, acme.readKey, "GET", "/v1/collections")).body.data).toHaveLength(2);

    await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Cards", body: "We take cards", collectionId: billing.body.id },
    });
    const nonEmpty = await call(t, acme.writeKey, "DELETE", `/v1/collections/${billing.body.id}`);
    expect(nonEmpty.status).toBe(409);
    const deleted = await call(t, acme.writeKey, "DELETE", `/v1/collections/${guides.body.id}`);
    expect(deleted.body).toEqual({ object: "collection", id: guides.body.id, deleted: true });
  });

  it("creates, edits, publishes and deletes articles", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Refund policy", body: "30 days.", tags: ["billing"] },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      object: "article",
      title: "Refund policy",
      slug: "refund-policy",
      body: "30 days.",
      status: "draft",
      visibility: "public",
      language: "en",
      tags: ["billing"],
      authorId: acme.admin.userId,
    });
    const id = created.body.id;

    const edited = await call(t, acme.writeKey, "PATCH", `/v1/articles/${id}`, {
      body: { title: "Refunds", body: "60 days.", visibility: "internal" },
    });
    expect(edited.body).toMatchObject({ title: "Refunds", slug: "refunds", body: "60 days.", visibility: "internal" });

    const published = await call(t, acme.writeKey, "POST", `/v1/articles/${id}/publish`);
    expect(published.body.status).toBe("published");
    expect(published.body.publishedAt).toEqual(expect.any(String));
    const unpublished = await call(t, acme.writeKey, "POST", `/v1/articles/${id}/unpublish`);
    expect(unpublished.body).toMatchObject({ status: "draft", publishedAt: null });

    const bySlug = await call(t, acme.readKey, "GET", "/v1/articles?slug=refunds");
    expect(bySlug.body.data.map((article: { id: string }) => article.id)).toEqual([id]);
    expect(bySlug.body.data[0].body).toBeUndefined();
    expect((await call(t, acme.readKey, "GET", "/v1/articles?visibility=public")).body.data).toEqual([]);

    const search = await call(t, acme.readKey, "GET", "/v1/articles/search?q=60%20days");
    expect(search.body.data.map((article: { id: string }) => article.id)).toEqual([id]);

    const deleted = await call(t, acme.writeKey, "DELETE", `/v1/articles/${id}`);
    expect(deleted.body).toEqual({ object: "article", id, deleted: true });
    expect((await call(t, acme.readKey, "GET", `/v1/articles/${id}`)).status).toBe(404);
  });

  it("translates an article language by language", async () => {
    const acme = await seedWorkspace(t);
    const article = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Refunds", body: "30 days." },
    });
    const path = `/v1/articles/${article.body.id}/translations`;

    const french = await call(t, acme.writeKey, "PUT", `${path}/fr`, {
      body: { title: "Remboursements", body: "30 jours." },
    });
    expect(french.status).toBe(200);
    expect(french.body).toMatchObject({
      object: "article_translation",
      language: "fr",
      title: "Remboursements",
      slug: "remboursements",
      status: "draft",
      outdated: false,
    });
    const published = await call(t, acme.writeKey, "POST", `${path}/fr/publish`);
    expect(published.body.status).toBe("published");
    expect((await call(t, acme.readKey, "GET", path)).body.data).toHaveLength(1);
    expect((await call(t, acme.readKey, "GET", `${path}/fr`)).body.title).toBe("Remboursements");
    expect((await call(t, acme.readKey, "GET", `${path}/de`)).status).toBe(404);

    // Editing the article afterwards marks the translation as outdated
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60_000);
    await call(t, acme.writeKey, "PATCH", `/v1/articles/${article.body.id}`, { body: { body: "60 days." } });
    expect((await call(t, acme.readKey, "GET", `${path}/fr`)).body.outdated).toBe(true);

    const unpublished = await call(t, acme.writeKey, "POST", `${path}/fr/unpublish`);
    expect(unpublished.body.status).toBe("draft");

    const defaultLanguage = await call(t, acme.writeKey, "PUT", `${path}/en`, {
      body: { title: "Refunds", body: "..." },
    });
    expect(defaultLanguage.status).toBe(400);
    expect((await call(t, acme.writeKey, "PUT", `${path}/it`, { body: { title: "x", body: "y" } })).status).toBe(400);
  });

  it("gives the views and votes of an article", async () => {
    const acme = await seedWorkspace(t);
    const article = await call(t, acme.writeKey, "POST", "/v1/articles", {
      body: { title: "Refunds", body: "30 days." },
    });
    const today = new Date().toISOString().slice(0, 10);
    await t.run((ctx) =>
      ctx.db.insert("articleDailyStats", {
        workspaceId: acme.workspaceId,
        articleId: article.body.id,
        day: today,
        views: 12,
        helpful: 3,
        notHelpful: 1,
      })
    );
    const stats = await call(t, acme.readKey, "GET", `/v1/articles/${article.body.id}/stats?days=7`);
    expect(stats.body).toMatchObject({
      object: "article_stats",
      articleId: article.body.id,
      days: 7,
      views: 12,
      helpful: 3,
      notHelpful: 1,
      helpfulRatio: 0.75,
    });
    expect(stats.body.daily).toHaveLength(7);
  });

  it("manages saved replies", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/snippets", {
      body: { name: "Thanks", body: "Thanks for writing!", shortcut: "ty" },
    });
    expect(created.body).toMatchObject({ object: "snippet", name: "Thanks", shortcut: "ty" });
    const duplicate = await call(t, acme.writeKey, "POST", "/v1/snippets", {
      body: { name: "Other", body: "x", shortcut: "ty" },
    });
    expect(duplicate.status).toBe(409);
    const updated = await call(t, acme.writeKey, "PATCH", `/v1/snippets/${created.body.id}`, {
      body: { body: "Thank you!" },
    });
    expect(updated.body.body).toBe("Thank you!");
    expect((await call(t, acme.readKey, "GET", "/v1/snippets")).body.data).toHaveLength(1);
    expect((await call(t, acme.readKey, "GET", `/v1/snippets/${created.body.id}`)).body.name).toBe("Thanks");
    expect((await call(t, acme.writeKey, "DELETE", `/v1/snippets/${created.body.id}`)).body.deleted).toBe(true);
    expect((await call(t, acme.readKey, "GET", "/v1/snippets")).body.data).toEqual([]);
  });
});

describe("tags", () => {
  it("creates, renames and deletes tags, taking them off conversations", async () => {
    const acme = await seedWorkspace(t);
    const tag = await call(t, acme.writeKey, "POST", "/v1/tags", {
      body: { name: "billing", color: "#4f46e5" },
    });
    expect(tag.body).toMatchObject({ object: "tag", name: "billing", color: "#4f46e5" });
    const renamed = await call(t, acme.writeKey, "PATCH", `/v1/tags/${tag.body.id}`, {
      body: { name: "payments" },
    });
    expect(renamed.body.name).toBe("payments");
    expect((await call(t, acme.readKey, "GET", `/v1/tags/${tag.body.id}`)).body.name).toBe("payments");

    const contact = await insertContact(t, acme.workspaceId);
    const conversation = await call(t, acme.writeKey, "POST", "/v1/conversations", {
      body: { contactId: contact, body: "Hello" },
    });
    await call(t, acme.writeKey, "POST", `/v1/conversations/${conversation.body.id}/tags/${tag.body.id}`);
    expect((await call(t, acme.writeKey, "DELETE", `/v1/tags/${tag.body.id}`)).body.deleted).toBe(true);
    const after = await call(t, acme.readKey, "GET", `/v1/conversations/${conversation.body.id}`);
    expect(after.body.tags).toEqual([]);
  });
});

describe("surveys", () => {
  async function insertSurvey(acme: Workspace, questions: number): Promise<Id<"surveys">> {
    return await t.run(async (ctx) => {
      const now = Date.now();
      return await ctx.db.insert("surveys", {
        workspaceId: acme.workspaceId,
        name: "NPS",
        format: "small",
        status: "draft",
        questions: Array.from({ length: questions }, (_, index) => ({
          id: `q${index}`,
          type: "nps" as const,
          title: "How likely are you to recommend us?",
          required: true,
        })),
        createdAt: now,
        updatedAt: now,
      });
    });
  }

  it("reads surveys and their responses, and changes their status only", async () => {
    const acme = await seedWorkspace(t);
    const surveyId = await insertSurvey(acme, 1);
    const contact = await insertContact(t, acme.workspaceId);
    await t.run(async (ctx) => {
      await ctx.db.insert("surveyResponses", {
        surveyId,
        workspaceId: acme.workspaceId,
        visitorId: contact,
        answers: [{ questionId: "q0", value: 9 }],
        status: "completed",
        startedAt: Date.parse("2026-12-01T10:00:00Z"),
        completedAt: Date.parse("2026-12-01T10:01:00Z"),
      });
      await ctx.db.insert("surveyResponses", {
        surveyId,
        workspaceId: acme.workspaceId,
        answers: [],
        status: "partial",
        startedAt: Date.parse("2026-12-10T10:00:00Z"),
      });
    });

    const survey = await call(t, acme.readKey, "GET", `/v1/surveys/${surveyId}`);
    expect(survey.body).toMatchObject({ object: "survey", name: "NPS", status: "draft" });
    expect(survey.body.questions[0]).toMatchObject({ id: "q0", type: "nps" });
    expect((await call(t, acme.readKey, "GET", "/v1/surveys?status=draft")).body.data).toHaveLength(1);

    const all = await call(t, acme.readKey, "GET", `/v1/surveys/${surveyId}/responses`);
    expect(all.body.data.map((response: { status: string }) => response.status)).toEqual([
      "partial",
      "completed",
    ]);
    const recent = await call(t, acme.readKey, "GET", `/v1/surveys/${surveyId}/responses?since=2026-12-05T00:00:00Z`);
    expect(recent.body.data).toHaveLength(1);
    const completed = await call(t, acme.readKey, "GET", `/v1/surveys/${surveyId}/responses?status=completed`);
    expect(completed.body.data[0]).toMatchObject({
      contactId: contact,
      answers: [{ questionId: "q0", value: 9 }],
      completedAt: "2026-12-01T10:01:00.000Z",
    });
    expect((await call(t, acme.readKey, "GET", `/v1/surveys/${surveyId}/responses?since=yesterday`)).status).toBe(400);

    for (const [action, status] of [["activate", "active"], ["pause", "paused"], ["archive", "archived"]]) {
      const changed = await call(t, acme.writeKey, "POST", `/v1/surveys/${surveyId}/${action}`);
      expect(changed.body.status).toBe(status);
    }
    const empty = await insertSurvey(acme, 0);
    expect((await call(t, acme.writeKey, "POST", `/v1/surveys/${empty}/activate`)).status).toBe(400);
    // No creation or edition through the API
    expect((await call(t, acme.writeKey, "POST", "/v1/surveys", { body: { name: "x" } })).status).toBe(405);
  });
});

describe("campaigns and product messages", () => {
  it("pauses and resumes an e-mail campaign", async () => {
    const acme = await seedWorkspace(t);
    const campaignId = await t.run(async (ctx) => {
      const now = Date.now();
      return await ctx.db.insert("emailCampaigns", {
        workspaceId: acme.workspaceId,
        name: "December news",
        subject: "What's new",
        content: "<p>Hello</p>",
        status: "scheduled",
        schedule: { type: "scheduled", scheduledAt: now + 86_400_000 },
        createdAt: now,
        updatedAt: now,
      });
    });
    const listed = await call(t, acme.readKey, "GET", "/v1/email-campaigns");
    expect(listed.body.data[0]).toMatchObject({
      object: "email_campaign",
      name: "December news",
      status: "scheduled",
      scheduledAt: expect.any(String),
    });
    const paused = await call(t, acme.writeKey, "POST", `/v1/email-campaigns/${campaignId}/pause`);
    expect(paused.body.status).toBe("paused");
    const resumed = await call(t, acme.writeKey, "POST", `/v1/email-campaigns/${campaignId}/resume`);
    expect(resumed.body.status).toBe("scheduled");
    const notPaused = await call(t, acme.writeKey, "POST", `/v1/email-campaigns/${campaignId}/resume`);
    expect(notPaused.status).toBe(409);
  });

  it("changes the status of push campaigns, series, messages, carousels, tours and checklists", async () => {
    const acme = await seedWorkspace(t);
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const base = { workspaceId: acme.workspaceId, createdAt: now, updatedAt: now };
      return {
        push: await ctx.db.insert("pushCampaigns", {
          ...base,
          name: "Push",
          title: "Hi",
          body: "News",
          status: "draft",
        }),
        series: await ctx.db.insert("series", { ...base, name: "Onboarding", status: "active" }),
        message: await ctx.db.insert("outboundMessages", {
          ...base,
          type: "banner",
          name: "Banner",
          content: { text: "Hello" },
          status: "draft",
        }),
        carousel: await ctx.db.insert("carousels", {
          ...base,
          name: "Welcome",
          screens: [{ id: "s1", title: "Welcome", body: "Hello" }],
          status: "draft",
        }),
        tour: await ctx.db.insert("tours", { ...base, name: "Tour", status: "draft" }),
        tooltip: await ctx.db.insert("tooltips", {
          ...base,
          name: "Tip",
          elementSelector: "#save",
          content: "Click to save",
          triggerType: "hover",
        }),
        checklist: await ctx.db.insert("checklists", {
          ...base,
          name: "Setup",
          tasks: [],
          status: "draft",
        }),
      };
    });

    const steps: Array<[string, string, string]> = [
      [`/v1/push-campaigns/${ids.push}/pause`, "status", "paused"],
      [`/v1/series/${ids.series}/pause`, "status", "paused"],
      [`/v1/series/${ids.series}/archive`, "status", "archived"],
      [`/v1/in-app-messages/${ids.message}/activate`, "status", "active"],
      [`/v1/in-app-messages/${ids.message}/pause`, "status", "paused"],
      [`/v1/carousels/${ids.carousel}/activate`, "status", "active"],
      [`/v1/carousels/${ids.carousel}/pause`, "status", "paused"],
      [`/v1/tours/${ids.tour}/activate`, "status", "active"],
      [`/v1/tours/${ids.tour}/deactivate`, "status", "draft"],
      [`/v1/tooltips/${ids.tooltip}/deactivate`, "status", "draft"],
      [`/v1/tooltips/${ids.tooltip}/activate`, "status", "active"],
      [`/v1/checklists/${ids.checklist}/activate`, "status", "active"],
      [`/v1/checklists/${ids.checklist}/archive`, "status", "archived"],
    ];
    for (const [path, field, value] of steps) {
      const response = await call(t, acme.writeKey, "POST", path);
      expect(response.status, path).toBe(200);
      expect(response.body[field], path).toBe(value);
    }

    for (const path of [
      "/v1/push-campaigns",
      "/v1/series",
      "/v1/in-app-messages",
      "/v1/carousels",
      "/v1/tours",
      "/v1/tooltips",
      "/v1/checklists",
    ]) {
      const listed = await call(t, acme.readKey, "GET", path);
      expect(listed.status, path).toBe(200);
      expect(listed.body.data, path).toHaveLength(1);
    }
    const tooltip = await call(t, acme.readKey, "GET", `/v1/tooltips/${ids.tooltip}`);
    expect(tooltip.body).toMatchObject({
      object: "tooltip",
      elementSelector: "#save",
      triggerType: "hover",
      status: "active",
    });
    expect((await call(t, acme.readKey, "GET", "/v1/series?status=archived")).body.data).toHaveLength(1);
  });
});
