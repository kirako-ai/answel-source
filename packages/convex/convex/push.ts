import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  GET_CONVERSATION_REF,
  GET_ELIGIBLE_VISITORS_REF,
  GET_TOKENS_FOR_VISITOR_REF,
  GET_TOKENS_FOR_VISITORS_REF,
  GET_TOKENS_FOR_WORKSPACE_REF,
  RECORD_PUSH_TOKEN_DELIVERY_FAILURE_REF,
  RECORD_VISITOR_PUSH_TOKEN_DELIVERY_FAILURE_REF,
  RESOLVE_TOKEN_METADATA_REF,
  SEND_ADMIN_APP_PUSH_REF,
  SEND_NATIVE_PUSH_REF,
  SEND_PUSH_REF,
  getShallowRunAction,
  getShallowRunMutation,
  getShallowRunQuery,
} from "./push/functionRefs";
import {
  isExpoPushToken,
  resolveStoredTokenProvider,
  type ApnsEnvironment,
  type PushProvider,
} from "./lib/pushProviders";
import { jsonRecordValidator, jsonValueValidator } from "./validators";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_REMOVE_TOKEN_ERRORS = new Set([
  "DeviceNotRegistered",
  "InvalidRegistration",
  "InvalidPushToken",
]);

interface ExpoPushMessage {
  to: string;
  title?: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  badge?: number;
  channelId?: string;
  priority?: "default" | "normal" | "high";
  ttl?: number;
}

interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

