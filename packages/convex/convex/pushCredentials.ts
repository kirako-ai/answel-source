import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import { isPushCredentialEncryptionConfigured } from "./lib/pushCrypto";
import { apnsEnvironmentValidator, type ApnsEnvironment } from "./lib/pushProviders";
import { getWorkspaceMembership, hasPermission, requirePermission } from "./permissions";
import { logAudit } from "./auditLogs";
import { createError, throwPermissionDenied } from "./utils/errors";

const PERMISSION = "settings.integrations" as const;

export type WorkspacePushCredentialsStatus = {
  encryptionConfigured: boolean;
  fcm: {
    configured: boolean;
    configuredAt: number | null;
  };
  apns: {
    configured: boolean;
    configuredAt: number | null;
    defaultEnvironment: ApnsEnvironment;
  };
};

/**
 * Returns only whether FCM and APNs push credentials are configured and when they were last saved,
 * plus the non-secret APNs fallback environment. Never returns keys, JSON, or ciphertexts (#311).
 * Returns `null` for workspace members without `settings.integrations`.
 */
export const getStatus = authQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<WorkspacePushCredentialsStatus | null> => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, PERMISSION))) {
      if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
        throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
      }
      return null;
    }

    const row = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    return {
      encryptionConfigured: isPushCredentialEncryptionConfigured(),
      fcm: {
        configured: Boolean(row?.fcmEncryptedCredentials),
        configuredAt: row?.fcmConfiguredAt ?? null,
      },
      apns: {
        configured: Boolean(row?.apnsEncryptedCredentials),
        configuredAt: row?.apnsConfiguredAt ?? null,
        defaultEnvironment: row?.apnsDefaultEnvironment ?? "production",
      },
    };
  },
});

export const saveEncryptedFcm = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    encryptedCredentials: v.string(),
  },
  handler: async (ctx, args): Promise<{ configuredAt: number }> => {
    // Re-checked inside the transaction; also blocks read-only workspaces
    await requirePermission(ctx, args.userId, args.workspaceId, PERMISSION);
    const now = Date.now();
    const existing = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    let resourceId: string;
    if (existing) {
      await ctx.db.patch(existing._id, {
        fcmEncryptedCredentials: args.encryptedCredentials,
        fcmConfiguredAt: now,
        updatedAt: now,
      });
      resourceId = existing._id;
    } else {
      resourceId = await ctx.db.insert("workspacePushCredentials", {
        workspaceId: args.workspaceId,
        fcmEncryptedCredentials: args.encryptedCredentials,
        fcmConfiguredAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: args.userId,
      actorType: "user",
      action: existing?.fcmEncryptedCredentials ? "integration.updated" : "integration.created",
      resourceType: "push_credentials",
      resourceId,
      metadata: { provider: "fcm" },
    });

    return { configuredAt: now };
  },
});

export const saveEncryptedApns = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    encryptedCredentials: v.string(),
    defaultEnvironment: apnsEnvironmentValidator,
  },
  handler: async (
    ctx,
    args
  ): Promise<{ configuredAt: number; defaultEnvironment: ApnsEnvironment }> => {
    // Re-checked inside the transaction; also blocks read-only workspaces
    await requirePermission(ctx, args.userId, args.workspaceId, PERMISSION);
    const now = Date.now();
    const existing = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    let resourceId: string;
    if (existing) {
      await ctx.db.patch(existing._id, {
        apnsEncryptedCredentials: args.encryptedCredentials,
        apnsConfiguredAt: now,
        apnsDefaultEnvironment: args.defaultEnvironment,
        updatedAt: now,
      });
      resourceId = existing._id;
    } else {
      resourceId = await ctx.db.insert("workspacePushCredentials", {
        workspaceId: args.workspaceId,
        apnsEncryptedCredentials: args.encryptedCredentials,
        apnsConfiguredAt: now,
        apnsDefaultEnvironment: args.defaultEnvironment,
        createdAt: now,
        updatedAt: now,
      });
    }

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: args.userId,
      actorType: "user",
      action: existing?.apnsEncryptedCredentials ? "integration.updated" : "integration.created",
      resourceType: "push_credentials",
      resourceId,
      metadata: { provider: "apns", defaultEnvironment: args.defaultEnvironment },
    });

    return { configuredAt: now, defaultEnvironment: args.defaultEnvironment };
  },
});

export const updateApnsDefaultEnvironment = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    environment: apnsEnvironmentValidator,
  },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<{ defaultEnvironment: ApnsEnvironment }> => {
    const now = Date.now();
    const existing = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();

    let resourceId: string;
    if (existing) {
      await ctx.db.patch(existing._id, {
        apnsDefaultEnvironment: args.environment,
        updatedAt: now,
      });
      resourceId = existing._id;
    } else {
      resourceId = await ctx.db.insert("workspacePushCredentials", {
        workspaceId: args.workspaceId,
        apnsDefaultEnvironment: args.environment,
        createdAt: now,
        updatedAt: now,
      });
    }

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "integration.updated",
      resourceType: "push_credentials",
      resourceId,
      metadata: { provider: "apns", defaultEnvironment: args.environment },
    });

    return { defaultEnvironment: args.environment };
  },
});

/**
 * Removes stored FCM credentials. Allowed even in a read-only workspace so a customer can delete
 * third-party secrets at any time (same rule as revoking API keys).
 */
export const removeFcm = authMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<null> => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, PERMISSION))) {
      if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
        throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
      }
      throwPermissionDenied(PERMISSION);
    }

    const existing = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    if (!existing || !existing.fcmEncryptedCredentials) {
      return null;
    }

    await ctx.db.patch(existing._id, {
      fcmEncryptedCredentials: undefined,
      fcmConfiguredAt: undefined,
      updatedAt: Date.now(),
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "integration.revoked",
      resourceType: "push_credentials",
      resourceId: existing._id,
      metadata: { provider: "fcm" },
    });

    return null;
  },
});

/**
 * Removes stored APNs credentials. Allowed even in a read-only workspace so a customer can delete
 * third-party secrets at any time.
 */
export const removeApns = authMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<null> => {
    if (!(await hasPermission(ctx, ctx.user._id, args.workspaceId, PERMISSION))) {
      if (!(await getWorkspaceMembership(ctx, ctx.user._id, args.workspaceId))) {
        throw createError("NOT_WORKSPACE_MEMBER", "Not a member of this workspace");
      }
      throwPermissionDenied(PERMISSION);
    }

    const existing = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    if (!existing || !existing.apnsEncryptedCredentials) {
      return null;
    }

    await ctx.db.patch(existing._id, {
      apnsEncryptedCredentials: undefined,
      apnsConfiguredAt: undefined,
      updatedAt: Date.now(),
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "integration.revoked",
      resourceType: "push_credentials",
      resourceId: existing._id,
      metadata: { provider: "apns" },
    });

    return null;
  },
});

/** Internal-only query used by `pushNativeActions:sendNativePush` to decrypt credentials in Node. */
export const getEncryptedForWorkspace = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (
    ctx,
    args
  ): Promise<{
    fcmEncryptedCredentials: string | null;
    apnsEncryptedCredentials: string | null;
    apnsDefaultEnvironment: ApnsEnvironment;
  } | null> => {
    const row = await ctx.db
      .query("workspacePushCredentials")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    if (!row) {
      return null;
    }
    return {
      fcmEncryptedCredentials: row.fcmEncryptedCredentials ?? null,
      apnsEncryptedCredentials: row.apnsEncryptedCredentials ?? null,
      apnsDefaultEnvironment: row.apnsDefaultEnvironment ?? "production",
    };
  },
});
