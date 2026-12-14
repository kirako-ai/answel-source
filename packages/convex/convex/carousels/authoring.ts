import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { assertValidAudience } from "../audienceRules";
import { authMutation, authQuery } from "../lib/authWrappers";
import { audienceRulesOrSegmentValidator, audienceRulesUpdateValidator } from "../validators";
import {
  assertValidStatusTransition,
  normalizeCarouselScreens,
  validateCarouselScreens,
  type CarouselScreen,
} from "./helpers";
import { createError } from "../utils/errors";

const screenValidator = v.object({
  id: v.string(),
  title: v.optional(v.string()),
  body: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  buttons: v.optional(
    v.array(
      v.object({
        text: v.string(),
        action: v.union(
          v.literal("url"),
          v.literal("dismiss"),
          v.literal("next"),
          v.literal("deeplink")
        ),
        url: v.optional(v.string()),
        deepLink: v.optional(v.string()),
      })
    )
  ),
});

export const create = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    screens: v.array(screenValidator),
    targeting: v.optional(audienceRulesOrSegmentValidator),
    priority: v.optional(v.number()),
  },
  permission: "settings.workspace",
  handler: async (ctx, args) => {
    await assertValidAudience(ctx, args.targeting, args.workspaceId);

    const normalizedName = args.name.trim();
    if (!normalizedName) {
      throw createError("INVALID_INPUT", "Carousel name is required.");
    }

    const validatedScreens = validateCarouselScreens(args.screens);

    const now = Date.now();
    return await ctx.db.insert("carousels", {
      workspaceId: args.workspaceId,
      name: normalizedName,
      screens: validatedScreens,
      targeting: args.targeting,
      priority: args.priority,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = authMutation({
  args: {
    id: v.id("carousels"),
    name: v.optional(v.string()),
    screens: v.optional(v.array(screenValidator)),
    targeting: v.optional(audienceRulesUpdateValidator),
    priority: v.optional(v.number()),
  },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const { id, targeting, ...updates } = args;
    const existing = (await ctx.db.get(id)) as Doc<"carousels"> | null;
    if (!existing) {
      throw createError("NOT_FOUND", "Carousel not found");
    }

    await assertValidAudience(ctx, args.targeting, existing.workspaceId);

    const normalizedUpdates: {
      name?: string;
      screens?: CarouselScreen[];
      priority?: number;
    } = {
      ...updates,
    };

    if (typeof args.name === "string") {
      const normalizedName = args.name.trim();
      if (!normalizedName) {
        throw createError("INVALID_INPUT", "Carousel name is required.");
      }
      normalizedUpdates.name = normalizedName;
    }

    if (args.screens !== undefined) {
      normalizedUpdates.screens = validateCarouselScreens(args.screens);
    } else {
      const normalizedExistingScreens = normalizeCarouselScreens(existing.screens);
      if (JSON.stringify(existing.screens) !== JSON.stringify(normalizedExistingScreens)) {
        normalizedUpdates.screens = validateCarouselScreens(normalizedExistingScreens);
      }
    }

    await ctx.db.patch(id, {
      ...normalizedUpdates,
      // The editor saves `targeting`; it replaces any older `audienceRules`. Null removes it.
      ...(targeting !== undefined
        ? { targeting: targeting ?? undefined, audienceRules: undefined }
        : {}),
      updatedAt: Date.now(),
    });
    return id;
  },
});

export const list = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.optional(
      v.union(v.literal("draft"), v.literal("active"), v.literal("paused"), v.literal("archived"))
    ),
  },
  permission: "settings.workspace",
  // A member without the permission gets an empty list, not an error (#317).
  deniedResult: [],
  handler: async (ctx, args) => {
    let carousels;

    if (args.status) {
      carousels = await ctx.db
        .query("carousels")
        .withIndex("by_workspace_status", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("status", args.status!)
        )
        .collect();
    } else {
      carousels = await ctx.db
        .query("carousels")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .collect();
    }

    return carousels
      .map((carousel) => ({
        ...carousel,
        screens: normalizeCarouselScreens(carousel.screens),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const get = authQuery({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  allowMissingWorkspace: true,
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = await ctx.db.get(args.id);
    if (!carousel) {
      return null;
    }
    return {
      ...carousel,
      screens: normalizeCarouselScreens(carousel.screens),
    };
  },
});

export const remove = authMutation({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    if (!carousel) {
      throw createError("NOT_FOUND", "Carousel not found");
    }

    const impressions = await ctx.db
      .query("carouselImpressions")
      .withIndex("by_carousel", (q) => q.eq("carouselId", args.id))
      .collect();

    for (const impression of impressions) {
      await ctx.db.delete(impression._id);
    }

    await ctx.db.delete(args.id);
  },
});

export const activate = authMutation({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    if (!carousel) {
      throw createError("NOT_FOUND", "Carousel not found");
    }
    await setCarouselStatus(ctx, carousel, "active");
  },
});

export const pause = authMutation({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    if (!carousel) {
      throw createError("NOT_FOUND", "Carousel not found");
    }
    await setCarouselStatus(ctx, carousel, "paused");
  },
});

export const archive = authMutation({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    if (!carousel) {
      throw createError("NOT_FOUND", "Carousel not found");
    }
    await setCarouselStatus(ctx, carousel, "archived");
  },
});

export const duplicate = authMutation({
  args: { id: v.id("carousels") },
  permission: "settings.workspace",
  resolveWorkspaceId: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    return carousel?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const carousel = (await ctx.db.get(args.id)) as Doc<"carousels"> | null;
    if (!carousel) {
      throw createError("NOT_FOUND", "Carousel not found");
    }

    const normalizedScreens = normalizeCarouselScreens(carousel.screens);
    const validatedScreens = validateCarouselScreens(normalizedScreens);

    const now = Date.now();
    return await ctx.db.insert("carousels", {
      workspaceId: carousel.workspaceId,
      name: `${carousel.name} (Copy)`,
      screens: validatedScreens,
      targeting: carousel.targeting,
      priority: carousel.priority,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

/**
 * Activates, pauses or archives a carousel, along the allowed transitions; an active carousel
 * needs valid screens. Shared with the public API (#33). The caller checks the permission.
 */
export async function setCarouselStatus(
  ctx: MutationCtx,
  carousel: Doc<"carousels">,
  status: "active" | "paused" | "archived"
): Promise<void> {
  assertValidStatusTransition(carousel.status, status);
  if (status === "active") {
    validateCarouselScreens(carousel.screens);
  }
  await ctx.db.patch(carousel._id, { status, updatedAt: Date.now() });
}
