import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getPeriodKey } from "../reporting/helpers";

// Upper bounds on the rows one analytics read may load. Past them, the figures
// only cover the most recent rows and the result says from when (partialSince).
export const ANALYTICS_IMPRESSION_CAP = 10_000;
export const ANALYTICS_RESPONSE_CAP = 3_000;
export const EXPORT_RESPONSE_CAP = 5_000;

const DAY_MS = 24 * 60 * 60 * 1000;
// Above this many days, responses over time are grouped by week.
const MAX_DAILY_POINTS = 92;

type SurveyQuestion = Doc<"surveys">["questions"][number];
type SurveyImpression = Doc<"surveyImpressions">;
type SurveyResponse = Doc<"surveyResponses">;
export type SurveyAnswerValue = SurveyResponse["answers"][number]["value"];

export type SurveyRange = { startDate: number; endDate: number };

export function resolveSurveyRange(startDate?: number, endDate?: number): SurveyRange {
  return {
    startDate: startDate ?? 0,
    endDate: endDate ?? Number.MAX_SAFE_INTEGER,
  };
}

type Ctx = QueryCtx | MutationCtx;

/** Most recent responses of the survey started in the range, newest first, at most `cap`. */
export async function readRecentResponses(
  ctx: Ctx,
  surveyId: Id<"surveys">,
  range: SurveyRange,
  cap: number
): Promise<{ rows: SurveyResponse[]; capped: boolean }> {
  const rows = await ctx.db
    .query("surveyResponses")
    .withIndex("by_survey_started_at", (q) =>
      q.eq("surveyId", surveyId).gte("startedAt", range.startDate).lte("startedAt", range.endDate)
    )
    .order("desc")
    .take(cap + 1);
  return { rows: rows.slice(0, cap), capped: rows.length > cap };
}

async function readRecentImpressions(
  ctx: Ctx,
  surveyId: Id<"surveys">,
  range: SurveyRange,
  cap: number
): Promise<{ rows: SurveyImpression[]; capped: boolean }> {
  const rows = await ctx.db
    .query("surveyImpressions")
    .withIndex("by_survey_created_at", (q) =>
      q.eq("surveyId", surveyId).gte("createdAt", range.startDate).lte("createdAt", range.endDate)
    )
    .order("desc")
    .take(cap + 1);
  return { rows: rows.slice(0, cap), capped: rows.length > cap };
}

/**
 * Loads the impressions and responses of the range, bounded by the caps. When a cap is hit,
 * both sets are cut at the same instant (`partialSince`) so the rates stay consistent.
 */
export async function loadSurveyAnalyticsRows(
  ctx: Ctx,
  surveyId: Id<"surveys">,
  range: SurveyRange,
  caps: { impressions: number; responses: number } = {
    impressions: ANALYTICS_IMPRESSION_CAP,
    responses: ANALYTICS_RESPONSE_CAP,
  }
): Promise<{
  impressions: SurveyImpression[];
  responses: SurveyResponse[];
  partialSince: number | null;
}> {
  const impressions = await readRecentImpressions(ctx, surveyId, range, caps.impressions);
  const responses = await readRecentResponses(ctx, surveyId, range, caps.responses);

  let partialSince: number | null = null;
  const oldestImpression = impressions.rows[impressions.rows.length - 1];
  if (impressions.capped && oldestImpression) {
    partialSince = oldestImpression.createdAt;
  }
  const oldestResponse = responses.rows[responses.rows.length - 1];
  if (responses.capped && oldestResponse) {
    partialSince = Math.max(partialSince ?? 0, oldestResponse.startedAt);
  }

  if (partialSince === null) {
    return { impressions: impressions.rows, responses: responses.rows, partialSince };
  }
  const since = partialSince;
  return {
    impressions: impressions.rows.filter((row) => row.createdAt >= since),
    responses: responses.rows.filter((row) => row.startedAt >= since),
    partialSince,
  };
}

