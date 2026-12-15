import { v } from "convex/values";
import { query } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { isExplicitHumanRequest, isSensitiveTopic } from "../lib/humanRequest";
import {
  DEFAULT_AI_RESPONSES_PER_CONVERSATION_LIMIT,
  DEFAULT_GAPS_LIMIT,
  DEFAULT_REPORTING_SCAN_LIMIT,
  MAX_AI_RESPONSES_PER_CONVERSATION_LIMIT,
  MAX_GAPS_LIMIT,
  MAX_REPORTING_SCAN_LIMIT,
  clampLimit,
  getPeriodKey,
  requireReportingReadAccess,
} from "./helpers";

const NON_KNOWLEDGE_GAP_HANDOFF_REASONS = new Set([
  "customer requested human agent",
  "sensitive topic detected",
  "visitor clicked talk to human button",
  "ai response quota reached for this period",
  "workspace is read-only",
  "ai agent is disabled",
  "ai generation failed",
  "ai returned an empty response",
  "ai returned an empty response and retry failed",
]);

/**
 * Explicit human requests, sensitive topics (refunds, billing, legal…) and operational handoffs
 * are intentional escalations rather than missing help-center content (#400).
 */
export function isNonKnowledgeGapResponse(response: {
  handedOff: boolean;
  handoffReason?: string;
  query: string;
}): boolean {
  if (isExplicitHumanRequest(response.query) || isSensitiveTopic(response.query)) {
    return true;
  }
  const normalizedReason = response.handoffReason?.trim().toLowerCase();
  return Boolean(normalizedReason && NON_KNOWLEDGE_GAP_HANDOFF_REASONS.has(normalizedReason));
}

const FIRST_HUMAN_MESSAGE_SCAN_LIMIT = 50;

export const getAiAgentMetrics = query({
  args: {
    workspaceId: v.id("workspaces"),
    startDate: v.number(),
    endDate: v.number(),
    granularity: v.optional(v.union(v.literal("day"), v.literal("week"), v.literal("month"))),
    conversationScanLimit: v.optional(v.number()),
    responsesPerConversationLimit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireReportingReadAccess(ctx, args.workspaceId);
    const granularity = args.granularity ?? "day";
    const conversationScanLimit = clampLimit(
      args.conversationScanLimit,
      DEFAULT_REPORTING_SCAN_LIMIT,
      MAX_REPORTING_SCAN_LIMIT
    );
    const responsesPerConversationLimit = clampLimit(
      args.responsesPerConversationLimit,
      DEFAULT_AI_RESPONSES_PER_CONVERSATION_LIMIT,
      MAX_AI_RESPONSES_PER_CONVERSATION_LIMIT
    );

    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(conversationScanLimit);
    const conversationsTruncated = conversations.length >= conversationScanLimit;
    let responsesTruncated = false;

    const allResponses: Array<{
      _id: Id<"aiResponses">;
      conversationId: Id<"conversations">;
      confidence: number;
      feedback?: "helpful" | "not_helpful";
      handedOff: boolean;
      generationTimeMs: number;
      tokensUsed?: number;
      createdAt: number;
    }> = [];

    for (const conversation of conversations) {
      const responses = await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .order("desc")
        .take(responsesPerConversationLimit);
      if (responses.length >= responsesPerConversationLimit) {
        responsesTruncated = true;
      }
      allResponses.push(...responses);
    }

    const filtered = allResponses.filter(
      (response) => response.createdAt >= args.startDate && response.createdAt <= args.endDate
    );

    if (filtered.length === 0) {
      return {
        totalResponses: 0,
        aiReplies: 0,
        totalAttempts: 0,
        resolvedByAI: 0,
        handedOff: 0,
        resolutionRate: 0,
        handoffRate: 0,
        avgResponseTimeMs: 0,
        avgConfidence: 0,
        satisfactionRate: 0,
        totalTokensUsed: 0,
        trendByPeriod: [],
        truncated: conversationsTruncated || responsesTruncated,
      };
    }

    const totalAttempts = filtered.length;
    const handedOff = filtered.filter((response) => response.handedOff).length;
    // Real AI replies sent to visitors (counted toward workspace quota); handoffs are separate (#400)
    const answers = filtered.filter((response) => !response.handedOff);
    const aiReplies = answers.length;
    const resolvedByAI = aiReplies;
    const totalResponses = totalAttempts;
    // Satisfaction counts the answers of the AI, not the handoff messages (#304)
    const helpfulFeedback = answers.filter((response) => response.feedback === "helpful").length;
    const notHelpfulFeedback = answers.filter((response) => response.feedback === "not_helpful").length;
    const totalFeedback = helpfulFeedback + notHelpfulFeedback;

    const timingSource = answers.length > 0 ? answers : filtered;
    const avgResponseTime =
      timingSource.reduce((sum, response) => sum + response.generationTimeMs, 0) /
      timingSource.length;
    const avgConfidence =
      timingSource.reduce((sum, response) => sum + response.confidence, 0) / timingSource.length;
    const totalTokensUsed =
      filtered.reduce((sum, response) => sum + (response.tokensUsed ?? 0), 0);

    const byPeriod: Record<
      string,
      { total: number; aiReplies: number; handedOff: number; helpful: number; feedbackCount: number }
    > = {};
    for (const response of filtered) {
      const key = getPeriodKey(response.createdAt, granularity);
      if (!byPeriod[key]) {
        byPeriod[key] = { total: 0, aiReplies: 0, handedOff: 0, helpful: 0, feedbackCount: 0 };
      }
      byPeriod[key].total++;
      if (response.handedOff) {
        byPeriod[key].handedOff++;
      } else {
        byPeriod[key].aiReplies++;
      }
      if (response.feedback && !response.handedOff) {
        byPeriod[key].feedbackCount++;
        if (response.feedback === "helpful") {
          byPeriod[key].helpful++;
        }
      }
    }

    const trendByPeriod = Object.entries(byPeriod)
      .map(([period, data]) => ({
        period,
        totalResponses: data.total,
        aiReplies: data.aiReplies,
        handedOff: data.handedOff,
        resolutionRate: data.total > 0 ? data.aiReplies / data.total : 0,
        satisfactionRate: data.feedbackCount > 0 ? data.helpful / data.feedbackCount : 0,
      }))
      .sort((a, b) => a.period.localeCompare(b.period));

    return {
      totalResponses,
      aiReplies,
      totalAttempts,
      resolvedByAI,
      handedOff,
      resolutionRate: totalAttempts > 0 ? aiReplies / totalAttempts : 0,
      handoffRate: totalAttempts > 0 ? handedOff / totalAttempts : 0,
      avgResponseTimeMs: avgResponseTime,
      avgConfidence,
      satisfactionRate: totalFeedback > 0 ? helpfulFeedback / totalFeedback : 0,
      totalTokensUsed,
      trendByPeriod,
      truncated: conversationsTruncated || responsesTruncated,
    };
  },
});

