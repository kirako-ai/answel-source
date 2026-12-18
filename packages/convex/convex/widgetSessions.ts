import { v } from "convex/values";
import { mutation, query, internalMutation, QueryCtx, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  clientPlatformValidator,
  mobileClientPlatform,
  requireValidOrigin,
} from "./originValidation";
import { isWidgetAvailable } from "./billing/access";
import { getAuthenticatedUserFromSession } from "./auth";
import { requirePermission } from "./permissions";
import { customAttributesValidator } from "./validators";
import { logAudit } from "./auditLogs";
import { formatReadableVisitorId } from "./visitorReadableId";
import { createError, readErrorMessage } from "./utils/errors";
import { checkIdentityHash, type IdentityHashCheck } from "./identityVerification";
import {
  SERVER_VISITOR_SESSION_ID_PATTERN,
  collectCustomAttributeChanges,
  collectStateChanges,
  findVerifiedContact,
  isContactOfVerifiedUser,
  mergeCustomAttributes,
  sanitizeCustomAttributesPatch,
  scheduleSeriesTriggerChanges,
} from "./visitors/helpers";
import { emitContactIdentifiedIfNew, isIdentifiedContact } from "./webhooks/emit";

const DEFAULT_SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_SESSION_LIFETIME_MS = 1 * 60 * 60 * 1000; // 1 hour
const MAX_SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const REFRESH_THRESHOLD = 0.25; // Refresh when <25% lifetime remains

/**
 * Generate a cryptographically random session token with `wst_` prefix.
 * 32 random bytes → 64 hex chars → 256 bits entropy.
 */
function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `wst_${hex}`;
}

/**
 * Get the session lifetime for a workspace, clamped to [1h, 7d].
 */
function getSessionLifetime(sessionLifetimeMs: number | undefined): number {
  if (!sessionLifetimeMs) return DEFAULT_SESSION_LIFETIME_MS;
  return Math.max(MIN_SESSION_LIFETIME_MS, Math.min(MAX_SESSION_LIFETIME_MS, sessionLifetimeMs));
}

/**
 * Shared helper: validates a session token and returns the associated visitor.
 * Always requires a valid, non-expired session token — signed sessions are mandatory.
 *
 * Used by all visitor-facing endpoints to resolve the caller's identity.
 */
export async function resolveVisitorFromSession(
  ctx: QueryCtx | MutationCtx,
  args: {
    sessionToken?: string;
    workspaceId: Id<"workspaces">;
  }
): Promise<{ visitorId: Id<"visitors">; identityVerified: boolean }> {
  if (!args.sessionToken) {
    throw createError("NOT_AUTHENTICATED", "Session token required");
  }

  const session = await ctx.db
    .query("widgetSessions")
    .withIndex("by_token", (q) => q.eq("token", args.sessionToken!))
    .first();

  if (!session) {
    throw createError("NOT_AUTHENTICATED", "Invalid session token");
  }

  if (session.workspaceId !== args.workspaceId) {
    throw createError("PERMISSION_DENIED", "Session token does not match workspace");
  }

  if (session.expiresAt < Date.now()) {
    throw createError("SESSION_EXPIRED", "Session expired");
  }

  return {
    visitorId: session.visitorId,
    identityVerified: session.identityVerified,
  };
}

/**
 * Boot mutation — the widget's entry point.
 * Validates origin, creates/gets visitor, validates HMAC if required,
 * creates a widgetSessions record, and returns { visitor, sessionToken, expiresAt }.
 */
