import { v } from "convex/values";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { authMutation } from "./lib/authWrappers";
import { evaluateRule, type AudienceRule } from "./audienceRules";
import { isPublicArticle } from "./lib/unifiedArticles";
import { requirePermission } from "./permissions";
import { generateSlug, ensureUniqueSlug } from "./utils/strings";
import { resolveVisitorFromSession } from "./widgetSessions";
import { createError } from "./utils/errors";
import {
  getHelpCenterDefaultLanguage,
  helpCenterLanguageValidator,
  localizeCollection,
  pickHelpCenterLanguage,
  type HelpCenterLanguage,
} from "./lib/helpCenterLanguages";

const MAX_COLLECTION_NAME_LENGTH = 200;

type HelpCenterAccessPolicy = "public" | "restricted";

async function canReadHelpCenterCollections(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  userId?: Id<"users">
) {
  if (userId) {
    await requirePermission(ctx, userId, workspaceId, "articles.read");
    return true;
  }

  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    return false;
  }

  const policy =
    (workspace.helpCenterAccessPolicy as HelpCenterAccessPolicy | undefined) ?? "public";
  return policy === "public";
}

function articleIsReadableOnVisitorSurface(
  article: Pick<Doc<"articles">, "visibility" | "status">
) {
  return isPublicArticle(article) && article.status === "published";
}

async function resolveWidgetHelpCenterVisitor(
  ctx: QueryCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  }
): Promise<Doc<"visitors"> | null> {
  const authUser = await getAuthenticatedUserFromSession(ctx);
  let resolvedVisitorId = args.visitorId;

  if (authUser) {
    await requirePermission(ctx, authUser._id, args.workspaceId, "articles.read");
    if (!resolvedVisitorId) {
      return null;
    }
  } else {
    const resolved = await resolveVisitorFromSession(ctx, {
      sessionToken: args.sessionToken,
      workspaceId: args.workspaceId,
    });
    if (args.visitorId && args.visitorId !== resolved.visitorId) {
      throw createError("PERMISSION_DENIED", "Not authorized to list collections for this visitor");
    }
    resolvedVisitorId = resolved.visitorId;
  }

  if (!resolvedVisitorId) {
    return null;
  }

  const visitor = await ctx.db.get(resolvedVisitorId);
  if (!visitor || visitor.workspaceId !== args.workspaceId) {
    return null;
  }

  return visitor;
}

export const create = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    parentId: v.optional(v.id("collections")),
  },
  permission: "articles.create",
  handler: async (ctx, args) => {
    return await createCollection(ctx, args.workspaceId, args);
  },
});

export const update = authMutation({
  args: {
    id: v.id("collections"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    parentId: v.optional(v.union(v.id("collections"), v.null())),
    // Names and descriptions in the other help center languages (#189). Replaces the list;
    // an entry with an empty name removes that language.
    translations: v.optional(
      v.array(
        v.object({
          language: helpCenterLanguageValidator,
          name: v.string(),
          description: v.optional(v.string()),
        })
      )
    ),
  },
  permission: "articles.create",
  resolveWorkspaceId: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    return collection?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    if (!collection) {
      throw createError("NOT_FOUND", "Collection not found");
    }
    await updateCollection(ctx, collection, args);
    return args.id;
  },
});

export const remove = authMutation({
  args: {
    id: v.id("collections"),
  },
  permission: "articles.create",
  resolveWorkspaceId: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    return collection?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    if (!collection) {
      throw createError("NOT_FOUND", "Collection not found");
    }
    await removeCollection(ctx, collection);
    return { success: true };
  },
});

export const get = query({
  args: {
    id: v.optional(v.id("collections")),
    slug: v.optional(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
  },
  handler: async (ctx, args) => {
    const authUser = await getAuthenticatedUserFromSession(ctx);
    const collectionById = args.id ? await ctx.db.get(args.id) : null;
    const resolvedWorkspaceId = collectionById?.workspaceId ?? args.workspaceId;

    if (!resolvedWorkspaceId) {
      return null;
    }

    const canRead = await canReadHelpCenterCollections(ctx, resolvedWorkspaceId, authUser?._id);
    if (!canRead) {
      return null;
    }

    if (collectionById) {
      return collectionById;
    }

    const slug = args.slug;
    if (slug) {
      return await ctx.db
        .query("collections")
        .withIndex("by_slug", (q) => q.eq("workspaceId", resolvedWorkspaceId).eq("slug", slug))
        .first();
    }
    return null;
  },
});

export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    parentId: v.optional(v.id("collections")),
    publicOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const authUser = await getAuthenticatedUserFromSession(ctx);
    const canRead = await canReadHelpCenterCollections(ctx, args.workspaceId, authUser?._id);
    if (!canRead) {
      return [];
    }

    const collections = await ctx.db
      .query("collections")
      .withIndex("by_parent", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("parentId", args.parentId)
      )
      .collect();

    const enriched = await Promise.all(
      collections.map(async (collection) => {
        const articles = await ctx.db
          .query("articles")
          .withIndex("by_workspace_and_collection", (q) =>
            q.eq("workspaceId", collection.workspaceId).eq("collectionId", collection._id)
          )
          .collect();

        const publishedCount = articles.filter(
          (article) => isPublicArticle(article) && article.status === "published"
        ).length;

        return {
          ...collection,
          articleCount: articles.length,
          publishedArticleCount: publishedCount,
        };
      })
    );

    const sorted = enriched.sort((a, b) => a.order - b.order);
    if (authUser && !args.publicOnly) {
      return sorted;
    }

    return sorted.filter((collection) => collection.publishedArticleCount > 0);
  },
});