export const getAiVsHumanComparison = query({
  args: {
    workspaceId: v.id("workspaces"),
    startDate: v.number(),
    endDate: v.number(),
    conversationScanLimit: v.optional(v.number()),
    csatScanLimit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireReportingReadAccess(ctx, args.workspaceId);
    const conversationScanLimit = clampLimit(
      args.conversationScanLimit,
      DEFAULT_REPORTING_SCAN_LIMIT,
      MAX_REPORTING_SCAN_LIMIT
    );
    const csatScanLimit = clampLimit(
      args.csatScanLimit,
      DEFAULT_REPORTING_SCAN_LIMIT,
      MAX_REPORTING_SCAN_LIMIT
    );

    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(conversationScanLimit);
    const conversationsTruncated = conversations.length >= conversationScanLimit;

    const filtered = conversations.filter(
      (conversation) => conversation.createdAt >= args.startDate && conversation.createdAt <= args.endDate
    );

    const aiAnsweredByConversation: Record<string, boolean> = {};
    // How long the AI takes to answer: the generation time of its real replies, as on the AI
    // metrics card. `firstResponseAt` is set by the team, never by the AI (#305, #400).
    const aiGenerationTimes: number[] = [];
    for (const conversation of filtered) {
      const responses = await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(DEFAULT_AI_RESPONSES_PER_CONVERSATION_LIMIT);
      const realReplies = responses.filter((response) => !response.handedOff);
      aiAnsweredByConversation[conversation._id] = realReplies.length > 0;
      aiGenerationTimes.push(...realReplies.map((response) => response.generationTimeMs));
    }

    const aiHandled = filtered.filter((conversation) => aiAnsweredByConversation[conversation._id]);
    const humanHandled = filtered.filter(
      (conversation) => !aiAnsweredByConversation[conversation._id]
    );

    // Resolve the true first human reply time for each team-handled conversation (#400):
    // use `firstResponseAt` when present, falling back to the earliest agent/user message so
    // conversations created before `firstResponseAt` was recorded still report real timings.
    const humanResponseTimes: number[] = [];
    for (const conversation of humanHandled) {
      let firstHumanResponseAt = conversation.firstResponseAt;
      if (firstHumanResponseAt === undefined) {
        const messages = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .order("asc")
          .take(FIRST_HUMAN_MESSAGE_SCAN_LIMIT);
        const firstAgentMessage = messages.find(
          (message) => message.senderType === "agent" || message.senderType === "user"
        );
        if (firstAgentMessage) {
          firstHumanResponseAt = firstAgentMessage.createdAt;
        }
      }
      if (firstHumanResponseAt !== undefined) {
        humanResponseTimes.push(Math.max(0, firstHumanResponseAt - conversation.createdAt));
      }
    }

    const avgAiResponseTime =
      aiGenerationTimes.length > 0
        ? aiGenerationTimes.reduce((a, b) => a + b, 0) / aiGenerationTimes.length
        : 0;
    const avgHumanResponseTime =
      humanResponseTimes.length > 0
        ? humanResponseTimes.reduce((a, b) => a + b, 0) / humanResponseTimes.length
        : 0;

    const aiConversationIds = new Set(aiHandled.map((conversation) => conversation._id));
    const humanConversationIds = new Set(humanHandled.map((conversation) => conversation._id));

    const csatResponses = await ctx.db
      .query("csatResponses")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(csatScanLimit);
    const csatTruncated = csatResponses.length >= csatScanLimit;

    const aiCsat = csatResponses.filter((response) => aiConversationIds.has(response.conversationId));
    const humanCsat = csatResponses.filter((response) => humanConversationIds.has(response.conversationId));

    const avgAiCsat = aiCsat.length > 0 ? aiCsat.reduce((a, response) => a + response.rating, 0) / aiCsat.length : 0;
    const avgHumanCsat =
      humanCsat.length > 0 ? humanCsat.reduce((a, response) => a + response.rating, 0) / humanCsat.length : 0;

    return {
      ai: {
        conversationCount: aiHandled.length,
        respondedConversationCount: aiHandled.length,
        avgResponseTimeMs: avgAiResponseTime,
        avgCsatRating: avgAiCsat,
        csatResponseCount: aiCsat.length,
      },
      human: {
        conversationCount: humanHandled.length,
        respondedConversationCount: humanResponseTimes.length,
        avgResponseTimeMs: avgHumanResponseTime,
        avgCsatRating: avgHumanCsat,
        csatResponseCount: humanCsat.length,
      },
      truncated: conversationsTruncated || csatTruncated,
    };
  },
});

