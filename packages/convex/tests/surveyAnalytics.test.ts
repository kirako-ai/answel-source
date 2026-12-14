import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { loadSurveyAnalyticsRows, resolveSurveyRange } from "../convex/surveys/analytics";

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  t = convexTest(schema, modules);
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const RECENT = NOW - 2 * DAY;
const OLD = NOW - 40 * DAY;

type Question = Doc<"surveys">["questions"][number];
type Answer = Doc<"surveyResponses">["answers"][number];

const QUESTIONS: Question[] = [
  { id: "nps", type: "nps", title: "How likely are you to recommend us?", required: true },
  {
    id: "plan",
    type: "multiple_choice",
    title: "Which features do you use?",
    required: false,
    options: { choices: ["Chat", "Tickets", "Tours"], allowMultiple: true },
  },
  {
    id: "stars",
    type: "star_rating",
    title: "Rate the docs",
    required: false,
  },
  { id: "why", type: "long_text", title: "Why, in a few words", required: false },
  // Same title as another question: the CSV numbers it.
  { id: "why2", type: "short_text", title: "Why, in a few words", required: false },
];

async function seed(role: "admin" | "agent" = "admin") {
  return await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
    const userId = await ctx.db.insert("users", {
      email: "owner@example.com",
      name: "Owner",
      workspaceId,
      role,
      createdAt: NOW,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: NOW });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: NOW + 3_600_000,
    });
    const surveyId = await ctx.db.insert("surveys", {
      workspaceId,
      name: "Feedback",
      format: "small",
      status: "active",
      questions: QUESTIONS,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { workspaceId, userId, sessionId, surveyId };
  });
}

async function addVisitor(
  workspaceId: Id<"workspaces">,
  profile: { name?: string; email?: string } = {}
): Promise<Id<"visitors">> {
  return await t.run(async (ctx) =>
    ctx.db.insert("visitors", {
      sessionId: `session_${Math.random()}`,
      workspaceId,
      createdAt: NOW,
      ...profile,
    })
  );
}

async function addResponse(
  seedData: { workspaceId: Id<"workspaces">; surveyId: Id<"surveys"> },
  startedAt: number,
  answers: Answer[],
  extra: { visitorId?: Id<"visitors">; status?: "partial" | "completed" } = {}
): Promise<Id<"surveyResponses">> {
  const status = extra.status ?? "completed";
  return await t.run(async (ctx) =>
    ctx.db.insert("surveyResponses", {
      surveyId: seedData.surveyId,
      workspaceId: seedData.workspaceId,
      visitorId: extra.visitorId,
      answers,
      status,
      startedAt,
      completedAt: status === "completed" ? startedAt + 1000 : undefined,
    })
  );
}

async function addImpressions(
  surveyId: Id<"surveys">,
  visitorId: Id<"visitors">,
  action: Doc<"surveyImpressions">["action"],
  count: number,
  createdAt: number
) {
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) {
      await ctx.db.insert("surveyImpressions", { surveyId, visitorId, action, createdAt });
    }
  });
}

