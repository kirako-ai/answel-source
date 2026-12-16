import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { mutation } from "../_generated/server";
import { getAuthenticatedUserFromSession } from "../auth";
import { assertWorkspaceWritable } from "../billing/access";
import { authMutation } from "../lib/authWrappers";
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
  MERGE_REASON_MANUAL,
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
  resolveMergedEmailProvenance,
  sanitizeCustomAttributesPatch,
  scheduleSeriesTriggerChanges,
} from "./helpers";
import { createError, throwNotFound, throwPermissionDenied } from "../utils/errors";
import { normalizeEmail } from "../utils/strings";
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

export type MergeVisitorsResult = {
  targetVisitorId: Id<"visitors">;
  sourceVisitorId: Id<"visitors">;
  reassignedConversations: number;
  reassignedTickets: number;
  reassignedSessions: number;
  migratedPushTokens: number;
  reassignedEvents: number;
};

/**
 * Manually merge a duplicate source contact into a target contact sharing the same e-mail (#425).
 * Allowed only for workspace members with `data.delete` permission (the same permission as contact
 * deletion). Never alters automatic #269 rules; the team explicitly attests both contacts are the
 * same person.
 */
export const merge = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    sourceVisitorId: v.id("visitors"),
    targetVisitorId: v.id("visitors"),
  },
  permission: "data.delete",
  handler: async (ctx, args): Promise<MergeVisitorsResult> => {
    await assertWorkspaceWritable(ctx, args.workspaceId);

    if (args.sourceVisitorId === args.targetVisitorId) {
      throw createError("INVALID_INPUT", "Cannot merge a contact into itself");
    }

    const [source, target] = await Promise.all([
      ctx.db.get(args.sourceVisitorId),
      ctx.db.get(args.targetVisitorId),
    ]);
    if (!source) {
      throwNotFound("Source contact");
    }
    if (!target) {
      throwNotFound("Target contact");
    }
    if (source.workspaceId !== args.workspaceId || target.workspaceId !== args.workspaceId) {
      throwPermissionDenied();
    }

    const sourceEmail = source.email ? normalizeEmail(source.email) : "";
    const targetEmail = target.email ? normalizeEmail(target.email) : "";
    if (!sourceEmail || !targetEmail || sourceEmail !== targetEmail) {
      throw createError("INVALID_INPUT", "Contacts must share the same email address to be merged");
    }

    const now = Date.now();
    const targetReadableId = target.readableId ?? formatReadableVisitorId(target._id);
    const sourceReadableId = source.readableId ?? formatReadableVisitorId(source._id);

    const mergedEmailProvenance = resolveMergedEmailProvenance(target, source, targetEmail);
    const mergedEmail = mergedEmailProvenance ? targetEmail : target.email;

    const targetHasName = Boolean(target.name?.trim());
    const mergedName = targetHasName ? target.name : source.name;

    // Keep verified identity on the target; if the target is not verified and the source is,
    // carry over the source's verified identity so widget sessions keep resolving to the target.
    const preserveTargetVerified = target.identityVerified === true;
    const adoptSourceVerified = !preserveTargetVerified && source.identityVerified === true;
    const mergedExternalUserId = preserveTargetVerified
      ? target.externalUserId
      : adoptSourceVerified
        ? source.externalUserId
        : (target.externalUserId ?? source.externalUserId);

    const sourceCustomAttributes = source.customAttributes as Record<string, unknown> | undefined;
    const targetCustomAttributes = target.customAttributes as Record<string, unknown> | undefined;
    const mergedCustomAttributes = mergeCustomAttributes(
      sourceCustomAttributes,
      targetCustomAttributes
    );

    const firstSeenAt =
      target.firstSeenAt !== undefined && source.firstSeenAt !== undefined
        ? Math.min(target.firstSeenAt, source.firstSeenAt)
        : (target.firstSeenAt ?? source.firstSeenAt);
    const lastSeenAt =
      target.lastSeenAt !== undefined && source.lastSeenAt !== undefined
        ? Math.max(target.lastSeenAt, source.lastSeenAt)
        : (target.lastSeenAt ?? source.lastSeenAt);

    const stateChanges = collectStateChanges(
      {
        email: target.email,
        name: target.name,
        externalUserId: target.externalUserId,
      },
      {
        email: mergedEmail,
        name: mergedName,
        externalUserId: mergedExternalUserId,
      }
    );
    const attributeChanges = collectCustomAttributeChanges(
      targetCustomAttributes,
      mergedCustomAttributes
    );

    const transferSummary = await reassignVisitorLinksBeforeDeletion(ctx, {
      workspaceId: args.workspaceId,
      sourceVisitorId: source._id,
      targetVisitorId: target._id,
      now,
    });

    await ctx.db.patch(target._id, {
      ...(target.readableId ? {} : { readableId: targetReadableId }),
      ...(mergedEmail !== target.email && mergedEmail !== undefined ? { email: mergedEmail } : {}),
      ...(mergedEmailProvenance ? { emailProvenance: mergedEmailProvenance } : {}),
      ...(!targetHasName && source.name ? { name: source.name } : {}),
      ...(adoptSourceVerified
        ? {
            ...(source.externalUserId ? { externalUserId: source.externalUserId } : {}),
            identityVerified: true,
            ...(source.identityVerifiedAt !== undefined
              ? { identityVerifiedAt: source.identityVerifiedAt }
              : {}),
          }
        : !preserveTargetVerified && !target.externalUserId && source.externalUserId
          ? { externalUserId: source.externalUserId }
          : {}),
      ...(!target.location && source.location ? { location: source.location } : {}),
      ...(!target.device && source.device ? { device: source.device } : {}),
      ...(!target.referrer && source.referrer ? { referrer: source.referrer } : {}),
      ...(!target.currentUrl && source.currentUrl ? { currentUrl: source.currentUrl } : {}),
      ...(!target.language && source.language ? { language: source.language } : {}),
      ...(firstSeenAt !== undefined && firstSeenAt !== target.firstSeenAt ? { firstSeenAt } : {}),
      ...(lastSeenAt !== undefined && lastSeenAt !== target.lastSeenAt ? { lastSeenAt } : {}),
      ...(mergedCustomAttributes !== undefined ? { customAttributes: mergedCustomAttributes } : {}),
    });

    await reassignContactEventsOnMerge(ctx, source._id, target._id);
    await ctx.db.delete(source._id);

    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: args.workspaceId,
      visitorId: target._id,
      source: "visitor_state_changed",
      changes: stateChanges,
    });
    await scheduleSeriesTriggerChanges(ctx, {
      workspaceId: args.workspaceId,
      visitorId: target._id,
      source: "visitor_attribute_changed",
      changes: attributeChanges,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "visitor.merged",
      resourceType: "visitor",
      resourceId: target._id,
      metadata: {
        sourceVisitorId: source._id,
        sourceVisitorReadableId: sourceReadableId,
        targetVisitorId: target._id,
        targetVisitorReadableId: targetReadableId,
        workspaceId: args.workspaceId,
        reason: MERGE_REASON_MANUAL,
        mergedAt: now,
        reassignedConversations: transferSummary.reassignedConversations,
        reassignedTickets: transferSummary.reassignedTickets,
        reassignedSessions: transferSummary.reassignedSessions,
        migratedPushTokens: transferSummary.migratedPushTokens,
        reassignedEvents: transferSummary.reassignedEvents,
      },
    });

    return {
      targetVisitorId: target._id,
      sourceVisitorId: source._id,
      ...transferSummary,
    };
  },
});