export const listHierarchy = query({
  args: {
    workspaceId: v.id("workspaces"),
    publicOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const authUser = await getAuthenticatedUserFromSession(ctx);
    const canRead = await canReadHelpCenterCollections(ctx, args.workspaceId, authUser?._id);
    if (!canRead) {
      return [];
    }

    const allCollections = await ctx.db
      .query("collections")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const enriched = await Promise.all(
      allCollections.map(async (collection) => {
        const articles = await ctx.db
          .query("articles")
          .withIndex("by_workspace_and_collection", (q) =>
            q.eq("workspaceId", collection.workspaceId).eq("collectionId", collection._id)
          )
          .collect();

        const publishedCount = articles.filter(
          (article) => isPublicArticle(article) && article.status === "published"
        ).length;

        return {
          ...collection,
          articleCount: articles.length,
          publishedArticleCount: publishedCount,
        };
      })
    );

    const sorted = enriched.sort((a, b) => a.order - b.order);
    if (authUser && !args.publicOnly) {
      return sorted;
    }

    return sorted.filter((collection) => collection.publishedArticleCount > 0);
  },
});

export const listHierarchyForVisitor = query({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    // The widget's language (#22): collection names in that language when translated (#189).
    language: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const visitor = await resolveWidgetHelpCenterVisitor(ctx, args);
    if (!visitor) {
      return [];
    }

    const allCollections = await ctx.db
      .query("collections")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const collectionMap = new Map(
      allCollections.map((collection) => [collection._id, collection] as const)
    );

    const publishedArticles = await ctx.db
      .query("articles")
      .withIndex("by_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "published")
      )
      .collect();

    const visibleArticles: Doc<"articles">[] = [];
    for (const article of publishedArticles) {
      if (!articleIsReadableOnVisitorSurface(article)) {
        continue;
      }

      const matches = await evaluateRule(
        ctx,
        article.audienceRules as AudienceRule | undefined,
        visitor
      );
      if (matches) {
        visibleArticles.push(article);
      }
    }

    const directVisibleCollectionIds = new Set(
      visibleArticles
        .map((article) => article.collectionId)
        .filter((value): value is Id<"collections"> => Boolean(value))
    );
    const visibleCollectionIds = new Set<Id<"collections">>();

    for (const collectionId of directVisibleCollectionIds) {
      let cursor: Id<"collections"> | undefined = collectionId;
      while (cursor && !visibleCollectionIds.has(cursor)) {
        visibleCollectionIds.add(cursor);
        cursor = collectionMap.get(cursor)?.parentId;
      }
    }

    const workspace = await ctx.db.get(args.workspaceId);
    const defaultLanguage = getHelpCenterDefaultLanguage(workspace);
    const language = pickHelpCenterLanguage([args.language, visitor.language], defaultLanguage);

    return allCollections
      .filter((collection) => visibleCollectionIds.has(collection._id))
      .map((collection) => {
        const visibleArticleCount = visibleArticles.filter(
          (article) => article.collectionId === collection._id
        ).length;
        return {
          ...localizeCollection(collection, language, defaultLanguage),
          articleCount: visibleArticleCount,
          publishedArticleCount: visibleArticleCount,
        };
      })
      .sort((a, b) => a.order - b.order);
  },
});