function asMember(seedData: { userId: Id<"users">; sessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${seedData.userId}|${seedData.sessionId}` });
}

describe("survey analytics", () => {
  it("computes totals, rates, NPS segments, choice counts and ratings", async () => {
    const s = await seed();
    const visitorId = await addVisitor(s.workspaceId);
    await addImpressions(s.surveyId, visitorId, "shown", 10, RECENT);
    await addImpressions(s.surveyId, visitorId, "started", 5, RECENT);
    await addImpressions(s.surveyId, visitorId, "dismissed", 3, RECENT);

    // NPS: 10 and 9 promoters, 8 passive, 3 detractor.
    await addResponse(s, RECENT, [
      { questionId: "nps", value: 10 },
      { questionId: "plan", value: ["Chat", "Tickets"] },
      { questionId: "stars", value: 5 },
      { questionId: "why", value: "Fast" },
    ]);
    await addResponse(s, RECENT, [
      { questionId: "nps", value: 9 },
      { questionId: "plan", value: ["Chat"] },
      { questionId: "stars", value: 4 },
    ]);
    await addResponse(s, RECENT, [
      { questionId: "nps", value: 8 },
      { questionId: "plan", value: ["Legacy"] },
      { questionId: "why", value: "   " },
    ]);
    await addResponse(s, RECENT, [{ questionId: "nps", value: 3 }, { questionId: "plan", value: [] }]);
    // A partial response counts in no figure.
    await addResponse(s, RECENT, [{ questionId: "nps", value: 0 }], { status: "partial" });

    const analytics = await asMember(s).query(api.surveys.getAnalytics, { surveyId: s.surveyId });

    expect(analytics.impressions).toEqual({ shown: 10, started: 5, completed: 4, dismissed: 3 });
    expect(analytics.totalResponses).toBe(4);
    expect(analytics.responseRate).toBe(40);
    expect(analytics.completionRate).toBe(80);
    expect(analytics.partialSince).toBeNull();

    const byId = new Map(analytics.questions.map((question) => [question.questionId, question]));
    expect(analytics.questions.map((question) => question.questionId)).toEqual(
      QUESTIONS.map((question) => question.id)
    );

    const nps = byId.get("nps")!;
    expect(nps.totalResponses).toBe(4);
    expect(nps.nps).toEqual({
      score: 25,
      promoters: 2,
      passives: 1,
      detractors: 1,
      promoterShare: 50,
      passiveShare: 25,
      detractorShare: 25,
    });
    expect(nps.average).toBe(7.5);
    expect(nps.ratingDistribution).toHaveLength(11);
    expect(nps.ratingDistribution?.find((bucket) => bucket.value === 9)?.count).toBe(1);

    // Multi-select counted per option, in the question's order, then unknown values.
    const plan = byId.get("plan")!;
    expect(plan.totalResponses).toBe(3);
    expect(plan.choiceCounts).toEqual([
      { choice: "Chat", count: 2, share: 67 },
      { choice: "Tickets", count: 1, share: 33 },
      { choice: "Tours", count: 0, share: 0 },
      { choice: "Legacy", count: 1, share: 33 },
    ]);

    const stars = byId.get("stars")!;
    expect(stars.average).toBe(4.5);
    expect(stars.ratingDistribution).toEqual([
      { value: 1, count: 0 },
      { value: 2, count: 0 },
      { value: 3, count: 0 },
      { value: 4, count: 1 },
      { value: 5, count: 1 },
    ]);

    // Blank text is not an answer.
    expect(byId.get("why")!.totalResponses).toBe(1);
  });

  it("applies the period to every figure and builds responses per day", async () => {
    const s = await seed();
    const visitorId = await addVisitor(s.workspaceId);
    await addImpressions(s.surveyId, visitorId, "shown", 4, RECENT);
    await addImpressions(s.surveyId, visitorId, "shown", 6, OLD);
    await addImpressions(s.surveyId, visitorId, "dismissed", 2, OLD);
    await addResponse(s, RECENT, [{ questionId: "nps", value: 10 }]);
    await addResponse(s, OLD, [{ questionId: "nps", value: 0 }]);

    const member = asMember(s);
    const last7 = await member.query(api.surveys.getAnalytics, {
      surveyId: s.surveyId,
      startDate: NOW - 7 * DAY,
    });
    expect(last7.impressions).toEqual({ shown: 4, started: 0, completed: 1, dismissed: 0 });
    expect(last7.responseRate).toBe(25);
    expect(last7.questions[0].nps?.score).toBe(100);
    expect(last7.responsesOverTime.granularity).toBe("day");
    expect(last7.responsesOverTime.points.length).toBeGreaterThanOrEqual(7);
    expect(last7.responsesOverTime.points.reduce((sum, point) => sum + point.count, 0)).toBe(1);
    const recentDay = new Date(RECENT).toISOString().slice(0, 10);
    expect(last7.responsesOverTime.points.find((point) => point.period === recentDay)?.count).toBe(1);

    const allTime = await member.query(api.surveys.getAnalytics, { surveyId: s.surveyId });
    expect(allTime.impressions).toEqual({ shown: 10, started: 0, completed: 2, dismissed: 2 });
    expect(allTime.questions[0].nps?.score).toBe(0);
    expect(allTime.responsesOverTime.points[0].period).toBe(new Date(OLD).toISOString().slice(0, 10));
    expect(allTime.responsesOverTime.points.reduce((sum, point) => sum + point.count, 0)).toBe(2);
  });

  it("caps the rows read and reports from when the figures are partial", async () => {
    const s = await seed();
    const visitorId = await addVisitor(s.workspaceId);
    for (let day = 1; day <= 5; day++) {
      await addImpressions(s.surveyId, visitorId, "shown", 2, NOW - day * DAY);
      await addResponse(s, NOW - day * DAY, [{ questionId: "nps", value: 9 }]);
    }

    const capped = await t.run((ctx) =>
      loadSurveyAnalyticsRows(ctx, s.surveyId, resolveSurveyRange(), {
        impressions: 4,
        responses: 3,
      })
    );
    // Impressions stop at day 2 (4 rows), responses at day 3: both are cut at day 2.
    expect(capped.partialSince).toBe(NOW - 2 * DAY);
    expect(capped.impressions).toHaveLength(4);
    expect(capped.responses).toHaveLength(2);

    const uncapped = await t.run((ctx) =>
      loadSurveyAnalyticsRows(ctx, s.surveyId, resolveSurveyRange(), {
        impressions: 10,
        responses: 5,
      })
    );
    expect(uncapped.partialSince).toBeNull();
    expect(uncapped.impressions).toHaveLength(10);
    expect(uncapped.responses).toHaveLength(5);
  });

  it("requires the survey management permission", async () => {
    const s = await seed();
    await expect(t.query(api.surveys.getAnalytics, { surveyId: s.surveyId })).rejects.toThrow(
      /Not authenticated/
    );
  });
});

describe("survey responses list", () => {
  it("paginates newest first, with the respondent and the period", async () => {
    const s = await seed();
    const named = await addVisitor(s.workspaceId, { name: "Ada Lovelace", email: "ada@example.com" });
    const unnamed = await addVisitor(s.workspaceId);
    await addResponse(s, NOW - 3 * DAY, [{ questionId: "why", value: "first" }], {
      visitorId: named,
    });
    await addResponse(s, NOW - 2 * DAY, [{ questionId: "nps", value: 7 }], { visitorId: unnamed });
    await addResponse(s, NOW - 1 * DAY, [{ questionId: "why", value: "third" }]);
    await addResponse(s, OLD, [{ questionId: "why", value: "too old" }], { visitorId: named });

    const member = asMember(s);
    const startDate = NOW - 30 * DAY;
    const first = await member.query(api.surveys.listResponses, {
      surveyId: s.surveyId,
      startDate,
      paginationOpts: { numItems: 2, cursor: null },
    });
    expect(first.isDone).toBe(false);
    expect(first.page.map((item) => item.startedAt)).toEqual([NOW - DAY, NOW - 2 * DAY]);
    expect(first.page[0].respondent).toEqual({ type: "anonymous", name: null, email: null });
    expect(first.page[1].respondent).toEqual({ type: "anonymous", name: null, email: null });

    const second = await member.query(api.surveys.listResponses, {
      surveyId: s.surveyId,
      startDate,
      paginationOpts: { numItems: 2, cursor: first.continueCursor },
    });
    expect(second.isDone).toBe(true);
    expect(second.page).toHaveLength(1);
    expect(second.page[0].respondent).toEqual({
      type: "visitor",
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
    expect(second.page[0].answers).toEqual([{ questionId: "why", value: "first" }]);

    // Text answers of one question: only the responses that answered it.
    const texts = await member.query(api.surveys.listResponses, {
      surveyId: s.surveyId,
      questionId: "why",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(texts.page.map((item) => item.answers[0].value)).toEqual(["third", "first", "too old"]);
  });

  it("returns nothing to callers who cannot manage surveys", async () => {
    const s = await seed();
    await addResponse(s, RECENT, [{ questionId: "nps", value: 7 }]);
    const result = await t.query(api.surveys.listResponses, {
      surveyId: s.surveyId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(result).toEqual({ page: [], isDone: true, continueCursor: "" });
  });
});

describe("survey CSV export", () => {
  it("uses question titles, ISO dates, respondent columns and the period", async () => {
    const s = await seed();
    const visitorId = await addVisitor(s.workspaceId, {
      name: "Ada, Countess",
      email: "ada@example.com",
    });
    await addResponse(
      s,
      RECENT,
      [
        { questionId: "nps", value: 9 },
        { questionId: "plan", value: ["Chat", "Tickets"] },
        { questionId: "why", value: "=HYPERLINK(\"x\")" },
      ],
      { visitorId }
    );
    await addResponse(s, OLD, [{ questionId: "nps", value: 1 }]);

    const result = await asMember(s).mutation(api.surveys.exportResponsesCsv, {
      surveyId: s.surveyId,
      startDate: NOW - 30 * DAY,
    });

    expect(result.count).toBe(1);
    expect(result.truncated).toBe(false);
    const [header, row, ...rest] = result.csv.split("\n");
    expect(rest).toEqual([]);
    expect(header).toBe(
      [
        "Response ID",
        "Status",
        "Started at",
        "Completed at",
        "Respondent name",
        "Respondent email",
        "Visitor ID",
        "User ID",
        "How likely are you to recommend us?",
        "Which features do you use?",
        "Rate the docs",
        "Why, in a few words",
        "Why, in a few words (2)",
      ]
        .map((cell) => (cell.includes(",") ? `"${cell}"` : cell))
        .join(",")
    );
    expect(row).toContain(new Date(RECENT).toISOString());
    expect(row).toContain(new Date(RECENT + 1000).toISOString());
    expect(row).toContain('"Ada, Countess",ada@example.com');
    expect(row).toContain(",9,Chat; Tickets,,");
    // Formula-like answers are neutralized.
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);

    const audit = await t.run(async (ctx) =>
      ctx.db
        .query("auditLogs")
        .filter((q) => q.eq(q.field("action"), "data.exported"))
        .collect()
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].metadata).toMatchObject({ format: "csv", responseCount: 1, truncated: false });
  });

  it("requires the data.export permission", async () => {
    const s = await seed("agent");
    await expect(
      asMember(s).mutation(api.surveys.exportResponsesCsv, { surveyId: s.surveyId })
    ).rejects.toThrow(/data\.export/);
  });
});