interface ExpoPushReceipt {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

// Resolve stored provider and APNs environment metadata for push tokens (#311)
export const resolveTokenMetadata = internalQuery({
  args: {
    tokens: v.array(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
  },
  handler: async (
    ctx,
    args
  ): Promise<
    Array<{
      token: string;
      provider: PushProvider | null;
      apnsEnvironment?: ApnsEnvironment;
      workspaceId?: Id<"workspaces">;
      adminApp?: boolean;
    }>
  > => {
    const resolved: Array<{
      token: string;
      provider: PushProvider | null;
      apnsEnvironment?: ApnsEnvironment;
      workspaceId?: Id<"workspaces">;
      adminApp?: boolean;
    }> = [];

    for (const token of args.tokens) {
      const visitorToken = await ctx.db
        .query("visitorPushTokens")
        .withIndex("by_token", (q) => q.eq("token", token))
        .first();
      if (visitorToken) {
        if (args.workspaceId && visitorToken.workspaceId !== args.workspaceId) {
          resolved.push({ token, provider: null });
          continue;
        }
        const provider = resolveStoredTokenProvider(visitorToken);
        resolved.push({
          token,
          provider,
          ...(provider === "apns" && visitorToken.apnsEnvironment
            ? { apnsEnvironment: visitorToken.apnsEnvironment }
            : {}),
          workspaceId: visitorToken.workspaceId,
        });
        continue;
      }

      const userToken = await ctx.db
        .query("pushTokens")
        .withIndex("by_token", (q) => q.eq("token", token))
        .first();
      if (userToken) {
        // Tokens of answel's own admin app: sent with answel's credentials, not the workspace's.
        const provider = resolveStoredTokenProvider(userToken);
        resolved.push({
          token,
          provider,
          adminApp: true,
          ...(provider === "apns" && userToken.apnsEnvironment
            ? { apnsEnvironment: userToken.apnsEnvironment }
            : {}),
        });
        continue;
      }

      if (isExpoPushToken(token)) {
        resolved.push({
          token,
          provider: "expo",
          ...(args.workspaceId ? { workspaceId: args.workspaceId } : {}),
        });
        continue;
      }

      resolved.push({ token, provider: null });
    }

    return resolved;
  },
});

type InternalFailureTicket = {
  status: "ok" | "error";
  id?: string;
  error?: string;
  errorCode?: string;
  token: string;
  removeToken?: boolean;
  recordFailure?: boolean;
};

// 5.1: Send push notifications via Expo Push API, FCM HTTP v1, and APNs HTTP/2 (#311)
export const sendPush = internalAction({
  args: {
    tokens: v.array(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
    title: v.optional(v.string()),
    body: v.string(),
    data: v.optional(jsonRecordValidator),
    badge: v.optional(v.number()),
    sound: v.optional(v.boolean()),
    priority: v.optional(v.union(v.literal("default"), v.literal("normal"), v.literal("high"))),
  },
  handler: async (ctx, args) => {
    if (args.tokens.length === 0) {
      return { success: true, sent: 0, failed: 0, skipped: 0, tickets: [] };
    }

    const runQuery = getShallowRunQuery(ctx);
    const runAction = getShallowRunAction(ctx);
    const runMutation = getShallowRunMutation(ctx);

    const resolvedTargets = await runQuery(RESOLVE_TOKEN_METADATA_REF, {
      tokens: args.tokens,
      ...(args.workspaceId ? { workspaceId: args.workspaceId } : {}),
    });

    const expoTokens: string[] = [];
    const adminAppTargets: Array<{
      token: string;
      provider: "fcm" | "apns";
      apnsEnvironment?: ApnsEnvironment;
    }> = [];
    let legacyAdminAppExpoTokens = 0;
    const nativeByWorkspace = new Map<
      Id<"workspaces">,
      Array<{ token: string; provider: "fcm" | "apns"; apnsEnvironment?: ApnsEnvironment }>
    >();
    let skipped = 0;

    for (const target of resolvedTargets) {
      if (target.adminApp) {
        if (target.provider === "fcm" || target.provider === "apns") {
          adminAppTargets.push({
            token: target.token,
            provider: target.provider,
            ...(target.apnsEnvironment ? { apnsEnvironment: target.apnsEnvironment } : {}),
          });
        } else {
          // The admin app no longer uses Expo's push service: legacy Expo tokens are skipped.
          legacyAdminAppExpoTokens += 1;
          skipped += 1;
        }
        continue;
      }
      if (target.provider === "expo") {
        expoTokens.push(target.token);
      } else if (target.provider === "fcm" || target.provider === "apns") {
        const targetWorkspaceId = target.workspaceId ?? args.workspaceId;
        if (!targetWorkspaceId) {
          skipped += 1;
          continue;
        }
        const existingGroup = nativeByWorkspace.get(targetWorkspaceId) ?? [];
        existingGroup.push({
          token: target.token,
          provider: target.provider,
          ...(target.apnsEnvironment ? { apnsEnvironment: target.apnsEnvironment } : {}),
        });
        nativeByWorkspace.set(targetWorkspaceId, existingGroup);
      } else {
        skipped += 1;
      }
    }

    if (legacyAdminAppExpoTokens > 0) {
      console.warn(
        `[Push] Skipped ${legacyAdminAppExpoTokens} legacy Expo token(s) of the admin app; it now registers native FCM/APNs tokens`
      );
    }

    const allTickets: InternalFailureTicket[] = [];
    let transportError: string | undefined;

    if (expoTokens.length > 0) {
      const messages: ExpoPushMessage[] = expoTokens.map((token) => ({
        to: token,
        title: args.title,
        body: args.body,
        data: args.data,
        sound: args.sound !== false ? "default" : null,
        badge: args.badge,
        priority: args.priority || "high",
      }));

      try {
        const response = await fetch(EXPO_PUSH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(messages),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error("[Push] Expo API error:", errorText);
          transportError = errorText;
        } else {
          const result = await response.json();
          const tickets: ExpoPushTicket[] = result.data || [];
          const mappedTickets: InternalFailureTicket[] = tickets.map((ticket, index) => {
            const errorCode = ticket.details?.error;
            const error =
              ticket.status === "error"
                ? errorCode
                  ? `${errorCode}${ticket.message ? `: ${ticket.message}` : ""}`
                  : (ticket.message ?? "Unknown error")
                : undefined;
            const removeToken =
              ticket.status === "error"
                ? errorCode
                  ? EXPO_REMOVE_TOKEN_ERRORS.has(errorCode)
                  : EXPO_REMOVE_TOKEN_ERRORS.has((error ?? "").split(":")[0] ?? "")
                : false;
            return {
              status: ticket.status,
              id: ticket.id,
              error,
              errorCode,
              token: expoTokens[index],
              removeToken,
              recordFailure: true,
            };
          });
          allTickets.push(...mappedTickets);
        }
      } catch (error) {
        console.error("[Push] Failed to send push notifications:", error);
        transportError = String(error);
      }
    }

    for (const [workspaceId, targets] of nativeByWorkspace.entries()) {
      try {
        const nativeResult = await runAction(SEND_NATIVE_PUSH_REF, {
          workspaceId,
          targets,
          title: args.title,
          body: args.body,
          data: args.data,
          badge: args.badge,
          sound: args.sound,
          priority: args.priority,
        });
        allTickets.push(...nativeResult.tickets);
      } catch (error) {
        console.error("[Push] Failed to send native push notifications:", error);
        const errorMessage = String(error);
        for (const target of targets) {
          allTickets.push({
            status: "error",
            errorCode: "NativePushError",
            error: errorMessage,
            token: target.token,
            removeToken: false,
            recordFailure: false,
          });
        }
      }
    }

    if (adminAppTargets.length > 0) {
      try {
        const adminAppResult = await runAction(SEND_ADMIN_APP_PUSH_REF, {
          targets: adminAppTargets,
          title: args.title,
          body: args.body,
          data: args.data,
          badge: args.badge,
          sound: args.sound,
          priority: args.priority,
        });
        allTickets.push(...adminAppResult.tickets);
      } catch (error) {
        console.error("[Push] Failed to send admin app push notifications:", error);
        const errorMessage = String(error);
        for (const target of adminAppTargets) {
          allTickets.push({
            status: "error",
            errorCode: "NativePushError",
            error: errorMessage,
            token: target.token,
            removeToken: false,
            recordFailure: false,
          });
        }
      }
    }

    const successCount = allTickets.filter((ticket) => ticket.status === "ok").length;
    const failedTickets = allTickets.filter((ticket) => ticket.status === "error");

    // Push tokens are device credentials: never log them.
    failedTickets.forEach((ticket) => {
      console.error("[Push] Delivery failed:", ticket.errorCode ?? "UnknownError");
    });

    const recordableFailures = failedTickets.filter((ticket) => ticket.recordFailure !== false);
    if (recordableFailures.length > 0) {
      await Promise.all(
        recordableFailures.map(async (ticket) => {
          const removeToken = ticket.removeToken === true;
          await Promise.allSettled([
            runMutation(RECORD_PUSH_TOKEN_DELIVERY_FAILURE_REF, {
              token: ticket.token,
              error: ticket.error ?? "Unknown error",
              removeToken,
            }),
            runMutation(RECORD_VISITOR_PUSH_TOKEN_DELIVERY_FAILURE_REF, {
              token: ticket.token,
              error: ticket.error ?? "Unknown error",
              removeToken,
            }),
          ]);
        })
      );
    }

    const publicTickets = allTickets.map((ticket) => ({
      status: ticket.status,
      ...(ticket.id !== undefined ? { id: ticket.id } : {}),
      ...(ticket.error !== undefined ? { error: ticket.error } : {}),
      ...(ticket.errorCode !== undefined ? { errorCode: ticket.errorCode } : {}),
      token: ticket.token,
    }));

    if (transportError && allTickets.length === 0) {
      return {
        success: false,
        error: transportError,
        sent: 0,
        failed: expoTokens.length,
        skipped,
        tickets: [],
      };
    }

    return {
      success: !transportError || successCount > 0,
      ...(transportError ? { error: transportError } : {}),
      sent: successCount,
      failed: failedTickets.length + (transportError ? expoTokens.length : 0),
      skipped,
      tickets: publicTickets,
    };
  },
});

// 5.3: Check push receipts for delivery status
export const checkReceipts = internalAction({
  args: {
    ticketIds: v.array(v.string()),
  },
  handler: async (_ctx, args) => {
    if (args.ticketIds.length === 0) {
      return { receipts: [] };
    }

    try {
      const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ ids: args.ticketIds }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("[Push] Failed to get receipts:", errorText);
        return { success: false, error: errorText, receipts: [] };
      }

      const result = await response.json();
      const receipts: Record<string, ExpoPushReceipt> = result.data || {};

      return {
        success: true,
        receipts: Object.entries(receipts).map(([id, receipt]) => ({
          id,
          status: receipt.status,
          error: receipt.message,
        })),
      };
    } catch (error) {
      console.error("[Push] Failed to check receipts:", error);
      return { success: false, error: String(error), receipts: [] };
    }
  },
});

// Send push to specific visitors
export const sendToVisitors = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    visitorIds: v.array(v.id("visitors")),
    title: v.optional(v.string()),
    body: v.string(),
    data: v.optional(jsonRecordValidator),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    sent: number;
    message?: string;
    failed?: number;
    error?: string;
    tickets?: Array<{ status: string; id?: string; error?: string }>;
  }> => {
    // Get tokens for specified visitors
    const runQuery = getShallowRunQuery(ctx);
    const tokens = await runQuery(GET_TOKENS_FOR_VISITORS_REF, {
      workspaceId: args.workspaceId,
      visitorIds: args.visitorIds,
    });

    if (tokens.length === 0) {
      return { success: true, sent: 0, message: "No push tokens found for visitors" };
    }

    const runAction = getShallowRunAction(ctx);
    return await runAction(SEND_PUSH_REF, {
      tokens,
      workspaceId: args.workspaceId,
      title: args.title,
      body: args.body,
      data: args.data,
    });
  },
});

