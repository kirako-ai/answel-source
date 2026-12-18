import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthenticatedUserFromSession } from "./auth";
import { authMutation } from "./lib/authWrappers";
import { getWorkspaceMembership } from "./permissions";
import {
  clientPlatformValidator,
  hasWebOrigin,
  matchesAllowedOrigin,
  mobileClientPlatform,
} from "./originValidation";
import { logAudit } from "./auditLogs";
import {
  completeHostedOnboardingWidgetStepMutationHandler,
  issueHostedOnboardingVerificationTokenMutationHandler,
  recordHostedOnboardingVerificationEventMutationHandler,
  startHostedOnboardingMutationHandler,
} from "./workspaceHostedOnboardingMutations";
import {
  getHostedOnboardingIntegrationSignalsQueryHandler,
  getHostedOnboardingStateQueryHandler,
} from "./workspaceHostedOnboardingQueries";
import { createError } from "./utils/errors";
import {
  getHelpCenterDefaultLanguage,
  helpCenterLanguageValidator,
} from "./lib/helpCenterLanguages";
import { isWidgetAvailable, startWorkspaceTrial } from "./billing/access";
import {
  scheduleUserContactSync,
  scheduleWorkspaceMemberContactSync,
} from "./kirakoContactSync";
import {
  generateUniqueHelpCenterSlug,
  isHelpCenterSlugTaken,
  validateHelpCenterSlug,
} from "./lib/helpCenterSlug";

export const get = query({
  args: {
    id: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.id);
    if (!workspace) return null;

    // Check if caller is an authenticated workspace member
    const user = await getAuthenticatedUserFromSession(ctx);
    if (user) {
      const membership = await getWorkspaceMembership(ctx, user._id, args.id);
      if (membership) {
        // Redact secrets for non-owner/admin members
        const role = membership.role as string;
        if (role !== "owner" && role !== "admin") {
          const safe = { ...workspace };
          delete safe.identitySecret;
          return safe;
        }
        return workspace;
      }
    }

    // Return only non-sensitive fields for unauthenticated or non-member callers
    return {
      _id: workspace._id,
      _creationTime: workspace._creationTime,
      name: workspace.name,
      createdAt: workspace.createdAt,
      logoUrl: workspace.logoUrl,
    };
  },
});

export const getByName = query({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }

    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .first();
    if (!workspace) return null;

    // Verify caller is a member of this workspace
    const membership = await getWorkspaceMembership(ctx, user._id, workspace._id);
    if (!membership) {
      return null;
    }

    return workspace;
  },
});

export const create = authMutation({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const found = await ctx.db
      .query("workspaces")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .first();
    if (found) {
      return found._id;
    }

    const workspaceId = await ctx.db.insert("workspaces", {
      name: args.name,
      createdAt: Date.now(),
      helpCenterAccessPolicy: "public",
      helpCenterSlug: await generateUniqueHelpCenterSlug(ctx.db, args.name),
    });

    // Add the creating user as owner
    await ctx.db.insert("workspaceMembers", {
      userId: ctx.user._id,
      workspaceId,
      role: "owner",
      createdAt: Date.now(),
    });
    await startWorkspaceTrial(ctx, workspaceId);
    await scheduleUserContactSync(ctx, ctx.user._id);

    await logAudit(ctx, {
      workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: workspaceId,
      metadata: {
        operation: "create_workspace",
        name: args.name,
      },
    });

    return workspaceId;
  },
});

const MAX_WORKSPACE_NAME_LENGTH = 100;

export const rename = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId);
    if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
      throw createError(
        "PERMISSION_DENIED",
        "Only workspace owners and admins can rename a workspace"
      );
    }

    const trimmed = args.name.trim();
    if (!trimmed) {
      throw createError("INVALID_INPUT", "Workspace name cannot be empty");
    }
    if (trimmed.length > MAX_WORKSPACE_NAME_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `Workspace name must be ${MAX_WORKSPACE_NAME_LENGTH} characters or less`
      );
    }

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    const previousName = workspace.name;
    if (previousName !== trimmed) {
      await ctx.db.patch(args.workspaceId, { name: trimmed });
      await scheduleWorkspaceMemberContactSync(ctx, args.workspaceId);
      await logAudit(ctx, {
        workspaceId: args.workspaceId,
        actorId: ctx.user._id,
        actorType: "user",
        action: "workspace.settings.changed",
        resourceType: "workspace",
        resourceId: String(args.workspaceId),
        metadata: { previousName, name: trimmed },
      });
    }

    return { _id: args.workspaceId, name: trimmed };
  },
});

const WORKSPACE_LOGO_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml",
]);
const MAX_WORKSPACE_LOGO_BYTES = 2 * 1024 * 1024;

