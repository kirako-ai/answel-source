import { v } from "convex/values";
import { mutation, query, QueryCtx, MutationCtx, internalMutation } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import { createError } from "./utils/errors";
import { adoptHelpCenterSlugFromName, createOwnWorkspace } from "./lib/signupWorkspace";
import {
  scheduleUserContactSync,
  scheduleWorkspaceMemberContactSync,
} from "./kirakoContactSync";

// Re-export Convex Auth functions so they're available as api.auth.signIn, api.auth.signOut
export { signIn, signOut, store, isAuthenticated } from "./authConvex";

// Admin mutation to fix user email (run from Convex dashboard)
export const fixUserEmail = internalMutation({
  args: {
    userId: v.id("users"),
    newEmail: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, { email: args.newEmail });
    await scheduleUserContactSync(ctx, args.userId);
    return { success: true };
  },
});

function getEmailDomain(email: string): string {
  return email.split("@")[1]?.toLowerCase() ?? "";
}

// Helper function for domain validation (used for workspace join validation)
export function isEmailDomainAllowed(email: string, allowedDomains: string[]): boolean {
  const domain = getEmailDomain(email);
  return allowedDomains.some(
    (allowed) => domain === allowed.toLowerCase() || domain.endsWith(`.${allowed.toLowerCase()}`)
  );
}

// Get authenticated user from Convex Auth session
export async function getAuthenticatedUserFromSession(ctx: QueryCtx | MutationCtx): Promise<{
  _id: Id<"users">;
  email: string;
  name?: string;
  workspaceId: Id<"workspaces">;
  role: "admin" | "agent";
} | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    return null;
  }

  const user = await ctx.db.get(userId);
  if (!user || !user.email || !user.workspaceId || !user.role) {
    return null;
  }

  return {
    _id: user._id,
    email: user.email,
    name: user.name,
    workspaceId: user.workspaceId,
    role: user.role,
  };
}

// Query to get current user from Convex Auth session (for frontend use)
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      return null;
    }

    // Get user's workspaces
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const workspaces = await Promise.all(
      memberships.map(async (m) => {
        const workspace = (await ctx.db.get(m.workspaceId)) as Doc<"workspaces"> | null;
        return workspace ? { ...workspace, role: m.role } : null;
      })
    );

    return {
      user: {
        _id: user._id,
        email: user.email,
        name: user.name,
        workspaceId: user.workspaceId,
        role: user.role,
        avatarUrl: user.avatarUrl ?? user.image,
        image: user.image ?? user.avatarUrl,
        createdAt: user.createdAt,
      },
      workspaces: workspaces.filter((w) => w !== null),
    };
  },
});

// Switch workspace for authenticated user
export const switchWorkspace = mutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw createError("NOT_FOUND", "User not found");
    }

    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", user._id).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (!membership) {
      throw createError("NOT_WORKSPACE_MEMBER", "You are not a member of this workspace");
    }

    await ctx.db.patch(user._id, { workspaceId: args.workspaceId });
    await scheduleUserContactSync(ctx, user._id);

    return {
      user: {
        _id: user._id,
        email: user.email,
        name: user.name,
        workspaceId: args.workspaceId,
        role: membership.role,
        avatarUrl: user.avatarUrl ?? user.image,
        image: user.image ?? user.avatarUrl,
      },
    };
  },
});

export const completeSignupProfile = mutation({
  args: {
    name: v.optional(v.string()),
    workspaceName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user || !user.email) {
      throw createError("NOT_FOUND", "User not found");
    }
    // An invited account has no workspace until it accepts (#380): only its name is saved
    const workspaceId = user.workspaceId;

    const trimmedName = args.name?.trim();
    const trimmedWorkspaceName = args.workspaceName?.trim();
    let userNameUpdated = false;
    let workspaceNameUpdated = false;

    if (trimmedName && !user.name) {
      await ctx.db.patch(user._id, { name: trimmedName });
      userNameUpdated = true;
    }

    if (workspaceId && trimmedWorkspaceName && trimmedWorkspaceName.length > 0) {
      const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", user._id).eq("workspaceId", workspaceId)
        )
        .first();

      const canRenameWorkspace = membership?.role === "owner" || membership?.role === "admin";
      if (canRenameWorkspace) {
        const workspace = (await ctx.db.get(workspaceId)) as Doc<"workspaces"> | null;
        if (workspace) {
          const emailPrefix = user.email.split("@")[0];
          const fallbackName = user.name?.trim() || trimmedName;
          const defaultWorkspaceNames = new Set(
            [
              "My Workspace",
              `${emailPrefix}'s Workspace`,
              fallbackName ? `${fallbackName}'s Workspace` : "",
            ].filter((candidate) => candidate.length > 0)
          );
          const currentName = workspace.name.trim();
          const isDefaultWorkspaceName =
            currentName.length === 0 || defaultWorkspaceNames.has(currentName);

          if (isDefaultWorkspaceName && currentName !== trimmedWorkspaceName) {
            await ctx.db.patch(workspace._id, { name: trimmedWorkspaceName });
            await adoptHelpCenterSlugFromName(ctx.db, workspace, trimmedWorkspaceName);
            workspaceNameUpdated = true;
          }
        }
      }
    }

    if (workspaceNameUpdated && workspaceId) {
      await scheduleWorkspaceMemberContactSync(ctx, workspaceId);
    } else if (userNameUpdated) {
      await scheduleUserContactSync(ctx, user._id);
    }

    return { success: true, userNameUpdated, workspaceNameUpdated };
  },
});