// Send push to all visitors in workspace
export const sendToWorkspace = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    title: v.optional(v.string()),
    body: v.string(),
    data: v.optional(jsonRecordValidator),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    sent: number;
    message?: string;
    failed?: number;
    error?: string;
    tickets?: Array<{ status: string; id?: string; error?: string }>;
  }> => {
    const runQuery = getShallowRunQuery(ctx);
    const tokens = await runQuery(GET_TOKENS_FOR_WORKSPACE_REF, {
      workspaceId: args.workspaceId,
    });

    if (tokens.length === 0) {
      return { success: true, sent: 0, message: "No push tokens found in workspace" };
    }

    const runAction = getShallowRunAction(ctx);
    return await runAction(SEND_PUSH_REF, {
      tokens,
      workspaceId: args.workspaceId,
      title: args.title,
      body: args.body,
      data: args.data,
    });
  },
});

// Send push notification for new message
export const notifyNewMessage = internalAction({
  args: {
    conversationId: v.id("conversations"),
    messageBody: v.string(),
    senderName: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    sent?: number;
    message?: string;
    failed?: number;
    error?: string;
    tickets?: Array<{ status: string; id?: string; error?: string }>;
  }> => {
    // Get conversation to find visitor
    const runQuery = getShallowRunQuery(ctx);
    const conversation = await runQuery(GET_CONVERSATION_REF, {
      conversationId: args.conversationId,
    });

    if (!conversation || !conversation.visitorId) {
      return { success: false, error: "Conversation or visitor not found" };
    }

    // Get visitor's push tokens
    const tokens = await runQuery(GET_TOKENS_FOR_VISITOR_REF, {
      visitorId: conversation.visitorId,
    });

    if (tokens.length === 0) {
      return { success: true, sent: 0, message: "Visitor has no push tokens" };
    }

    const runAction = getShallowRunAction(ctx);
    return await runAction(SEND_PUSH_REF, {
      tokens,
      workspaceId: conversation.workspaceId,
      title: args.senderName || "New message",
      body: args.messageBody,
      data: {
        type: "new_message",
        conversationId: args.conversationId,
      },
    });
  },
});