export const getKnowledgeGaps = query({
  args: {
    workspaceId: v.id("workspaces"),
    startDate: v.number(),
    endDate: v.number(),
    limit: v.optional(v.number()),
    conversationScanLimit: v.optional(v.number()),
    responsesPerConversationLimit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireReportingReadAccess(ctx, args.workspaceId);
    const limit = clampLimit(args.limit, DEFAULT_GAPS_LIMIT, MAX_GAPS_LIMIT);
    const conversationScanLimit = clampLimit(
      args.conversationScanLimit,
      DEFAULT_REPORTING_SCAN_LIMIT,
      MAX_REPORTING_SCAN_LIMIT
    );
    const responsesPerConversationLimit = clampLimit(
      args.responsesPerConversationLimit,
      DEFAULT_AI_RESPONSES_PER_CONVERSATION_LIMIT,
      MAX_AI_RESPONSES_PER_CONVERSATION_LIMIT
    );

    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(conversationScanLimit);

    const queryMap: Record<string, { confidence: number; count: number }> = {};

    for (const conversation of conversations) {
      const responses = await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .order("desc")
        .take(responsesPerConversationLimit);

      for (const response of responses) {
        if (
          response.createdAt >= args.startDate &&
          response.createdAt <= args.endDate &&
          !isNonKnowledgeGapResponse(response) &&
          (response.handedOff || response.confidence < 0.5 || response.feedback === "not_helpful")
        ) {
          const normalizedQuery = response.query.toLowerCase().trim();
          if (!queryMap[normalizedQuery]) {
            queryMap[normalizedQuery] = { confidence: response.confidence, count: 0 };
          }
          queryMap[normalizedQuery].count++;
          queryMap[normalizedQuery].confidence = Math.min(
            queryMap[normalizedQuery].confidence,
            response.confidence
          );
        }
      }
    }

    return Object.entries(queryMap)
      .map(([queryText, data]) => ({ query: queryText, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  },
});