const MAX_WORKSPACE_NAME_LENGTH = 100;

// A signed-in account that belongs to no workspace (an invitation revoked before it was
// accepted, #380) creates its own, as a sign-up would have.
export const createFirstWorkspace = mutation({
  args: {
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    const user = await ctx.db.get(userId);
    if (!user || !user.email) {
      throw createError("NOT_FOUND", "User not found");
    }
    if (user.emailVerificationTime === undefined) {
      throw createError("CONFLICT", "Verify your email address first");
    }
    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (membership) {
      throw createError("CONFLICT", "You already belong to a workspace");
    }

    const trimmedName = args.name?.trim();
    if (trimmedName && trimmedName.length > MAX_WORKSPACE_NAME_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `Workspace name must be ${MAX_WORKSPACE_NAME_LENGTH} characters or less`
      );
    }
    const workspaceId = await createOwnWorkspace(
      ctx.db,
      userId,
      { name: user.name, email: user.email, workspaceName: trimmedName },
      Date.now()
    );
    await scheduleUserContactSync(ctx, userId);
    return { workspaceId };
  },
});

const SUPPORTED_AVATAR_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
]);
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_USER_NAME_LENGTH = 100;

export const generateAvatarUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    return await ctx.storage.generateUploadUrl();
  },
});

export const updateMyProfile = mutation({
  args: {
    name: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    removeAvatar: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw createError("NOT_FOUND", "User not found");
    }

    const patch: {
      name?: string;
      avatarUrl?: string;
      image?: string;
    } = {};

    if (args.name !== undefined) {
      const trimmed = args.name.trim();
      if (!trimmed) {
        throw createError("INVALID_INPUT", "Name cannot be empty");
      }
      if (trimmed.length > MAX_USER_NAME_LENGTH) {
        throw createError("INVALID_INPUT", `Name must be ${MAX_USER_NAME_LENGTH} characters or less`);
      }
      patch.name = trimmed;
    }

    if (args.removeAvatar) {
      patch.avatarUrl = undefined;
      patch.image = undefined;
    } else if (args.avatarStorageId) {
      const metadata = await ctx.storage.getMetadata(args.avatarStorageId);
      if (!metadata) {
        throw createError("NOT_FOUND", "Uploaded image not found");
      }
      const mimeType = metadata.contentType ?? "";
      if (!SUPPORTED_AVATAR_MIME_TYPES.has(mimeType)) {
        await ctx.storage.delete(args.avatarStorageId);
        throw createError(
          "INVALID_INPUT",
          "Unsupported image type. Use PNG, JPEG, WEBP, GIF, or AVIF."
        );
      }
      if (metadata.size > MAX_AVATAR_BYTES) {
        await ctx.storage.delete(args.avatarStorageId);
        throw createError("INVALID_INPUT", "Profile photo must be 2 MB or smaller.");
      }
      const url = await ctx.storage.getUrl(args.avatarStorageId);
      if (!url) {
        throw createError("NOT_FOUND", "Could not resolve uploaded photo URL");
      }
      patch.avatarUrl = url;
      patch.image = url;
    }

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(user._id, patch);
      if (patch.name !== undefined) {
        await scheduleUserContactSync(ctx, user._id);
      }
    }

    const updated = await ctx.db.get(user._id);
    return {
      _id: user._id,
      email: updated?.email ?? user.email,
      name: updated?.name ?? user.name,
      avatarUrl: updated?.avatarUrl ?? updated?.image,
      image: updated?.image ?? updated?.avatarUrl,
    };
  },
});

// Get workspaces for authenticated user
export const getUserWorkspaces = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const workspaces = await Promise.all(
      memberships.map(async (m) => {
        const workspace = await ctx.db.get(m.workspaceId);
        return workspace ? { ...workspace, role: m.role } : null;
      })
    );

    return workspaces.filter((w) => w !== null);
  },
});