// Internal queries for getting tokens
export const getTokensForVisitors = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    visitorIds: v.array(v.id("visitors")),
  },
  handler: async (ctx, args) => {
    const visitorIdSet = new Set(args.visitorIds);
    const allTokens = await ctx.db
      .query("visitorPushTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    return allTokens
      .filter((t) => visitorIdSet.has(t.visitorId) && t.notificationsEnabled !== false)
      .map((t) => t.token);
  },
});

export const getTokensForWorkspace = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const tokens = await ctx.db
      .query("visitorPushTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    return tokens
      .filter((token) => token.notificationsEnabled !== false)
      .map((token) => token.token);
  },
});

export const getTokensForVisitor = internalQuery({
  args: {
    visitorId: v.id("visitors"),
  },
  handler: async (ctx, args) => {
    const tokens = await ctx.db
      .query("visitorPushTokens")
      .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
      .collect();

    return tokens
      .filter((token) => token.notificationsEnabled !== false)
      .map((token) => token.token);
  },
});

export const getConversation = internalQuery({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.conversationId);
  },
});

// 5.5: Send push with targeting by user attributes
export const sendWithTargeting = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    title: v.optional(v.string()),
    body: v.string(),
    data: v.optional(jsonRecordValidator),
    targeting: v.optional(
      v.object({
        hasEmail: v.optional(v.boolean()),
        hasExternalUserId: v.optional(v.boolean()),
        customAttribute: v.optional(
          v.object({
            key: v.string(),
            value: jsonValueValidator,
          })
        ),
      })
    ),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    sent: number;
    message?: string;
    failed?: number;
    error?: string;
    tickets?: Array<{ status: string; id?: string; error?: string }>;
  }> => {
    // Get all visitors with push tokens in workspace
    const runQuery = getShallowRunQuery(ctx);
    const eligibleVisitors = await runQuery(GET_ELIGIBLE_VISITORS_REF, {
      workspaceId: args.workspaceId,
      targeting: args.targeting,
    });

    if (eligibleVisitors.length === 0) {
      return { success: true, sent: 0, message: "No eligible visitors found" };
    }

    // Get tokens for eligible visitors
    const tokens = await runQuery(GET_TOKENS_FOR_VISITORS_REF, {
      workspaceId: args.workspaceId,
      visitorIds: eligibleVisitors,
    });

    if (tokens.length === 0) {
      return { success: true, sent: 0, message: "No push tokens found for eligible visitors" };
    }

    const runAction = getShallowRunAction(ctx);
    return await runAction(SEND_PUSH_REF, {
      tokens,
      workspaceId: args.workspaceId,
      title: args.title,
      body: args.body,
      data: args.data,
    });
  },
});

