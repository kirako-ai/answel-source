import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

const BASE_TIME = Date.UTC(2026, 11, 18, 10, 0, 0);

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function seedSurveyAndVisitor() {
  return await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: BASE_TIME,
    });
    const userId = await ctx.db.insert("users", {
      email: "owner@example.com",
      name: "Owner",
      workspaceId,
      role: "admin",
      createdAt: BASE_TIME,
    });
    await ctx.db.insert("workspaceMembers", {
      userId,
      workspaceId,
      role: "admin",
      createdAt: BASE_TIME,
    });
    const authSessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: BASE_TIME + 24 * 60 * 60 * 1000,
    });
    const surveyId = await ctx.db.insert("surveys", {
      workspaceId,
      name: "NPS",
      format: "small",
      status: "active",
      questions: [
        {
          id: "q1",
          type: "nps",
          title: "How likely are you to recommend us?",
          required: true,
        },
      ],
      createdAt: BASE_TIME,
      updatedAt: BASE_TIME,
    });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_visitor_1",
      workspaceId,
      name: "Ada Lovelace",
      email: "ada@example.com",
      createdAt: BASE_TIME,
    });
    const sessionToken = "wst_test_survey_started_at";
    await ctx.db.insert("widgetSessions", {
      token: sessionToken,
      workspaceId,
      visitorId,
      identityVerified: false,
      createdAt: BASE_TIME,
      expiresAt: BASE_TIME + 24 * 60 * 60 * 1000,
    });

    return { workspaceId, userId, authSessionId, surveyId, visitorId, sessionToken };
  });
}

