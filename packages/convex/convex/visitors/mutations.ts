import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { getAuthenticatedUserFromSession } from "../auth";
import { hasPermission } from "../permissions";
import {
  clientPlatformValidator,
  platformForOriginCheck,
  requireValidOrigin,
} from "../originValidation";
import { resolveVisitorFromSession } from "../widgetSessions";
import { checkIdentityHash, type IdentityHashCheck } from "../identityVerification";
import { logAudit } from "../auditLogs";
import {
  emitContactIdentifiedIfNew,
  isIdentifiedContact,
  reassignContactEventsOnMerge,
} from "../webhooks/emit";
import {
  MERGE_REASON_VERIFIED_IDENTITY,
  collectCustomAttributeChanges,
  collectStateChanges,
  customAttributesValidator,
  deviceValidator,
  findVerifiedContact,
  formatReadableVisitorId,
  locationValidator,
  mergeCustomAttributes,
  reassignVisitorLinksBeforeDeletion,
  sanitizeCustomAttributesPatch,
  scheduleSeriesTriggerChanges,
} from "./helpers";
import { createError } from "../utils/errors";
import { toWidgetLanguage } from "@answel/types";

export const identify = mutation({
  args: {
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    externalUserId: v.optional(v.string()),
    userHash: v.optional(v.string()), // HMAC-SHA256 hash for identity verification
    location: locationValidator,
    device: deviceValidator,
    referrer: v.optional(v.string()),
    currentUrl: v.optional(v.string()),
    customAttributes: v.optional(customAttributesValidator),
    origin: v.optional(v.string()),
    clientPlatform: clientPlatformValidator,
  },
  handler: async (ctx, args) => {
    // The session token is the only proof of who is calling (#264). The visitor is the session's,
    // whatever `visitorId` the client sends (it can be stale after a merge).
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
    const { visitorId: resolvedVisitorId } = await resolveVisitorFromSession(ctx, {
      sessionToken: args.sessionToken,
      workspaceId: session.workspaceId,
    });

    const visitor = await ctx.db.get(resolvedVisitorId);
    if (!visitor) {
      throw createError("NOT_FOUND", "Visitor not found");
    }
    if (!visitor.readableId) {
      await ctx.db.patch(resolvedVisitorId, {
        readableId: formatReadableVisitorId(resolvedVisitorId),
      });
    }
    await requireValidOrigin(
      ctx,
      visitor.workspaceId,
      args.origin,
      await platformForOriginCheck(ctx, {
        origin: args.origin,
        clientPlatform: args.clientPlatform,
        devicePlatform: args.device?.platform,
        sessionToken: args.sessionToken,
      })
    );

    const now = Date.now();

    const workspace = await ctx.db.get(visitor.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    // Verify identity if userHash is provided (task 5.5)
    let identityCheck: IdentityHashCheck | null = null;
    if (args.externalUserId && args.userHash) {
      identityCheck = await checkIdentityHash(workspace, args.externalUserId, args.userHash);
      if (identityCheck === "invalid" && workspace.identityVerificationMode === "required") {
        throw createError("NOT_AUTHENTICATED", "Identity verification failed");
      }
    } else if (args.externalUserId && !args.userHash) {
      // userId provided without userHash — reject in required mode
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

    const identityPatch =
      identityCheck === "verified"
        ? { identityVerified: true, identityVerifiedAt: now }
        : identityCheck === "invalid"
          ? { identityVerified: false }
          : {};

    // Only a verified identity merges this visitor into an existing contact (#264). A typed e-mail
    // stays on this visitor: the team sees both profiles, the visitor sees only its own conversations.
    if (identityCheck === "verified" && args.externalUserId) {
      const sourceVisitorId = resolvedVisitorId;
      const canonicalContact = await findVerifiedContact(ctx, {
        workspaceId: visitor.workspaceId,
        verifiedExternalUserId: args.externalUserId,
        excludeVisitorId: sourceVisitorId,
      });

      if (canonicalContact) {
        const sourceCustomAttributes = visitor.customAttributes as
          | Record<string, unknown>
          | undefined;
        const canonicalCustomAttributes = canonicalContact.customAttributes as
          | Record<string, unknown>
          | undefined;
        const patchCustomAttributes = sanitizeCustomAttributesPatch(
          args.customAttributes as Record<string, unknown> | undefined
        );
        const mergedSourceAndCanonical = mergeCustomAttributes(
          sourceCustomAttributes,
          canonicalCustomAttributes
        );
        const mergedCustomAttributes = mergeCustomAttributes(
          mergedSourceAndCanonical,
          patchCustomAttributes
        );
        const canonicalReadableId =
          canonicalContact.readableId ?? formatReadableVisitorId(canonicalContact._id);

        const stateChanges = collectStateChanges(
          {
            email: canonicalContact.email,
            name: canonicalContact.name,
            externalUserId: canonicalContact.externalUserId,
          },
          {
            email: args.email ?? canonicalContact.email ?? visitor.email,
            name: args.name ?? canonicalContact.name ?? visitor.name,
            externalUserId:
              args.externalUserId ?? canonicalContact.externalUserId ?? visitor.externalUserId,
          }
        );
        const attributeChanges = collectCustomAttributeChanges(canonicalCustomAttributes, {
          ...(patchCustomAttributes ?? {}),
          ...(mergedCustomAttributes ?? {}),
        });

        const transferSummary = await reassignVisitorLinksBeforeDeletion(ctx, {
          workspaceId: visitor.workspaceId,
          sourceVisitorId,
          targetVisitorId: canonicalContact._id,
          now,
        });

        await ctx.db.patch(canonicalContact._id, {
          ...(canonicalContact.readableId ? {} : { readableId: canonicalReadableId }),
          lastSeenAt: now,
          ...identityPatch,
          ...(args.email
            ? { email: args.email }
            : !canonicalContact.email && visitor.email
              ? { email: visitor.email }
              : {}),
          ...(args.name
            ? { name: args.name }
            : !canonicalContact.name && visitor.name
              ? { name: visitor.name }
              : {}),
          ...(args.externalUserId
            ? { externalUserId: args.externalUserId }
            : !canonicalContact.externalUserId && visitor.externalUserId
              ? { externalUserId: visitor.externalUserId }
              : {}),
          ...(args.location
            ? { location: args.location }
            : !canonicalContact.location && visitor.location
              ? { location: visitor.location }
              : {}),
          ...(args.device
            ? { device: args.device }
            : !canonicalContact.device && visitor.device
              ? { device: visitor.device }
              : {}),
          ...(args.referrer
            ? { referrer: args.referrer }
            : !canonicalContact.referrer && visitor.referrer
              ? { referrer: visitor.referrer }
              : {}),
          ...(args.currentUrl
            ? { currentUrl: args.currentUrl }
            : !canonicalContact.currentUrl && visitor.currentUrl
              ? { currentUrl: visitor.currentUrl }
              : {}),
          ...(mergedCustomAttributes !== undefined && {
            customAttributes: mergedCustomAttributes,
          }),
        });

        // Their webhook events go with them, to be erased with the contact (#34)
        await reassignContactEventsOnMerge(ctx, sourceVisitorId, canonicalContact._id);
        await ctx.db.delete(sourceVisitorId);

        await scheduleSeriesTriggerChanges(ctx, {
          workspaceId: visitor.workspaceId,
          visitorId: canonicalContact._id,
          source: "visitor_state_changed",
          changes: stateChanges,
        });
        await scheduleSeriesTriggerChanges(ctx, {
          workspaceId: visitor.workspaceId,
          visitorId: canonicalContact._id,
          source: "visitor_attribute_changed",
          changes: attributeChanges,
        });

        await logAudit(ctx, {
          workspaceId: visitor.workspaceId,
          actorType: "api",
          action: "visitor.merged",
          resourceType: "visitor",
          resourceId: canonicalContact._id,
          metadata: {
            sourceVisitorId,
            sourceVisitorReadableId: visitor.readableId ?? formatReadableVisitorId(sourceVisitorId),
            targetVisitorId: canonicalContact._id,
            targetVisitorReadableId: canonicalReadableId,
            workspaceId: visitor.workspaceId,
            reason: MERGE_REASON_VERIFIED_IDENTITY,
            mergedAt: now,
            reassignedConversations: transferSummary.reassignedConversations,
            reassignedSessions: transferSummary.reassignedSessions,
            migratedPushTokens: transferSummary.migratedPushTokens,
            reassignedEvents: transferSummary.reassignedEvents,
          },
        });

        return await ctx.db.get(canonicalContact._id);
      }
    }

    const wasIdentified = isIdentifiedContact(visitor);
    const stateChanges = collectStateChanges(
      {
        email: visitor.email,
        name: visitor.name,
        externalUserId: visitor.externalUserId,
      },
      {
        email: args.email ?? visitor.email,
        name: args.name ?? visitor.name,
        externalUserId: args.externalUserId ?? visitor.externalUserId,
      }
    );
    const patchCustomAttributes = sanitizeCustomAttributesPatch(
      args.customAttributes as Record<string, unknown> | undefined
    );
    const mergedCustomAttributes = patchCustomAttributes
      ? mergeCustomAttributes(
          visitor.customAttributes as Record<string, unknown> | undefined,
          patchCustomAttributes
        )
      : undefined;
    const attributeChanges = collectCustomAttributeChanges(
      visitor.customAttributes as Record<string, unknown> | undefined,
      patchCustomAttributes
    );

    // An unverified user id replacing a verified one removes the verification
    const losesVerification =
      identityCheck !== "verified" &&
      visitor.identityVerified === true &&
      args.externalUserId !== undefined &&
      args.externalUserId !== visitor.externalUserId;

    await ctx.db.patch(resolvedVisitorId, {
      lastSeenAt: now,
      ...identityPatch,
      ...(losesVerification && { identityVerified: false }),
      ...(args.email && { email: args.email }),
      ...(args.name && { name: args.name }),
      ...(args.externalUserId && { externalUserId: args.externalUserId }),
      ...(args.location && { location: args.location }),
      ...(args.device && { device: args.device }),
      ...(args.referrer && { referrer: args.referrer }),
      ...(args.currentUrl && { currentUrl: args.currentUrl }),
      ...(mergedCustomAttributes !== undefined && {
        customAttributes: mergedCustomAttributes,
      }),
    });

    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: visitor.workspaceId,
      visitorId: resolvedVisitorId,
      source: "visitor_state_changed",
      changes: stateChanges,
    });
    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: visitor.workspaceId,
      visitorId: resolvedVisitorId,
      source: "visitor_attribute_changed",
      changes: attributeChanges,
    });
    await emitContactIdentifiedIfNew(ctx, wasIdentified, resolvedVisitorId);

    return await ctx.db.get(resolvedVisitorId);
  },
});