export function isAnswered(value: SurveyAnswerValue | undefined): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function ratingScale(question: SurveyQuestion): { min: number; max: number } | null {
  switch (question.type) {
    case "nps":
      return { min: 0, max: 10 };
    case "numeric_scale":
      return {
        min: question.options?.scaleStart ?? 1,
        max: question.options?.scaleEnd ?? 5,
      };
    case "star_rating":
      return { min: 1, max: 5 };
    case "emoji_rating":
      return { min: 1, max: question.options?.emojiCount ?? 5 };
    default:
      return null;
  }
}

export type SurveyQuestionAnalytics = {
  questionId: string;
  questionTitle: string;
  questionType: SurveyQuestion["type"];
  totalResponses: number;
  average?: number;
  ratingDistribution?: Array<{ value: number; count: number }>;
  nps?: {
    score: number;
    promoters: number;
    passives: number;
    detractors: number;
    promoterShare: number;
    passiveShare: number;
    detractorShare: number;
  };
  choiceCounts?: Array<{ choice: string; count: number; share: number }>;
};

export type SurveyAnalyticsResult = {
  surveyId: Id<"surveys">;
  partialSince: number | null;
  impressions: { shown: number; started: number; completed: number; dismissed: number };
  totalResponses: number;
  responseRate: number;
  completionRate: number;
  questions: SurveyQuestionAnalytics[];
  responsesOverTime: {
    granularity: "day" | "week";
    points: Array<{ period: string; count: number }>;
  };
};

function analyzeQuestion(
  question: SurveyQuestion,
  completedResponses: SurveyResponse[]
): SurveyQuestionAnalytics {
  const values: SurveyAnswerValue[] = [];
  for (const response of completedResponses) {
    const answer = response.answers.find((candidate) => candidate.questionId === question.id);
    if (answer && isAnswered(answer.value)) {
      values.push(answer.value);
    }
  }

  const analytics: SurveyQuestionAnalytics = {
    questionId: question.id,
    questionTitle: question.title,
    questionType: question.type,
    totalResponses: values.length,
  };

  const scale = ratingScale(question);
  if (scale) {
    const numbers = values
      .map((value) => (typeof value === "number" ? value : Number(value)))
      .filter((value) => Number.isFinite(value));
    const counts = new Map<number, number>();
    for (let value = scale.min; value <= scale.max; value++) {
      counts.set(value, 0);
    }
    for (const value of numbers) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    analytics.ratingDistribution = [...counts.entries()]
      .sort(([a], [b]) => a - b)
      .map(([value, count]) => ({ value, count }));
    if (numbers.length > 0) {
      analytics.average = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
    }

    if (question.type === "nps") {
      const promoters = numbers.filter((value) => value >= 9).length;
      const detractors = numbers.filter((value) => value <= 6).length;
      const passives = numbers.length - promoters - detractors;
      analytics.nps = {
        score: numbers.length > 0 ? Math.round(((promoters - detractors) / numbers.length) * 100) : 0,
        promoters,
        passives,
        detractors,
        promoterShare: percent(promoters, numbers.length),
        passiveShare: percent(passives, numbers.length),
        detractorShare: percent(detractors, numbers.length),
      };
    }
    return analytics;
  }

  if (question.type === "dropdown" || question.type === "multiple_choice") {
    const defined = question.options?.choices ?? [];
    const counts = new Map<string, number>(defined.map((choice) => [choice, 0]));
    for (const value of values) {
      // A multi-select answer counts once for each option it selected.
      const selected = Array.isArray(value) ? value.map(String) : [String(value)];
      for (const choice of new Set(selected)) {
        counts.set(choice, (counts.get(choice) ?? 0) + 1);
      }
    }
    const definedSet = new Set(defined);
    // Values no longer among the options (renamed or removed) come after, most chosen first.
    const extra = [...counts.entries()]
      .filter(([choice]) => !definedSet.has(choice))
      .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b));
    analytics.choiceCounts = [
      ...defined.map((choice) => [choice, counts.get(choice) ?? 0] as const),
      ...extra,
    ].map(([choice, count]) => ({ choice, count, share: percent(count, values.length) }));
  }

  return analytics;
}