export const reorder = authMutation({
  args: {
    id: v.id("collections"),
    newOrder: v.number(),
  },
  permission: "articles.create",
  resolveWorkspaceId: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    return collection?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const collection = await ctx.db.get(args.id);
    if (!collection) {
      throw createError("NOT_FOUND", "Collection not found");
    }

    await ctx.db.patch(args.id, {
      order: args.newOrder,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

// Shared by the mutations above and the public API (#33). The caller checks the permission.

export async function createCollection(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  input: { name: string; description?: string; icon?: string; parentId?: Id<"collections"> }
): Promise<Id<"collections">> {
  const now = Date.now();
  const baseSlug = generateSlug(input.name);
  const slug = await ensureUniqueSlug(ctx.db, "collections", workspaceId, baseSlug);

  const collections = await ctx.db
    .query("collections")
    .withIndex("by_parent", (q) =>
      q.eq("workspaceId", workspaceId).eq("parentId", input.parentId)
    )
    .collect();
  const maxOrder = collections.reduce((max, c) => Math.max(max, c.order), 0);

  const collectionId = await ctx.db.insert("collections", {
    workspaceId,
    name: input.name,
    slug,
    description: input.description,
    icon: input.icon,
    parentId: input.parentId,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  });

  return collectionId;
}

export async function updateCollection(
  ctx: MutationCtx,
  collection: Doc<"collections">,
  input: {
    name?: string;
    description?: string;
    icon?: string;
    parentId?: Id<"collections"> | null;
    translations?: Array<{ language: HelpCenterLanguage; name: string; description?: string }>;
  }
): Promise<void> {
  const updates: {
    name?: string;
    slug?: string;
    description?: string;
    icon?: string;
    parentId?: Id<"collections"> | undefined;
    translations?: Doc<"collections">["translations"];
    updatedAt: number;
  } = {
    updatedAt: Date.now(),
  };

  if (input.name !== undefined && input.name !== collection.name) {
    updates.name = input.name;
    const baseSlug = generateSlug(input.name);
    updates.slug = await ensureUniqueSlug(
      ctx.db,
      "collections",
      collection.workspaceId,
      baseSlug,
      collection._id
    );
  }

  if (input.description !== undefined) {
    updates.description = input.description;
  }

  if (input.icon !== undefined) {
    updates.icon = input.icon;
  }

  if (input.parentId !== undefined) {
    if (input.parentId === collection._id) {
      throw createError("CONFLICT", "Collection cannot be its own parent");
    }

    if (input.parentId !== null) {
      const parentCollection = await ctx.db.get(input.parentId);
      if (!parentCollection || parentCollection.workspaceId !== collection.workspaceId) {
        throw createError("NOT_FOUND", "Parent collection not found");
      }

      let cursor: Id<"collections"> | undefined = parentCollection.parentId;
      const seen = new Set<string>([parentCollection._id]);

      while (cursor && !seen.has(cursor)) {
        if (cursor === collection._id) {
          throw createError("CONFLICT", "Collection cannot be moved into its own descendant");
        }

        seen.add(cursor);
        const ancestor = await ctx.db.get(cursor);
        if (!ancestor || ancestor.workspaceId !== collection.workspaceId) {
          break;
        }
        cursor = ancestor.parentId;
      }
    }

    updates.parentId = input.parentId ?? undefined;
  }

  if (input.translations !== undefined) {
    const workspace = await ctx.db.get(collection.workspaceId);
    const defaultLanguage = getHelpCenterDefaultLanguage(workspace);
    const byLanguage = new Map<string, NonNullable<Doc<"collections">["translations"]>[number]>();
    for (const entry of input.translations) {
      const name = entry.name.trim();
      if (entry.language === defaultLanguage || !name) {
        continue;
      }
      if (name.length > MAX_COLLECTION_NAME_LENGTH) {
        throw createError("INVALID_INPUT", "Collection name is too long");
      }
      const description = entry.description?.trim();
      byLanguage.set(entry.language, {
        language: entry.language,
        name,
        ...(description ? { description } : {}),
      });
    }
    updates.translations = byLanguage.size > 0 ? [...byLanguage.values()] : undefined;
  }

  await ctx.db.patch(collection._id, updates);
}

/** Deletes an empty collection: refused while it holds collections or articles. */
export async function removeCollection(
  ctx: MutationCtx,
  collection: Doc<"collections">
): Promise<void> {
  const childCollections = await ctx.db
    .query("collections")
    .withIndex("by_parent", (q) =>
      q.eq("workspaceId", collection.workspaceId).eq("parentId", collection._id)
    )
    .collect();

  if (childCollections.length > 0) {
    throw createError("CONFLICT", "Cannot delete collection with child collections");
  }

  const articles = await ctx.db
    .query("articles")
    .withIndex("by_workspace_and_collection", (q) =>
      q.eq("workspaceId", collection.workspaceId).eq("collectionId", collection._id)
    )
    .collect();

  if (articles.length > 0) {
    throw createError("CONFLICT", "Cannot delete collection with articles");
  }

  await ctx.db.delete(collection._id);
}
