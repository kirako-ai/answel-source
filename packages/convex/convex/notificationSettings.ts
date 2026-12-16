import { v } from "convex/values";
import { mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { type Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission, requirePermission } from "./permissions";
import {
  resolveMemberEventPreference,
  resolveWorkspaceEventDefaults,
  type NotificationEventOverrides,
} from "./lib/notificationPreferences";
import { createError } from "./utils/errors";

const notificationPreferenceUpdateArgs = {
  workspaceId: v.id("workspaces"),
  newVisitorMessageEmail: v.optional(v.boolean()),
  newVisitorMessagePush: v.optional(v.boolean()),
  // A teammate mentions the member in an internal note (#187)
  mentionEmail: v.optional(v.boolean()),
  mentionPush: v.optional(v.boolean()),
  // A conversation or ticket is assigned to the member (#390)
  assignmentEmail: v.optional(v.boolean()),
  assignmentPush: v.optional(v.boolean()),
};

type PreferenceUpdate = {
  newVisitorMessageEmail?: boolean;
  newVisitorMessagePush?: boolean;
  mentionEmail?: boolean;
  mentionPush?: boolean;
  assignmentEmail?: boolean;
  assignmentPush?: boolean;
};

/** Merge the channels an update sets into the stored per-event choices. */
function mergeEventOverrides(
  existing: NotificationEventOverrides | null | undefined,
  update: PreferenceUpdate
): NotificationEventOverrides | null {
  const merged: NotificationEventOverrides = {
    ...(existing ?? {}),
    newVisitorMessage: {
      ...(existing?.newVisitorMessage ?? {}),
      ...(update.newVisitorMessageEmail !== undefined
        ? { email: update.newVisitorMessageEmail }
        : {}),
      ...(update.newVisitorMessagePush !== undefined ? { push: update.newVisitorMessagePush } : {}),
    },
    mention: {
      ...(existing?.mention ?? {}),
      ...(update.mentionEmail !== undefined ? { email: update.mentionEmail } : {}),
      ...(update.mentionPush !== undefined ? { push: update.mentionPush } : {}),
    },
    assignment: {
      ...(existing?.assignment ?? {}),
      ...(update.assignmentEmail !== undefined ? { email: update.assignmentEmail } : {}),
      ...(update.assignmentPush !== undefined ? { push: update.assignmentPush } : {}),
    },
  };
  const result: NotificationEventOverrides = {};
  for (const event of ["newVisitorMessage", "mention", "assignment"] as const) {
    const channels = merged[event];
    if (channels && (channels.email !== undefined || channels.push !== undefined)) {
      result[event] = channels;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

async function getWorkspaceMembership(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  workspaceId: Id<"workspaces">
) {
  return await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user_workspace", (q) => q.eq("userId", userId).eq("workspaceId", workspaceId))
    .first();
}

export const getMyPreferences = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }

    const membership = await getWorkspaceMembership(ctx, user._id, args.workspaceId);
    if (!membership) {
      return null;
    }

    const workspaceDefaults = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    const defaults = resolveWorkspaceEventDefaults(workspaceDefaults, "newVisitorMessage");
    const mentionDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "mention");
    const assignmentDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "assignment");

    const preference = await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", user._id).eq("workspaceId", args.workspaceId)
      )
      .first();

    const effective = resolveMemberEventPreference(preference, defaults, "newVisitorMessage");
    const effectiveMention = resolveMemberEventPreference(preference, mentionDefaults, "mention");
    const effectiveAssignment = resolveMemberEventPreference(
      preference,
      assignmentDefaults,
      "assignment"
    );

    return {
      defaults: {
        newVisitorMessageEmail: defaults.email,
        newVisitorMessagePush: defaults.push,
        mentionEmail: mentionDefaults.email,
        mentionPush: mentionDefaults.push,
        assignmentEmail: assignmentDefaults.email,
        assignmentPush: assignmentDefaults.push,
      },
      overrides: {
        newVisitorMessageEmail: preference?.events?.newVisitorMessage?.email ?? null,
        newVisitorMessagePush: preference?.events?.newVisitorMessage?.push ?? null,
        mentionEmail: preference?.events?.mention?.email ?? null,
        mentionPush: preference?.events?.mention?.push ?? null,
        assignmentEmail: preference?.events?.assignment?.email ?? null,
        assignmentPush: preference?.events?.assignment?.push ?? null,
      },
      effective: {
        newVisitorMessageEmail: effective.email,
        newVisitorMessagePush: effective.push,
        mentionEmail: effectiveMention.email,
        mentionPush: effectiveMention.push,
        assignmentEmail: effectiveAssignment.email,
        assignmentPush: effectiveAssignment.push,
      },
      muted: preference?.muted ?? false,
    };
  },
});

export const updateMyPreferences = mutation({
  args: {
    ...notificationPreferenceUpdateArgs,
    muted: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    const membership = await getWorkspaceMembership(ctx, user._id, args.workspaceId);
    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
    }

    const existing = await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", user._id).eq("workspaceId", args.workspaceId)
      )
      .first();

    const events = mergeEventOverrides(existing?.events, args);

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        ...(args.muted !== undefined ? { muted: args.muted } : {}),
        ...(events ? { events } : {}),
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("notificationPreferences", {
      userId: user._id,
      workspaceId: args.workspaceId,
      muted: args.muted ?? false,
      ...(events ? { events } : {}),
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const getWorkspaceDefaults = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }

    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "settings.workspace");

    if (!canRead) {
      return null;
    }

    const workspaceDefaults = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    const defaults = resolveWorkspaceEventDefaults(workspaceDefaults, "newVisitorMessage");
    const mentionDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "mention");
    const assignmentDefaults = resolveWorkspaceEventDefaults(workspaceDefaults, "assignment");

    return {
      newVisitorMessageEmail: defaults.email,
      newVisitorMessagePush: defaults.push,
      mentionEmail: mentionDefaults.email,
      mentionPush: mentionDefaults.push,
      assignmentEmail: assignmentDefaults.email,
      assignmentPush: assignmentDefaults.push,
    };
  },
});

export const updateWorkspaceDefaults = mutation({
  args: notificationPreferenceUpdateArgs,
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    await requirePermission(ctx, user._id, args.workspaceId, "settings.workspace");

    const existing = await ctx.db
      .query("workspaceNotificationDefaults")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    const events = mergeEventOverrides(existing?.events, args);

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        ...(events ? { events } : {}),
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("workspaceNotificationDefaults", {
      workspaceId: args.workspaceId,
      ...(events ? { events } : {}),
      createdAt: now,
      updatedAt: now,
    });
  },
});
