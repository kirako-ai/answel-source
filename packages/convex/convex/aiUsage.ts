import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { authQuery } from "./lib/authWrappers";
import { getWorkspaceMembership } from "./permissions";
import { createError } from "./utils/errors";
import {
  AI_LOW_CREDIT_THRESHOLD,
  getAIUsage,
  recordAIResponse,
  type AIUsage,
} from "./billing/aiUsage";
import { getEffectiveWorkspaceAccess } from "./billing/access";

/** AI replies of the running period, for the AI settings. Any member can read it. */
export const getUsage = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<AIUsage> => {
    const membership = await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }
    return await getAIUsage(ctx, args.workspaceId);
  },
});

/**
 * Whether the AI agent may answer, checked before each generation. A read-only workspace
 * sends nothing on its behalf, the AI included (#112).
 */
export const getQuotaStatus = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<AIUsage & { readOnly: boolean }> => {
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    return { ...(await getAIUsage(ctx, args.workspaceId)), readOnly: access === "read_only" };
  },
});

/**
 * Count an AI reply sent to a visitor. The workspace admins are told by e-mail when 100
 * replies are left, then when none is left, with a link to buy a pack (#49).
 */
export const recordResponse = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<number> => {
    const responses = await recordAIResponse(ctx, args.workspaceId);
    const { available } = await getAIUsage(ctx, args.workspaceId);
    if (available === AI_LOW_CREDIT_THRESHOLD || available === 0) {
      await ctx.scheduler.runAfter(0, internal.billing.reminders.sendAIUsageAlert, {
        workspaceId: args.workspaceId,
        kind: available === 0 ? "exhausted" : "low",
      });
    }
    return responses;
  },
});