export const boot = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    sessionId: v.string(),
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    externalUserId: v.optional(v.string()),
    userHash: v.optional(v.string()),
    location: v.optional(
      v.object({
        city: v.optional(v.string()),
        region: v.optional(v.string()),
        country: v.optional(v.string()),
        countryCode: v.optional(v.string()),
      })
    ),
    device: v.optional(
      v.object({
        browser: v.optional(v.string()),
        os: v.optional(v.string()),
        deviceType: v.optional(v.string()),
        platform: v.optional(v.string()),
      })
    ),
    referrer: v.optional(v.string()),
    currentUrl: v.optional(v.string()),
    customAttributes: v.optional(customAttributesValidator),
    existingVisitorId: v.optional(v.id("visitors")),
    origin: v.optional(v.string()),
    clientPlatform: clientPlatformValidator,
    clientType: v.optional(v.string()),
    clientVersion: v.optional(v.string()),
    clientIdentifier: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // 1. Validate origin. A mobile SDK sends no page origin; a web origin is
    // still checked, including when the caller also claims to be mobile.
    await requireValidOrigin(
      ctx,
      args.workspaceId,
      args.origin,
      mobileClientPlatform(args.clientPlatform, args.device?.platform)
    );

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    // The widget is hidden while the workspace is read-only (trial over, unpaid or canceled)
    if (!(await isWidgetAvailable(ctx, args.workspaceId))) {
      throw createError("WORKSPACE_READ_ONLY", "Widget unavailable");
    }

    const now = Date.now();

    const ensureReadableId = async (
      candidate: Doc<"visitors"> | null
    ): Promise<Doc<"visitors"> | null> => {
      if (!candidate) {
        return null;
      }
      if (candidate.readableId) {
        return candidate;
      }

      await ctx.db.patch(candidate._id, {
        readableId: formatReadableVisitorId(candidate._id),
      });
      return (await ctx.db.get(candidate._id)) as Doc<"visitors"> | null;
    };

    // Visitors created by the server (inbound e-mail, API) have no widget session: a widget must
    // not resume them through their session id (#264).
    if (SERVER_VISITOR_SESSION_ID_PATTERN.test(args.sessionId)) {
      throw createError("INVALID_INPUT", "Invalid session id");
    }

    // 2. Check the identity before choosing the visitor (#264). Only a verified identity (HMAC of
    // the user id) attaches this session to an existing contact. An e-mail, a name or an unverified
    // user id is information about the visitor of this browser, never a way into another contact.
    let identityCheck: IdentityHashCheck | null = null;

    if (args.externalUserId && args.userHash) {
      identityCheck = await checkIdentityHash(workspace, args.externalUserId, args.userHash);
      if (identityCheck === "invalid" && workspace.identityVerificationMode === "required") {
        throw createError("NOT_AUTHENTICATED", "Identity verification failed: invalid userHash");
      }
    } else if (args.externalUserId && !args.userHash) {
      // userId without userHash — reject in required mode
      if (
        workspace.identityVerificationEnabled &&
        workspace.identityVerificationMode === "required"
      ) {
        throw createError(
          "NOT_AUTHENTICATED",
          "Identity verification failed: userHash is required"
        );
      }
    }

    const verifiedUserId = identityCheck === "verified" ? args.externalUserId : undefined;

    // 3. Find the visitor: this browser's own visitor, or the verified identity's contact
    let visitor: Doc<"visitors"> | null = null;

    // A persisted visitor ID only counts if it is this browser's visitor or the verified contact
    if (args.existingVisitorId) {
      const persisted = await ctx.db.get(args.existingVisitorId);
      if (persisted && persisted.workspaceId === args.workspaceId) {
        const isOwnVisitor = persisted.sessionId === args.sessionId;
        const isVerifiedContact =
          verifiedUserId !== undefined && isContactOfVerifiedUser(persisted, verifiedUserId);
        if (!isOwnVisitor && !isVerifiedContact) {
          throw createError("PERMISSION_DENIED", "Visitor does not belong to this session");
        }
        visitor = persisted;
      }
    }

    if (!visitor && verifiedUserId) {
      visitor = await findVerifiedContact(ctx, {
        workspaceId: args.workspaceId,
        verifiedExternalUserId: verifiedUserId,
      });
    }

    if (!visitor) {
      const existingBySession = await ctx.db
        .query("visitors")
        .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
        .first();

      // A browser left signed in as another verified user does not hand its contact over
      const belongsToAnotherVerifiedUser =
        verifiedUserId !== undefined &&
        existingBySession?.identityVerified === true &&
        existingBySession.externalUserId !== verifiedUserId;

      if (
        existingBySession &&
        existingBySession.workspaceId === args.workspaceId &&
        !belongsToAnotherVerifiedUser
      ) {
        visitor = existingBySession;
      }
    }

    const identityPatch =
      identityCheck === "verified"
        ? { identityVerified: true, identityVerifiedAt: now }
        : identityCheck === "invalid"
          ? { identityVerified: false }
          : {};

    // Whether the contact had an e-mail or an external id before this session (webhooks, #34)
    const wasIdentified = isIdentifiedContact(visitor);
    const previousState = {
      email: visitor?.email,
      name: visitor?.name,
      externalUserId: visitor?.externalUserId,
    };
    const previousCustomAttributes = visitor?.customAttributes as
      | Record<string, unknown>
      | undefined;

    const patchCustomAttributes = sanitizeCustomAttributesPatch(
      args.customAttributes as Record<string, unknown> | undefined
    );

    if (visitor) {
      // An unverified user id replacing a verified one removes the verification
      const losesVerification =
        identityCheck !== "verified" &&
        visitor.identityVerified === true &&
        args.externalUserId !== undefined &&
        args.externalUserId !== visitor.externalUserId;

      const mergedCustomAttributes = patchCustomAttributes
        ? mergeCustomAttributes(visitor.customAttributes, patchCustomAttributes)
        : undefined;

      await ctx.db.patch(visitor._id, {
        sessionId: args.sessionId,
        lastSeenAt: now,
        ...(args.email && { email: args.email }),
        ...(args.name && { name: args.name }),
        ...(args.externalUserId && { externalUserId: args.externalUserId }),
        ...(args.location && { location: args.location }),
        ...(args.device && { device: args.device }),
        ...(args.referrer && { referrer: args.referrer }),
        ...(args.currentUrl && { currentUrl: args.currentUrl }),
        ...(mergedCustomAttributes !== undefined && { customAttributes: mergedCustomAttributes }),
        ...identityPatch,
        ...(losesVerification && { identityVerified: false }),
      });
      visitor = await ensureReadableId((await ctx.db.get(visitor._id)) as Doc<"visitors"> | null);
    } else {
      const initialCustomAttributes = mergeCustomAttributes(undefined, patchCustomAttributes);
      const id = await ctx.db.insert("visitors", {
        sessionId: args.sessionId,
        workspaceId: args.workspaceId,
        email: args.email,
        name: args.name,
        externalUserId: args.externalUserId,
        location: args.location,
        device: args.device,
        referrer: args.referrer,
        currentUrl: args.currentUrl,
        ...(initialCustomAttributes !== undefined && {
          customAttributes: initialCustomAttributes,
        }),
        firstSeenAt: now,
        lastSeenAt: now,
        createdAt: now,
        ...identityPatch,
      });
      visitor = await ensureReadableId((await ctx.db.get(id)) as Doc<"visitors"> | null);
    }

    if (!visitor) {
      throw new Error("Failed to create or retrieve visitor");
    }

    const stateChanges = collectStateChanges(previousState, {
      email: visitor.email,
      name: visitor.name,
      externalUserId: visitor.externalUserId,
    });
    const attributeChanges = collectCustomAttributeChanges(
      previousCustomAttributes,
      patchCustomAttributes
    );

    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: args.workspaceId,
      visitorId: visitor._id,
      source: "visitor_state_changed",
      changes: stateChanges,
    });
    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: args.workspaceId,
      visitorId: visitor._id,
      source: "visitor_attribute_changed",
      changes: attributeChanges,
    });
    await emitContactIdentifiedIfNew(ctx, wasIdentified, visitor._id);

    const identityVerified = identityCheck === "verified";

    // 4. Create session record
    const lifetime = getSessionLifetime(workspace.sessionLifetimeMs);
    const token = generateSessionToken();
    const expiresAt = now + lifetime;
    const devicePlatform =
      mobileClientPlatform(args.clientPlatform, args.device?.platform) ?? args.device?.platform;
    const inferredClientType =
      args.clientType ??
      (devicePlatform === "ios" || devicePlatform === "android" ? "mobile_sdk" : "web_widget");

    await ctx.db.insert("widgetSessions", {
      token,
      visitorId: visitor._id,
      workspaceId: args.workspaceId,
      identityVerified,
      clientType: inferredClientType,
      clientVersion: args.clientVersion,
      clientIdentifier: args.clientIdentifier,
      origin: args.origin,
      currentUrl: args.currentUrl,
      devicePlatform,
      expiresAt,
      createdAt: now,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorType: "api",
      action: "auth.session.created",
      resourceType: "widgetSession",
      resourceId: visitor._id,
      metadata: {
        source: "widgetSessions.boot",
        identityVerified,
      },
    });

    return {
      visitor,
      sessionToken: token,
      expiresAt,
    };
  },
});

