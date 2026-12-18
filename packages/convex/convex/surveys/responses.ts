import { v } from "convex/values";
import { paginationOptsValidator, type PaginationResult } from "convex/server";
import { mutation, query, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getAuthenticatedUserFromSession } from "../auth";
import { requirePermission } from "../permissions";
import { resolveVisitorFromSession } from "../widgetSessions";
import { logAudit } from "../auditLogs";
import {
  canManageSurveys,
  escapeCsvCell,
  serializeAnswerValue,
  storeAnswersAsAttributes,
} from "./helpers";
import { createError } from "../utils/errors";
import { emitSurveyResponseCompleted } from "../webhooks/emit";
import {
  EXPORT_RESPONSE_CAP,
  isAnswered,
  readRecentResponses,
  resolveRespondents,
  resolveSurveyRange,
  type SurveyAnswerValue,
  type SurveyRespondent,
} from "./analytics";

type AttemptImpressions = {
  startedAt?: number;
  shownAt?: number;
};

/**
 * Finds the current attempt's `started` and `shown` timestamps for a visitor and survey.
 * Impressions up to and including the latest `completed` or `dismissed` event belong to
 * earlier attempts and are ignored.
 */
async function findCurrentAttemptImpressions(
  ctx: MutationCtx,
  visitorId: Id<"visitors">,
  surveyId: Id<"surveys">,
  now: number
): Promise<AttemptImpressions> {
  const impressions = await ctx.db
    .query("surveyImpressions")
    .withIndex("by_visitor_survey", (q) => q.eq("visitorId", visitorId).eq("surveyId", surveyId))
    .collect();

  const ordered = impressions
    .filter((impression) => impression.createdAt <= now)
    .sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime);

  let attemptStartIndex = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].action === "completed" || ordered[i].action === "dismissed") {
      attemptStartIndex = i + 1;
      break;
    }
  }

  const currentAttempt = ordered.slice(attemptStartIndex);
  let latestShownIndex = -1;
  let latestStartedIndex = -1;
  for (let i = 0; i < currentAttempt.length; i++) {
    if (currentAttempt[i].action === "shown") {
      latestShownIndex = i;
    } else if (currentAttempt[i].action === "started") {
      latestStartedIndex = i;
    }
  }

  const shownAt = latestShownIndex >= 0 ? currentAttempt[latestShownIndex].createdAt : undefined;
  // Ignore a stale "started" impression that predates a newer "shown" impression (e.g. reopened survey).
  const startedAt =
    latestStartedIndex >= 0 && latestStartedIndex >= latestShownIndex
      ? currentAttempt[latestStartedIndex].createdAt
      : undefined;

  return { startedAt, shownAt };
}

function sanitizeClientStartedAt(
  startedAt: number | undefined,
  surveyCreatedAt: number,
  now: number
): number | undefined {
  if (startedAt === undefined || !Number.isFinite(startedAt)) {
    return undefined;
  }
  const normalized = Math.floor(startedAt);
  if (normalized < surveyCreatedAt || normalized > now) {
    return undefined;
  }
  return normalized;
}

/**
 * Resolves when a new survey response started:
 * 1. Current attempt's server-side "started" impression (first interaction, immune to client clock skew).
 * 2. Caller-provided `startedAt` if finite and within `[survey.createdAt, now]`.
 * 3. Current attempt's server-side "shown" impression (e.g. optional-only survey submitted directly).
 * 4. Submission time (`now`) when none of the above are available.
 */
async function resolveResponseStartedAt(
  ctx: MutationCtx,
  params: {
    authorizedVisitorId: Id<"visitors"> | undefined;
    surveyId: Id<"surveys">;
    surveyCreatedAt: number;
    clientStartedAt: number | undefined;
    now: number;
  }
): Promise<number> {
  const { authorizedVisitorId, surveyId, surveyCreatedAt, clientStartedAt, now } = params;

  const impressions = authorizedVisitorId
    ? await findCurrentAttemptImpressions(ctx, authorizedVisitorId, surveyId, now)
    : {};

  if (impressions.startedAt !== undefined) {
    return impressions.startedAt;
  }

  const validClientStartedAt = sanitizeClientStartedAt(clientStartedAt, surveyCreatedAt, now);
  if (validClientStartedAt !== undefined) {
    return validClientStartedAt;
  }

  if (impressions.shownAt !== undefined) {
    return impressions.shownAt;
  }

  return now;
}

