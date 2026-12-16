import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { query } from "../_generated/server";
import { authQuery } from "../lib/authWrappers";
import { hasPermission } from "../permissions";
import { normalizeEmail } from "../utils/strings";
import {
  DIRECTORY_DEFAULT_LIMIT,
  DIRECTORY_MAX_LIMIT,
  DIRECTORY_MAX_SCAN_LIMIT,
  MERGE_HISTORY_DEFAULT_LIMIT,
  MERGE_HISTORY_MAX_LIMIT,
  MERGE_HISTORY_MAX_SCAN,
  MERGE_HISTORY_MIN_SCAN,
  MERGE_HISTORY_SCAN_FACTOR,
  type VisitorMergeHistoryEntry,
  compareVisitorsForCanonicalChoice,
  formatReadableVisitorId,
  getDirectoryAccessStatus,
  hasTrustedEmail,
  isVisitorOnline,
  toVisitorMergeHistoryEntry,
} from "./helpers";

const DUPLICATES_MAX_RESULTS = 20;
const DUPLICATES_MAX_SCAN = 50;

export type DuplicateContactSummary = {
  _id: Id<"visitors">;
  readableId: string;
  name?: string;
  email: string;
  externalUserId?: string;
  identityVerified?: boolean;
  hasTrustedEmail: boolean;
  createdAt: number;
};

export const listDirectory = query({
  args: {
    workspaceId: v.id("workspaces"),
    search: v.optional(v.string()),
    presence: v.optional(v.union(v.literal("all"), v.literal("online"), v.literal("offline"))),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const access = await getDirectoryAccessStatus(ctx, args.workspaceId);
    if (access.status !== "ok") {
      return {
        status: access.status,
        visitors: [],
        totalCount: 0,
        hasMore: false,
        nextOffset: null,
      };
    }

    const limit = Math.max(1, Math.min(args.limit ?? DIRECTORY_DEFAULT_LIMIT, DIRECTORY_MAX_LIMIT));
    const offset = Math.max(0, args.offset ?? 0);
    const search = args.search?.trim().toLowerCase() ?? "";
    const presence = args.presence ?? "all";

    const candidates = await ctx.db
      .query("visitors")
      .withIndex("by_workspace_last_seen", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(DIRECTORY_MAX_SCAN_LIMIT);

    const filtered = candidates.filter((visitor) => {
      const readableId = (visitor.readableId ?? formatReadableVisitorId(visitor._id)).toLowerCase();
      const matchesSearch =
        search.length === 0 ||
        readableId.includes(search) ||
        String(visitor._id).toLowerCase().includes(search) ||
        visitor.name?.toLowerCase().includes(search) ||
        visitor.email?.toLowerCase().includes(search) ||
        visitor.externalUserId?.toLowerCase().includes(search);
      if (!matchesSearch) {
        return false;
      }

      const online = isVisitorOnline(visitor.lastSeenAt);
      if (presence === "online") {
        return online;
      }
      if (presence === "offline") {
        return !online;
      }
      return true;
    });

    const page = filtered.slice(offset, offset + limit).map((visitor) => ({
      ...visitor,
      isOnline: isVisitorOnline(visitor.lastSeenAt),
      lastActiveAt: visitor.lastSeenAt ?? visitor.firstSeenAt ?? visitor.createdAt,
    }));

    const totalCount = filtered.length;
    const hasMore = offset + limit < totalCount;

    return {
      status: "ok" as const,
      visitors: page,
      totalCount,
      hasMore,
      nextOffset: hasMore ? offset + limit : null,
    };
  },
});

export const getMergeHistory = query({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.id("visitors"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const access = await getDirectoryAccessStatus(ctx, args.workspaceId);
    if (access.status !== "ok") {
      return {
        status: access.status,
        entries: [],
      };
    }

    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      return {
        status: "not_found" as const,
        entries: [],
      };
    }

    if (visitor.workspaceId !== args.workspaceId) {
      return {
        status: "forbidden" as const,
        entries: [],
      };
    }

    const limit = Math.max(
      1,
      Math.min(args.limit ?? MERGE_HISTORY_DEFAULT_LIMIT, MERGE_HISTORY_MAX_LIMIT)
    );
    const scanLimit = Math.min(
      MERGE_HISTORY_MAX_SCAN,
      Math.max(MERGE_HISTORY_MIN_SCAN, limit * MERGE_HISTORY_SCAN_FACTOR)
    );
    const visitorId = String(args.visitorId);

    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_workspace_timestamp", (q) =>
        q.eq("workspaceId", args.workspaceId).gte("timestamp", 0)
      )
      .order("desc")
      .take(scanLimit);

    const entries = logs
      .map(toVisitorMergeHistoryEntry)
      .filter((entry): entry is VisitorMergeHistoryEntry => !!entry)
      .filter((entry) => entry.targetVisitorId === visitorId || entry.sourceVisitorId === visitorId)
      .slice(0, limit);

    return {
      status: "ok" as const,
      entries,
    };
  },
});