/**
 * Refresh mutation — issues a new token and invalidates the old one.
 * Rejects if the old token is expired.
 */
export const refresh = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", args.sessionToken))
      .first();

    if (!session) {
      throw createError("NOT_AUTHENTICATED", "Invalid session token");
    }

    const now = Date.now();

    if (session.expiresAt < now) {
      // Clean up the expired session
      await ctx.db.delete(session._id);
      throw createError("SESSION_EXPIRED", "Session expired: please re-boot");
    }

    // A read-only workspace's widget cannot extend its sessions: it stops within the lifetime
    if (!(await isWidgetAvailable(ctx, session.workspaceId))) {
      throw createError("WORKSPACE_READ_ONLY", "Widget unavailable");
    }

    const workspace = await ctx.db.get(session.workspaceId);
    const lifetime = getSessionLifetime(workspace?.sessionLifetimeMs);

    // Issue new token
    const newToken = generateSessionToken();
    const newExpiresAt = now + lifetime;

    await ctx.db.insert("widgetSessions", {
      token: newToken,
      visitorId: session.visitorId,
      workspaceId: session.workspaceId,
      identityVerified: session.identityVerified,
      expiresAt: newExpiresAt,
      createdAt: now,
    });

    // Invalidate old token
    await ctx.db.delete(session._id);

    await logAudit(ctx, {
      workspaceId: session.workspaceId,
      actorType: "api",
      action: "auth.session.created",
      resourceType: "widgetSession",
      resourceId: session.visitorId,
      metadata: {
        source: "widgetSessions.refresh",
        refreshed: true,
      },
    });

    return {
      sessionToken: newToken,
      expiresAt: newExpiresAt,
    };
  },
});

