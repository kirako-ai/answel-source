import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getAuthenticatedUserFromSession } from "../auth";
import { hasPermission } from "../permissions";
import { resolveVisitorFromSession } from "../widgetSessions";
import { evaluateRule } from "../audienceRules";
import { requireSurveyManagePermission } from "./helpers";
import { createError } from "../utils/errors";
import {
  computeSurveyAnalytics,
  loadSurveyAnalyticsRows,
  resolveSurveyRange,
  type SurveyAnalyticsResult,
} from "./analytics";

export const recordImpression = mutation({
  args: {
    surveyId: v.id("surveys"),
    visitorId: v.optional(v.id("visitors")),
    sessionId: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    action: v.union(
      v.literal("shown"),
      v.literal("started"),
      v.literal("completed"),
      v.literal("dismissed")
    ),
  },
  handler: async (ctx, args) => {
    const survey = (await ctx.db.get(args.surveyId)) as Doc<"surveys"> | null;
    if (!survey) {
      throw createError("NOT_FOUND", "Survey not found");
    }

    const resolved = await resolveVisitorFromSession(ctx, {
      sessionToken: args.sessionToken,
      workspaceId: survey.workspaceId,
    });
    if (args.visitorId && resolved.visitorId !== args.visitorId) {
      throw createError("PERMISSION_DENIED", "Not authorized to record survey impression");
    }

    const impressionId = await ctx.db.insert("surveyImpressions", {
      surveyId: args.surveyId,
      visitorId: resolved.visitorId,
      sessionId: args.sessionId,
      action: args.action,
      createdAt: Date.now(),
    });

    return impressionId;
  },
});

export const getActiveSurveys = query({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authUser = await getAuthenticatedUserFromSession(ctx);
    let authorizedVisitorId: Id<"visitors"> | undefined = undefined;

    if (authUser) {
      const canManage = await hasPermission(
        ctx,
        authUser._id,
        args.workspaceId,
        "settings.workspace"
      );
      if (!canManage) {
        return [];
      }
    } else {
      try {
        const resolved = await resolveVisitorFromSession(ctx, {
          sessionToken: args.sessionToken,
          workspaceId: args.workspaceId,
        });
        if (args.visitorId && resolved.visitorId !== args.visitorId) {
          return [];
        }
        authorizedVisitorId = resolved.visitorId;
      } catch {
        return [];
      }
    }

    const now = Date.now();

    const activeSurveys = await ctx.db
      .query("surveys")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "active")
      )
      .collect();

    const scheduledSurveys = activeSurveys.filter((survey) => {
      if (!survey.scheduling) {
        return true;
      }
      const { startDate, endDate } = survey.scheduling;
      if (startDate && now < startDate) {
        return false;
      }
      if (endDate && now > endDate) {
        return false;
      }
      return true;
    });

    if (!authorizedVisitorId) {
      return scheduledSurveys;
    }
    const visitorId = authorizedVisitorId;

    const completedResponses = await ctx.db
      .query("surveyResponses")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .collect();

    const completedSurveyIds = new Set(
      completedResponses
        .filter((response) => response.status === "completed")
        .map((response) => response.surveyId.toString())
    );

    const impressions = await ctx.db
      .query("surveyImpressions")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .collect();

    const shownSurveyIds = new Set(
      impressions
        .filter((impression) => impression.action === "shown")
        .map((impression) => impression.surveyId.toString())
    );

    const visitor = await ctx.db.get(visitorId);
    if (!visitor || visitor.workspaceId !== args.workspaceId) {
      return [];
    }

    const eligibleSurveys: Doc<"surveys">[] = [];
    for (const survey of scheduledSurveys) {
      const surveyIdStr = survey._id.toString();

      if (completedSurveyIds.has(surveyIdStr)) {
        continue;
      }

      if (survey.frequency === "once" && shownSurveyIds.has(surveyIdStr)) {
        continue;
      }

      if (!(await evaluateRule(ctx, survey.audienceRules, visitor))) {
        continue;
      }

      eligibleSurveys.push(survey);
    }

    return eligibleSurveys;
  },
});

export const getAnalytics = query({
  args: {
    surveyId: v.id("surveys"),
    // Start and end of the period (epoch ms). Omitted start: all time.
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<SurveyAnalyticsResult> => {
    const survey = (await ctx.db.get(args.surveyId)) as Doc<"surveys"> | null;
    if (!survey) {
      throw createError("NOT_FOUND", "Survey not found");
    }
    await requireSurveyManagePermission(ctx, survey.workspaceId);

    const range = resolveSurveyRange(args.startDate, args.endDate);
    const { impressions, responses, partialSince } = await loadSurveyAnalyticsRows(
      ctx,
      args.surveyId,
      range
    );

    return computeSurveyAnalytics({
      survey,
      impressions,
      responses,
      range,
      partialSince,
      now: Date.now(),
    });
  },
});