function buildResponsesOverTime(
  completedResponses: SurveyResponse[],
  fromTimestamp: number,
  toTimestamp: number
): SurveyAnalyticsResult["responsesOverTime"] {
  const spanDays = Math.floor((toTimestamp - fromTimestamp) / DAY_MS) + 1;
  const granularity: "day" | "week" = spanDays > MAX_DAILY_POINTS ? "week" : "day";

  const points: Array<{ period: string; count: number }> = [];
  const indexByPeriod = new Map<string, number>();
  const firstDay = Math.floor(fromTimestamp / DAY_MS) * DAY_MS;
  for (let day = firstDay; day <= toTimestamp; day += DAY_MS) {
    const period = getPeriodKey(day, granularity);
    if (!indexByPeriod.has(period)) {
      indexByPeriod.set(period, points.length);
      points.push({ period, count: 0 });
    }
  }

  for (const response of completedResponses) {
    const index = indexByPeriod.get(getPeriodKey(response.startedAt, granularity));
    if (index !== undefined) {
      points[index].count++;
    }
  }
  return { granularity, points };
}

export function computeSurveyAnalytics(params: {
  survey: Doc<"surveys">;
  impressions: SurveyImpression[];
  responses: SurveyResponse[];
  range: SurveyRange;
  partialSince: number | null;
  now: number;
}): SurveyAnalyticsResult {
  const { survey, impressions, responses, range, partialSince, now } = params;
  const shown = impressions.filter((impression) => impression.action === "shown").length;
  const started = impressions.filter((impression) => impression.action === "started").length;
  const dismissed = impressions.filter((impression) => impression.action === "dismissed").length;
  const completedResponses = responses.filter((response) => response.status === "completed");
  const completed = completedResponses.length;

  // The series starts at the period start, or at the first response for "all time".
  const earliestResponse = completedResponses.reduce(
    (earliest, response) => Math.min(earliest, response.startedAt),
    now
  );
  const seriesStart = Math.max(
    partialSince ?? 0,
    range.startDate > 0 ? range.startDate : earliestResponse
  );
  const seriesEnd = Math.min(range.endDate, now);

  return {
    surveyId: survey._id,
    partialSince,
    impressions: { shown, started, completed, dismissed },
    totalResponses: completed,
    responseRate: percent(completed, shown),
    completionRate: percent(completed, started),
    questions: survey.questions.map((question) => analyzeQuestion(question, completedResponses)),
    responsesOverTime: buildResponsesOverTime(completedResponses, seriesStart, seriesEnd),
  };
}

export type SurveyRespondent = {
  type: "visitor" | "user" | "anonymous";
  name: string | null;
  email: string | null;
};

/** Name and e-mail of each response's visitor or user, read once per person. */
export async function resolveRespondents(
  ctx: Ctx,
  responses: SurveyResponse[]
): Promise<Map<Id<"surveyResponses">, SurveyRespondent>> {
  const visitors = new Map<Id<"visitors">, Doc<"visitors"> | null>();
  const users = new Map<Id<"users">, Doc<"users"> | null>();
  for (const response of responses) {
    if (response.visitorId && !visitors.has(response.visitorId)) {
      visitors.set(response.visitorId, await ctx.db.get(response.visitorId));
    }
    if (!response.visitorId && response.userId && !users.has(response.userId)) {
      users.set(response.userId, await ctx.db.get(response.userId));
    }
  }

  const result = new Map<Id<"surveyResponses">, SurveyRespondent>();
  for (const response of responses) {
    const person = response.visitorId
      ? visitors.get(response.visitorId)
      : response.userId
        ? users.get(response.userId)
        : null;
    if (person && (person.name || person.email)) {
      result.set(response._id, {
        type: response.visitorId ? "visitor" : "user",
        name: person.name ?? null,
        email: person.email ?? null,
      });
    } else {
      result.set(response._id, { type: "anonymous", name: null, email: null });
    }
  }
  return result;
}