async function requireWorkspaceAdmin(
  ctx: Parameters<typeof getWorkspaceMembership>[0],
  userId: Parameters<typeof getWorkspaceMembership>[1],
  workspaceId: Parameters<typeof getWorkspaceMembership>[2]
) {
  const membership = await getWorkspaceMembership(ctx, userId, workspaceId);
  if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
    throw createError(
      "PERMISSION_DENIED",
      "Only workspace owners and admins can change the workspace logo"
    );
  }
}

export const generateLogoUploadUrl = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    await requireWorkspaceAdmin(ctx, ctx.user._id, args.workspaceId);
    return await ctx.storage.generateUploadUrl();
  },
});

export const updateLogo = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    logoStorageId: v.optional(v.id("_storage")),
    removeLogo: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireWorkspaceAdmin(ctx, ctx.user._id, args.workspaceId);

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }
    const previousStorageId = workspace.logoStorageId;

    if (args.removeLogo) {
      await ctx.db.patch(args.workspaceId, { logoUrl: undefined, logoStorageId: undefined });
      if (previousStorageId) {
        await ctx.storage.delete(previousStorageId);
      }
      await logAudit(ctx, {
        workspaceId: args.workspaceId,
        actorId: ctx.user._id,
        actorType: "user",
        action: "workspace.settings.changed",
        resourceType: "workspace",
        resourceId: String(args.workspaceId),
        metadata: { logo: "removed" },
      });
      return { _id: args.workspaceId, logoUrl: null };
    }

    if (!args.logoStorageId) {
      throw createError("INVALID_INPUT", "A logo file or removeLogo is required");
    }

    const metadata = await ctx.storage.getMetadata(args.logoStorageId);
    if (!metadata) {
      throw createError("NOT_FOUND", "Uploaded file not found");
    }
    const mimeType = metadata.contentType ?? "";
    if (!WORKSPACE_LOGO_MIME_TYPES.has(mimeType)) {
      await ctx.storage.delete(args.logoStorageId);
      throw createError(
        "INVALID_INPUT",
        "Unsupported image type. Allowed: PNG, JPEG, WEBP, GIF, AVIF, SVG."
      );
    }
    if (metadata.size > MAX_WORKSPACE_LOGO_BYTES) {
      await ctx.storage.delete(args.logoStorageId);
      throw createError("INVALID_INPUT", "Logo exceeds 2MB maximum size.");
    }

    const logoUrl = await ctx.storage.getUrl(args.logoStorageId);
    if (!logoUrl) {
      throw createError("NOT_FOUND", "Uploaded file not found");
    }

    await ctx.db.patch(args.workspaceId, { logoUrl, logoStorageId: args.logoStorageId });
    if (previousStorageId && previousStorageId !== args.logoStorageId) {
      await ctx.storage.delete(previousStorageId);
    }
    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: String(args.workspaceId),
      metadata: { logo: "updated" },
    });

    return { _id: args.workspaceId, logoUrl };
  },
});

export const getOrCreateDefault = authMutation({
  args: {},
  handler: async (ctx) => {
    // Return user's own workspace if they have one
    if (ctx.user.workspaceId) {
      const workspace = await ctx.db.get(ctx.user.workspaceId);
      if (workspace) return workspace;
    }

    const id = await ctx.db.insert("workspaces", {
      name: "Default Workspace",
      createdAt: Date.now(),
      helpCenterAccessPolicy: "public",
      helpCenterSlug: await generateUniqueHelpCenterSlug(ctx.db, "Default Workspace"),
    });

    // Add user as owner
    await ctx.db.insert("workspaceMembers", {
      userId: ctx.user._id,
      workspaceId: id,
      role: "owner",
      createdAt: Date.now(),
    });
    await startWorkspaceTrial(ctx, id);
    await scheduleUserContactSync(ctx, ctx.user._id);

    await logAudit(ctx, {
      workspaceId: id,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: id,
      metadata: {
        operation: "create_default_workspace",
      },
    });

    return await ctx.db.get(id);
  },
});

export const getHostedOnboardingState = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: getHostedOnboardingStateQueryHandler,
});

export const getHostedOnboardingIntegrationSignals = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: getHostedOnboardingIntegrationSignalsQueryHandler,
});

export const startHostedOnboarding = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  permission: "conversations.read",
  handler: startHostedOnboardingMutationHandler,
});

export const issueHostedOnboardingVerificationToken = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  permission: "conversations.read",
  handler: issueHostedOnboardingVerificationTokenMutationHandler,
});

export const recordHostedOnboardingVerificationEvent = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    token: v.string(),
    origin: v.optional(v.string()),
    currentUrl: v.optional(v.string()),
  },
  handler: recordHostedOnboardingVerificationEventMutationHandler,
});

export const completeHostedOnboardingWidgetStep = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    token: v.optional(v.string()),
  },
  permission: "conversations.read",
  handler: completeHostedOnboardingWidgetStepMutationHandler,
});