export const updateLocation = mutation({
  args: {
    visitorId: v.id("visitors"),
    sessionToken: v.optional(v.string()),
    location: v.object({
      city: v.optional(v.string()),
      region: v.optional(v.string()),
      country: v.optional(v.string()),
      countryCode: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      throw createError("NOT_FOUND", "Visitor not found");
    }

    const authUser = await getAuthenticatedUserFromSession(ctx);
    if (authUser) {
      const canRead = await hasPermission(ctx, authUser._id, visitor.workspaceId, "users.read");
      if (!canRead) {
        throw createError("PERMISSION_DENIED", "Permission denied");
      }
    } else {
      const resolved = await resolveVisitorFromSession(ctx, {
        sessionToken: args.sessionToken,
        workspaceId: visitor.workspaceId,
      });
      if (resolved.visitorId !== args.visitorId) {
        throw createError(
          "PERMISSION_DENIED",
          "Not authorized to update location for this visitor"
        );
      }
    }

    await ctx.db.patch(args.visitorId, {
      location: args.location,
      lastSeenAt: Date.now(),
    });
  },
});

/**
 * Records the language the widget speaks to the visitor (#22), for automatic translation (#69)
 * and the visitor agent. The widget picks it; only the four widget languages are accepted.
 */
export const setLanguage = mutation({
  args: {
    visitorId: v.id("visitors"),
    sessionToken: v.optional(v.string()),
    language: v.string(),
  },
  handler: async (ctx, args) => {
    const language = toWidgetLanguage(args.language);
    if (!language || language !== args.language) {
      throw createError("INVALID_INPUT", "Unsupported language");
    }

    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor) {
      throw createError("NOT_FOUND", "Visitor not found");
    }

    const resolved = await resolveVisitorFromSession(ctx, {
      sessionToken: args.sessionToken,
      workspaceId: visitor.workspaceId,
    });
    if (resolved.visitorId !== args.visitorId) {
      throw createError("PERMISSION_DENIED", "Not authorized to update this visitor");
    }

    if (visitor.language !== language) {
      await ctx.db.patch(args.visitorId, { language });
    }
  },
});

export const heartbeat = mutation({
  args: {
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    origin: v.optional(v.string()),
    clientPlatform: clientPlatformValidator,
  },
  handler: async (ctx, args) => {
    let resolvedVisitorId = args.visitorId;

    if (args.sessionToken && resolvedVisitorId) {
      const visitor = await ctx.db.get(resolvedVisitorId);
      if (visitor) {
        try {
          const resolved = await resolveVisitorFromSession(ctx, {
            sessionToken: args.sessionToken,
            workspaceId: visitor.workspaceId,
          });
          resolvedVisitorId = resolved.visitorId;
        } catch {
          return; // Silently fail for heartbeat
        }
      }
    }

    if (!resolvedVisitorId) {
      return;
    }

    const visitor = await ctx.db.get(resolvedVisitorId);
    if (!visitor) {
      return;
    }
    await requireValidOrigin(
      ctx,
      visitor.workspaceId,
      args.origin,
      await platformForOriginCheck(ctx, {
        origin: args.origin,
        clientPlatform: args.clientPlatform,
        sessionToken: args.sessionToken,
      })
    );
    await ctx.db.patch(resolvedVisitorId, {
      lastSeenAt: Date.now(),
    });
  },
});