export const submitResponse = mutation({
  args: {
    surveyId: v.id("surveys"),
    visitorId: v.optional(v.id("visitors")),
    userId: v.optional(v.id("users")),
    sessionId: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    answers: v.array(
      v.object({
        questionId: v.string(),
        value: v.union(
          v.string(),
          v.number(),
          v.boolean(),
          v.null(),
          v.array(v.string()),
          v.array(v.number())
        ),
      })
    ),
    isComplete: v.boolean(),
    startedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const survey = (await ctx.db.get(args.surveyId)) as Doc<"surveys"> | null;
    if (!survey) {
      throw createError("NOT_FOUND", "Survey not found");
    }

    const authUser = await getAuthenticatedUserFromSession(ctx);
    let authorizedVisitorId: Id<"visitors"> | undefined = undefined;

    if (authUser) {
      await requirePermission(ctx, authUser._id, survey.workspaceId, "settings.workspace");
      if (args.userId && args.userId !== authUser._id) {
        throw createError("PERMISSION_DENIED", "Cannot submit survey response on behalf of another user");
      }
    } else {
      const resolved = await resolveVisitorFromSession(ctx, {
        sessionToken: args.sessionToken,
        workspaceId: survey.workspaceId,
      });
      if (args.visitorId && resolved.visitorId !== args.visitorId) {
        throw createError("PERMISSION_DENIED", "Not authorized to submit survey response");
      }
      if (args.userId) {
        throw createError("CONFLICT", "Cannot submit visitor response with userId");
      }
      authorizedVisitorId = resolved.visitorId;
    }

    const now = Date.now();

    let existingResponse: Doc<"surveyResponses"> | undefined = undefined;
    if (authorizedVisitorId) {
      const responses = await ctx.db
        .query("surveyResponses")
        .withIndex("by_visitor_survey", (q) =>
          q.eq("visitorId", authorizedVisitorId).eq("surveyId", args.surveyId)
        )
        .collect();
      existingResponse = responses.find((response) => response.status === "partial");
    }

    if (existingResponse) {
      await ctx.db.patch(existingResponse._id, {
        answers: args.answers,
        status: args.isComplete ? "completed" : "partial",
        completedAt: args.isComplete ? now : undefined,
      });

      if (args.isComplete && authorizedVisitorId) {
        await storeAnswersAsAttributes(ctx, survey, args.answers, authorizedVisitorId);
      }
      if (args.isComplete) {
        await emitSurveyResponseCompleted(ctx, existingResponse._id);
      }

      return existingResponse._id;
    }

    const startedAt = await resolveResponseStartedAt(ctx, {
      authorizedVisitorId,
      surveyId: args.surveyId,
      surveyCreatedAt: survey.createdAt,
      clientStartedAt: args.startedAt,
      now,
    });

    const responseId = await ctx.db.insert("surveyResponses", {
      surveyId: args.surveyId,
      workspaceId: survey.workspaceId,
      visitorId: authorizedVisitorId,
      userId: args.userId,
      sessionId: args.sessionId,
      answers: args.answers,
      status: args.isComplete ? "completed" : "partial",
      startedAt,
      completedAt: args.isComplete ? now : undefined,
    });

    if (args.isComplete && authorizedVisitorId) {
      await storeAnswersAsAttributes(ctx, survey, args.answers, authorizedVisitorId);
    }
    if (args.isComplete) {
      await emitSurveyResponseCompleted(ctx, responseId);
    }

    return responseId;
  },
});

export type SurveyResponseListItem = {
  _id: Id<"surveyResponses">;
  status: "partial" | "completed";
  startedAt: number;
  completedAt: number | null;
  respondent: SurveyRespondent;
  answers: Array<{ questionId: string; value: SurveyAnswerValue }>;
};