export const updateAllowedOrigins = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    allowedOrigins: v.array(v.string()),
  },
  permission: "settings.security",
  handler: async (ctx, args) => {
    await ctx.db.patch(args.workspaceId, {
      allowedOrigins: args.allowedOrigins,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.security.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: {
        setting: "allowedOrigins",
        valueCount: args.allowedOrigins.length,
      },
    });
  },
});

export const updateSignupSettings = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    signupMode: v.union(v.literal("invite-only"), v.literal("domain-allowlist")),
    allowedDomains: v.optional(v.array(v.string())),
  },
  permission: "settings.security",
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    const updateData: {
      signupMode: "invite-only" | "domain-allowlist";
      allowedDomains?: string[];
    } = {
      signupMode: args.signupMode,
    };

    if (args.signupMode === "domain-allowlist") {
      updateData.allowedDomains = args.allowedDomains ?? [];
    } else {
      updateData.allowedDomains = [];
    }

    await ctx.db.patch(args.workspaceId, updateData);

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.security.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: {
        setting: "signup",
        signupMode: args.signupMode,
        allowedDomainsCount: updateData.allowedDomains?.length ?? 0,
      },
    });
  },
});

export const updateHelpCenterAccessPolicy = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    policy: v.union(v.literal("public"), v.literal("restricted")),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    await ctx.db.patch(args.workspaceId, {
      helpCenterAccessPolicy: args.policy,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: {
        setting: "helpCenterAccessPolicy",
        value: args.policy,
      },
    });
  },
});

/**
 * Language the help center articles are written in (#189). Refused while articles have a
 * translation in that language: it would compete with the articles as written.
 */
export const updateHelpCenterDefaultLanguage = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    language: helpCenterLanguageValidator,
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }
    if (getHelpCenterDefaultLanguage(workspace) === args.language) {
      return args.language;
    }
    const translation = await ctx.db
      .query("articleTranslations")
      .withIndex("by_workspace_and_language_and_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("language", args.language)
      )
      .first();
    if (translation) {
      throw createError(
        "CONFLICT",
        "Some articles have a translation in this language. Delete those translations first."
      );
    }

    await ctx.db.patch(args.workspaceId, { helpCenterDefaultLanguage: args.language });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: {
        setting: "helpCenterDefaultLanguage",
        value: args.language,
      },
    });

    return args.language;
  },
});

export const updateHelpCenterSlug = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    slug: v.string(),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    const validation = validateHelpCenterSlug(args.slug);
    if (!validation.valid) {
      throw createError("INVALID_INPUT", validation.reason);
    }
    if (await isHelpCenterSlugTaken(ctx.db, validation.slug, args.workspaceId)) {
      throw createError("ALREADY_EXISTS", "This address is already taken. Choose another one.");
    }

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }
    // An address the admin confirms or sets is theirs: a rename no longer changes it (#470)
    if (workspace.helpCenterSlug === validation.slug) {
      if (workspace.helpCenterSlugIsDefault) {
        await ctx.db.patch(args.workspaceId, { helpCenterSlugIsDefault: undefined });
      }
      return validation.slug;
    }

    await ctx.db.patch(args.workspaceId, {
      helpCenterSlug: validation.slug,
      helpCenterSlugIsDefault: undefined,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: {
        setting: "helpCenterSlug",
        value: validation.slug,
      },
    });

    return validation.slug;
  },
});

export const validateOrigin = query({
  args: {
    workspaceId: v.id("workspaces"),
    origin: v.string(),
    clientPlatform: clientPlatformValidator,
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      return { valid: false, reason: "Workspace not found" };
    }

    // The widget is hidden while the workspace is read-only (trial over, unpaid or canceled)
    if (!(await isWidgetAvailable(ctx, args.workspaceId))) {
      return { valid: false, reason: "Workspace subscription is inactive" };
    }

    // If no origins configured, allow all (for development/initial setup)
    if (!workspace.allowedOrigins || workspace.allowedOrigins.length === 0) {
      return { valid: true, reason: "No origin restrictions configured" };
    }

    // A mobile SDK has no page origin. A web origin, when present, is still checked below.
    if (!hasWebOrigin(args.origin) && mobileClientPlatform(args.clientPlatform)) {
      return { valid: true, reason: "Mobile client" };
    }

    // Check if origin matches any allowed pattern
    if (!/^https?:\/\//.test(args.origin)) {
      return {
        valid: false,
        reason: "Origin must be a valid http(s) origin",
      };
    }

    const isAllowed = workspace.allowedOrigins.some((allowed) =>
      matchesAllowedOrigin(args.origin, allowed)
    );

    return {
      valid: isAllowed,
      reason: isAllowed ? "Origin allowed" : "Origin not in allowed list",
    };
  },
});