function asAdmin(seed: { userId: Id<"users">; authSessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${seed.userId}|${seed.authSessionId}` });
}

function parseSingleCsvRow(csv: string): { startedAt: string; completedAt: string } {
  const [headerLine, rowLine] = csv.split("\n");
  const headers = headerLine.split(",");
  const cells = rowLine.split(",");
  const startedIdx = headers.indexOf("Started at");
  const completedIdx = headers.indexOf("Completed at");
  expect(startedIdx).toBeGreaterThanOrEqual(0);
  expect(completedIdx).toBeGreaterThanOrEqual(0);
  return {
    startedAt: cells[startedIdx],
    completedAt: cells[completedIdx],
  };
}

describe("survey response startedAt and CSV export (#480)", () => {
  it("records the server-side started impression timestamp as Started at and submission time as Completed at", async () => {
    const s = await seedSurveyAndVisitor();
    const shownAt = BASE_TIME + 5_000;
    const startedAt = BASE_TIME + 12_000;
    const completedAt = BASE_TIME + 25_000;

    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(shownAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });

    nowSpy.mockReturnValue(startedAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "started",
    });

    nowSpy.mockReturnValue(completedAt);
    await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 9 }],
      isComplete: true,
      // Even with a skewed client clock, the server-side "started" impression takes precedence.
      startedAt: completedAt - 1_000,
    });

    const exported = await asAdmin(s).mutation(api.surveys.exportResponsesCsv, {
      surveyId: s.surveyId,
    });
    const row = parseSingleCsvRow(exported.csv);

    expect(row.startedAt).toBe(new Date(startedAt).toISOString());
    expect(row.completedAt).toBe(new Date(completedAt).toISOString());
    expect(row.startedAt).not.toBe(row.completedAt);
  });

  it("falls back to caller-provided startedAt when no started impression exists", async () => {
    const s = await seedSurveyAndVisitor();
    const clientStartedAt = BASE_TIME + 10_000;
    const completedAt = BASE_TIME + 18_000;

    vi.spyOn(Date, "now").mockReturnValue(completedAt);
    await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 8 }],
      isComplete: true,
      startedAt: clientStartedAt,
    });

    const exported = await asAdmin(s).mutation(api.surveys.exportResponsesCsv, {
      surveyId: s.surveyId,
    });
    const row = parseSingleCsvRow(exported.csv);

    expect(row.startedAt).toBe(new Date(clientStartedAt).toISOString());
    expect(row.completedAt).toBe(new Date(completedAt).toISOString());
  });

  it("falls back to the shown impression when submitted without started impression or client startedAt", async () => {
    const s = await seedSurveyAndVisitor();
    const shownAt = BASE_TIME + 4_000;
    const completedAt = BASE_TIME + 15_000;

    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(shownAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });

    nowSpy.mockReturnValue(completedAt);
    await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [],
      isComplete: true,
    });

    const exported = await asAdmin(s).mutation(api.surveys.exportResponsesCsv, {
      surveyId: s.surveyId,
    });
    const row = parseSingleCsvRow(exported.csv);

    expect(row.startedAt).toBe(new Date(shownAt).toISOString());
    expect(row.completedAt).toBe(new Date(completedAt).toISOString());
  });

  it("ignores out-of-bounds client startedAt values and falls back safely", async () => {
    const s = await seedSurveyAndVisitor();
    const shownAt = BASE_TIME + 6_000;
    const completedAt = BASE_TIME + 20_000;

    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(shownAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });

    // Future client clock (ahead of server) falls back to server "shown" impression.
    nowSpy.mockReturnValue(completedAt);
    await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 10 }],
      isComplete: true,
      startedAt: completedAt + 30_000,
    });

    const exported = await asAdmin(s).mutation(api.surveys.exportResponsesCsv, {
      surveyId: s.surveyId,
    });
    const row = parseSingleCsvRow(exported.csv);
    expect(row.startedAt).toBe(new Date(shownAt).toISOString());
    expect(row.completedAt).toBe(new Date(completedAt).toISOString());

    // Timestamp predating the survey creation is also rejected (falls back to submission time when no impressions).
    const adminSubmitAt = BASE_TIME + 40_000;
    nowSpy.mockReturnValue(adminSubmitAt);
    const adminResponseId = await asAdmin(s).mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      userId: s.userId,
      answers: [{ questionId: "q1", value: 7 }],
      isComplete: true,
      startedAt: BASE_TIME - 60_000,
    });
    const adminDoc = await t.run((ctx) => ctx.db.get(adminResponseId));
    expect(adminDoc?.startedAt).toBe(adminSubmitAt);
    expect(adminDoc?.completedAt).toBe(adminSubmitAt);
  });

  it("scopes impression lookup to the current attempt after a dismissal or reopened survey", async () => {
    const s = await seedSurveyAndVisitor();
    const nowSpy = vi.spyOn(Date, "now");

    // Previous attempt that was dismissed
    nowSpy.mockReturnValue(BASE_TIME + 1_000);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });
    nowSpy.mockReturnValue(BASE_TIME + 2_000);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "started",
    });
    nowSpy.mockReturnValue(BASE_TIME + 3_000);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "dismissed",
    });

    // New attempt where visitor starts again after a fresh shown impression
    const secondShownAt = BASE_TIME + 50_000;
    const secondStartedAt = BASE_TIME + 55_000;
    const completedAt = BASE_TIME + 70_000;

    nowSpy.mockReturnValue(secondShownAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });
    nowSpy.mockReturnValue(secondStartedAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "started",
    });
    nowSpy.mockReturnValue(completedAt);
    const responseId = await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 9 }],
      isComplete: true,
    });

    const doc = await t.run((ctx) => ctx.db.get(responseId));
    expect(doc?.startedAt).toBe(secondStartedAt);
    expect(doc?.completedAt).toBe(completedAt);
  });

  it("ignores a stale started impression that predates a newer shown impression", async () => {
    const s = await seedSurveyAndVisitor();
    const nowSpy = vi.spyOn(Date, "now");

    nowSpy.mockReturnValue(BASE_TIME + 1_000);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });
    nowSpy.mockReturnValue(BASE_TIME + 2_000);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "started",
    });

    // Visitor left without dismissing, returned later and submitted without answering
    const reopenedShownAt = BASE_TIME + 80_000;
    const completedAt = BASE_TIME + 90_000;

    nowSpy.mockReturnValue(reopenedShownAt);
    await t.mutation(api.surveys.recordImpression, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      action: "shown",
    });
    nowSpy.mockReturnValue(completedAt);
    const responseId = await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [],
      isComplete: true,
    });

    const doc = await t.run((ctx) => ctx.db.get(responseId));
    expect(doc?.startedAt).toBe(reopenedShownAt);
    expect(doc?.completedAt).toBe(completedAt);
  });

  it("preserves startedAt across partial and completed submissions and stays compatible with legacy rows", async () => {
    const s = await seedSurveyAndVisitor();
    const nowSpy = vi.spyOn(Date, "now");

    const startedAt = BASE_TIME + 10_000;
    const partialAt = BASE_TIME + 15_000;
    const completedAt = BASE_TIME + 30_000;

    nowSpy.mockReturnValue(partialAt);
    const responseId = await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 6 }],
      isComplete: false,
      startedAt,
    });

    nowSpy.mockReturnValue(completedAt);
    const completedId = await t.mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      answers: [{ questionId: "q1", value: 9 }],
      isComplete: true,
      startedAt: completedAt - 1_000,
    });

    expect(completedId).toBe(responseId);
    const doc = await t.run((ctx) => ctx.db.get(responseId));
    expect(doc?.startedAt).toBe(startedAt);
    expect(doc?.completedAt).toBe(completedAt);

    // Legacy response without impressions or startedAt falls back to submission time.
    const legacyAt = BASE_TIME + 40_000;
    nowSpy.mockReturnValue(legacyAt);
    const legacyId = await asAdmin(s).mutation(api.surveys.submitResponse, {
      surveyId: s.surveyId,
      userId: s.userId,
      answers: [{ questionId: "q1", value: 8 }],
      isComplete: true,
    });
    const legacyDoc = await t.run((ctx) => ctx.db.get(legacyId));
    expect(legacyDoc?.startedAt).toBe(legacyAt);
    expect(legacyDoc?.completedAt).toBe(legacyAt);
  });
});