export const validateSessionToken = query({
  args: {
    workspaceId: v.id("workspaces"),
    sessionToken: v.string(),
    visitorId: v.optional(v.id("visitors")),
  },
  handler: async (ctx, args) => {
    try {
      const resolved = await resolveVisitorFromSession(ctx, {
        workspaceId: args.workspaceId,
        sessionToken: args.sessionToken,
      });

      if (args.visitorId && resolved.visitorId !== args.visitorId) {
        return {
          valid: false,
          reason: "Session token does not match visitor",
        };
      }

      return {
        valid: true,
        visitorId: resolved.visitorId,
        identityVerified: resolved.identityVerified,
      };
    } catch (error) {
      return {
        valid: false,
        reason: readErrorMessage(error, "Session token validation failed"),
      };
    }
  },
});

/**
 * Revoke mutation — immediately invalidates a session token.
 */
export const revoke = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", args.sessionToken))
      .first();

    if (session) {
      await ctx.db.delete(session._id);
      await logAudit(ctx, {
        workspaceId: session.workspaceId,
        actorType: "api",
        action: "auth.logout",
        resourceType: "widgetSession",
        resourceId: session.visitorId,
        metadata: {
          source: "widgetSessions.revoke",
        },
      });
    }

    return { success: true };
  },
});

/**
 * Scheduled cleanup — deletes all expired sessions.
 * Run periodically via cron or scheduler.
 */
export const cleanupExpiredSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    const expired = await ctx.db
      .query("widgetSessions")
      .withIndex("by_expires")
      .filter((q) => q.lt(q.field("expiresAt"), now))
      .take(1000);

    let deleted = 0;
    for (const session of expired) {
      await ctx.db.delete(session._id);
      deleted++;
    }

    return { deleted, hasMore: expired.length === 1000 };
  },
});

/**
 * Get signed session settings for a workspace (admin-facing).
 */
export const getSettings = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) return null;

    await requirePermission(ctx, user._id, args.workspaceId, "settings.security");

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) return null;

    return {
      sessionLifetimeMs: workspace.sessionLifetimeMs ?? DEFAULT_SESSION_LIFETIME_MS,
    };
  },
});

/**
 * Update signed session settings for a workspace (admin-facing).
 */
export const updateSettings = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    sessionLifetimeMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("PERMISSION_DENIED", "Unauthorized");
    }

    await requirePermission(ctx, user._id, args.workspaceId, "settings.security");

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    const updates: Record<string, unknown> = {};

    if (args.sessionLifetimeMs !== undefined) {
      // Clamp to valid range
      updates.sessionLifetimeMs = Math.max(
        MIN_SESSION_LIFETIME_MS,
        Math.min(MAX_SESSION_LIFETIME_MS, args.sessionLifetimeMs)
      );
    }

    await ctx.db.patch(args.workspaceId, updates);

    return { success: true };
  },
});

// Export constants for use in tests and widget client
export { DEFAULT_SESSION_LIFETIME_MS, REFRESH_THRESHOLD };