export const getDirectoryDetail = query({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.id("visitors"),
  },
  handler: async (ctx, args) => {
    const access = await getDirectoryAccessStatus(ctx, args.workspaceId);
    if (access.status !== "ok") {
      return {
        status: access.status,
        visitor: null,
        emailSuppression: null,
        linkedConversations: [],
        linkedTickets: [],
        resourceAccess: { conversations: false, tickets: false },
      };
    }

    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      return {
        status: "not_found" as const,
        visitor: null,
        emailSuppression: null,
        linkedConversations: [],
        linkedTickets: [],
        resourceAccess: { conversations: false, tickets: false },
      };
    }

    if (visitor.workspaceId !== args.workspaceId) {
      return {
        status: "forbidden" as const,
        visitor: null,
        emailSuppression: null,
        linkedConversations: [],
        linkedTickets: [],
        resourceAccess: { conversations: false, tickets: false },
      };
    }

    let emailSuppression: {
      reason: Doc<"emailSuppressions">["reason"];
      createdAt: number;
    } | null = null;
    const normalizedEmail = visitor.email ? normalizeEmail(visitor.email) : "";
    if (normalizedEmail) {
      const suppression = await ctx.db
        .query("emailSuppressions")
        .withIndex("by_workspace_email", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("email", normalizedEmail)
        )
        .first();
      if (suppression) {
        emailSuppression = {
          reason: suppression.reason,
          createdAt: suppression.createdAt,
        };
      }
    }

    const canReadLinkedResources = await hasPermission(
      ctx,
      access.userId,
      args.workspaceId,
      "conversations.read"
    );

    let linkedConversations: Array<{
      _id: string;
      status: string;
      channel?: string;
      subject?: string;
      updatedAt: number;
      lastMessageAt?: number;
      lastMessagePreview?: string;
    }> = [];
    if (canReadLinkedResources) {
      const conversations = (
        await ctx.db
          .query("conversations")
          .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
          .order("desc")
          .take(10)
      ).filter((conversation) => conversation.workspaceId === args.workspaceId);

      const lastMessages = await Promise.all(
        conversations.map(async (conversation) =>
          ctx.db
            .query("messages")
            .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
            .order("desc")
            .first()
        )
      );

      linkedConversations = conversations.map((conversation, index) => ({
        _id: conversation._id,
        status: conversation.status,
        channel: conversation.channel,
        subject: conversation.subject,
        updatedAt: conversation.updatedAt,
        lastMessageAt: conversation.lastMessageAt,
        lastMessagePreview: lastMessages[index]?.content,
      }));
    }

    let linkedTickets: Array<{
      _id: string;
      subject: string;
      status: string;
      priority: string;
      updatedAt: number;
    }> = [];
    if (canReadLinkedResources) {
      linkedTickets = (
        await ctx.db
          .query("tickets")
          .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
          .order("desc")
          .take(10)
      )
        .filter((ticket) => ticket.workspaceId === args.workspaceId)
        .map((ticket) => ({
          _id: ticket._id,
          subject: ticket.subject,
          status: ticket.status,
          priority: ticket.priority,
          updatedAt: ticket.updatedAt,
        }));
    }

    return {
      status: "ok" as const,
      visitor: {
        ...visitor,
        isOnline: isVisitorOnline(visitor.lastSeenAt),
        lastActiveAt: visitor.lastSeenAt ?? visitor.firstSeenAt ?? visitor.createdAt,
      },
      emailSuppression,
      linkedConversations,
      linkedTickets,
      resourceAccess: {
        conversations: canReadLinkedResources,
        tickets: canReadLinkedResources,
      },
    };
  },
});

/**
 * Other contacts of the same workspace sharing this contact's e-mail address (#425).
 * Looks up the exact `by_email` index and the case-insensitive e-mail search index so
 * unnormalized addresses stored from the widget still match normalized inbound e-mail contacts.
 */
export const findDuplicatesByEmail = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.id("visitors"),
  },
  permission: "users.read",
  deniedResult: [] as DuplicateContactSummary[],
  handler: async (ctx, args): Promise<DuplicateContactSummary[]> => {
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor || visitor.workspaceId !== args.workspaceId || !visitor.email) {
      return [];
    }

    const normalizedEmail = normalizeEmail(visitor.email);
    if (!normalizedEmail) {
      return [];
    }

    const exactNormalized = await ctx.db
      .query("visitors")
      .withIndex("by_email", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("email", normalizedEmail)
      )
      .take(DUPLICATES_MAX_SCAN);

    const exactRaw =
      visitor.email !== normalizedEmail
        ? await ctx.db
            .query("visitors")
            .withIndex("by_email", (q) =>
              q.eq("workspaceId", args.workspaceId).eq("email", visitor.email)
            )
            .take(DUPLICATES_MAX_SCAN)
        : [];

    const searchMatches = await ctx.db
      .query("visitors")
      .withSearchIndex("search_visitors_email", (q) =>
        q.search("email", normalizedEmail).eq("workspaceId", args.workspaceId)
      )
      .take(DUPLICATES_MAX_SCAN);

    const byId = new Map<Id<"visitors">, Doc<"visitors">>();
    for (const candidate of [...exactNormalized, ...exactRaw, ...searchMatches]) {
      if (candidate._id === args.visitorId || candidate.workspaceId !== args.workspaceId) {
        continue;
      }
      if (!candidate.email || normalizeEmail(candidate.email) !== normalizedEmail) {
        continue;
      }
      if (!byId.has(candidate._id)) {
        byId.set(candidate._id, candidate);
      }
    }

    return Array.from(byId.values())
      .sort(compareVisitorsForCanonicalChoice)
      .slice(0, DUPLICATES_MAX_RESULTS)
      .map((candidate) => ({
        _id: candidate._id,
        readableId: candidate.readableId ?? formatReadableVisitorId(candidate._id),
        name: candidate.name,
        email: candidate.email!,
        externalUserId: candidate.externalUserId,
        identityVerified: candidate.identityVerified,
        hasTrustedEmail: hasTrustedEmail(candidate),
        createdAt: candidate.createdAt,
      }));
  },
});