export const listResponses = query({
  args: {
    surveyId: v.id("surveys"),
    paginationOpts: paginationOptsValidator,
    // Start and end of the period (epoch ms). Omitted start: all time.
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    // Only the responses that answered this question (text answers list).
    questionId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<PaginationResult<SurveyResponseListItem>> => {
    const survey = (await ctx.db.get(args.surveyId)) as Doc<"surveys"> | null;
    if (!survey) {
      throw createError("NOT_FOUND", "Survey not found");
    }
    const canManage = await canManageSurveys(ctx, survey.workspaceId);
    if (!canManage) {
      return { page: [], isDone: true, continueCursor: "" };
    }

    const range = resolveSurveyRange(args.startDate, args.endDate);
    const result = await ctx.db
      .query("surveyResponses")
      .withIndex("by_survey_started_at", (q) =>
        q
          .eq("surveyId", args.surveyId)
          .gte("startedAt", range.startDate)
          .lte("startedAt", range.endDate)
      )
      .order("desc")
      .paginate(args.paginationOpts);

    // A filtered page can hold fewer items than asked: the next page continues the scan.
    const rows = args.questionId
      ? result.page.filter((response) =>
          response.answers.some(
            (answer) => answer.questionId === args.questionId && isAnswered(answer.value)
          )
        )
      : result.page;
    const respondents = await resolveRespondents(ctx, rows);

    return {
      ...result,
      page: rows.map((response) => ({
        _id: response._id,
        status: response.status,
        startedAt: response.startedAt,
        completedAt: response.completedAt ?? null,
        respondent: respondents.get(response._id) ?? {
          type: "anonymous",
          name: null,
          email: null,
        },
        answers: response.answers,
      })),
    };
  },
});

/** Question titles as CSV headers, numbered when two questions share a title. */
function questionHeaders(questions: Array<{ title: string }>): string[] {
  const seen = new Map<string, number>();
  return questions.map((question) => {
    const title = question.title.trim() || "Untitled question";
    const count = (seen.get(title) ?? 0) + 1;
    seen.set(title, count);
    return count === 1 ? title : `${title} (${count})`;
  });
}

function toIsoDate(timestamp: number | undefined): string {
  return timestamp === undefined ? "" : new Date(timestamp).toISOString();
}

export const exportResponsesCsv = mutation({
  args: {
    surveyId: v.id("surveys"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const survey = (await ctx.db.get(args.surveyId)) as Doc<"surveys"> | null;
    if (!survey) {
      throw createError("NOT_FOUND", "Survey not found");
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, survey.workspaceId, "data.export");

    const range = resolveSurveyRange(args.startDate, args.endDate);
    const { rows: newestFirst, capped: truncated } = await readRecentResponses(
      ctx,
      args.surveyId,
      range,
      EXPORT_RESPONSE_CAP
    );
    const responses = [...newestFirst].reverse();
    const respondents = await resolveRespondents(ctx, responses);

    const headers = [
      "Response ID",
      "Status",
      "Started at",
      "Completed at",
      "Respondent name",
      "Respondent email",
      "Visitor ID",
      "User ID",
      ...questionHeaders(survey.questions),
    ];

    const rows = responses.map((response) => {
      const answerByQuestion = new Map(
        response.answers.map((answer) => [answer.questionId, serializeAnswerValue(answer.value)])
      );
      const respondent = respondents.get(response._id);

      const values = [
        response._id,
        response.status,
        toIsoDate(response.startedAt),
        toIsoDate(response.completedAt),
        respondent?.name ?? "",
        respondent?.email ?? "",
        response.visitorId ?? "",
        response.userId ?? "",
        ...survey.questions.map((question) => answerByQuestion.get(question.id) ?? ""),
      ];
      return values.map((value) => escapeCsvCell(String(value))).join(",");
    });

    const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");

    await logAudit(ctx, {
      workspaceId: survey.workspaceId,
      actorType: "user",
      actorId: user._id,
      action: "data.exported",
      resourceType: "surveys",
      resourceId: args.surveyId,
      metadata: {
        format: "csv",
        responseCount: responses.length,
        truncated,
        ...(args.startDate != null && { startDate: args.startDate }),
        ...(args.endDate != null && { endDate: args.endDate }),
      },
    });

    return {
      fileName: `survey-${args.surveyId}-responses.csv`,
      count: responses.length,
      truncated,
      maxRows: EXPORT_RESPONSE_CAP,
      csv,
    };
  },
});