export const getEligibleVisitors = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    targeting: v.optional(
      v.object({
        hasEmail: v.optional(v.boolean()),
        hasExternalUserId: v.optional(v.boolean()),
        customAttribute: v.optional(
          v.object({
            key: v.string(),
            value: jsonValueValidator,
          })
        ),
      })
    ),
  },
  handler: async (ctx, args) => {
    // Get all visitors with push tokens
    const pushTokens = await ctx.db
      .query("visitorPushTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const visitorIds = [...new Set(pushTokens.map((t) => t.visitorId))];

    if (!args.targeting) {
      return visitorIds;
    }

    // Filter by targeting criteria
    const eligibleIds: typeof visitorIds = [];

    for (const visitorId of visitorIds) {
      const visitor = (await ctx.db.get(visitorId)) as Doc<"visitors"> | null;
      if (!visitor) continue;

      let matches = true;

      if (args.targeting.hasEmail !== undefined) {
        const hasEmail = !!visitor.email;
        if (args.targeting.hasEmail !== hasEmail) matches = false;
      }

      if (args.targeting.hasExternalUserId !== undefined) {
        const hasExternalId = !!visitor.externalUserId;
        if (args.targeting.hasExternalUserId !== hasExternalId) matches = false;
      }

      if (args.targeting.customAttribute) {
        const attrs = visitor.customAttributes as Record<string, unknown> | undefined;
        const attrValue = attrs?.[args.targeting.customAttribute.key];
        if (attrValue !== args.targeting.customAttribute.value) matches = false;
      }

      if (matches) {
        eligibleIds.push(visitorId);
      }
    }

    return eligibleIds;
  },
});

// Push notification log for tracking
export const logPushNotification = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    title: v.optional(v.string()),
    body: v.string(),
    recipientCount: v.number(),
    successCount: v.number(),
    failedCount: v.number(),
    campaignId: v.optional(v.id("campaigns")),
  },
  handler: async (_ctx, args) => {
    // Retain lightweight console logging until a dedicated push log table is
    // introduced with query/reporting requirements.
    console.log("[Push] Notification sent:", {
      workspaceId: args.workspaceId,
      title: args.title,
      body: args.body.substring(0, 50),
      recipients: args.recipientCount,
      success: args.successCount,
      failed: args.failedCount,
    });
  },
});
