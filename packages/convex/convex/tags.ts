import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission, requirePermission } from "./permissions";
import { createError } from "./utils/errors";
import { applyConversationTag, removeConversationTag } from "./lib/conversationTagging";

export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }
    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "conversations.read");
    if (!canRead) {
      return [];
    }

    return await ctx.db
      .query("tags")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
  },
});

export const get = query({
  args: {
    id: v.id("tags"),
  },
  handler: async (ctx, args) => {
    const tag = await ctx.db.get(args.id);
    if (!tag) {
      return null;
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }
    const canRead = await hasPermission(ctx, user._id, tag.workspaceId, "conversations.read");
    if (!canRead) {
      return null;
    }

    return tag;
  },
});

export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, args.workspaceId, "checklists.manage");

    return await createTag(ctx, args.workspaceId, { name: args.name, color: args.color });
  },
});

export const update = mutation({
  args: {
    id: v.id("tags"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tag = await ctx.db.get(args.id);
    if (!tag) {
      throw createError("NOT_FOUND", "Tag not found");
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, tag.workspaceId, "checklists.manage");

    await updateTag(ctx, tag, { name: args.name, color: args.color });
    return args.id;
  },
});

export const remove = mutation({
  args: {
    id: v.id("tags"),
  },
  handler: async (ctx, args) => {
    const tag = await ctx.db.get(args.id);
    if (!tag) {
      throw createError("NOT_FOUND", "Tag not found");
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, tag.workspaceId, "checklists.manage");

    await removeTag(ctx, tag);
  },
});

export const addToConversation = mutation({
  args: {
    conversationId: v.id("conversations"),
    tagId: v.id("tags"),
    appliedBy: v.optional(v.union(v.literal("manual"), v.literal("auto"))),
    appliedByUserId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }

    const tag = await ctx.db.get(args.tagId);
    if (!tag) {
      throw createError("NOT_FOUND", "Tag not found");
    }
    if (tag.workspaceId !== conversation.workspaceId) {
      throw createError("PERMISSION_DENIED", "Tag and conversation belong to different workspaces");
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, conversation.workspaceId, "conversations.assign");

    if (args.appliedByUserId && args.appliedByUserId !== user._id) {
      throw createError("PERMISSION_DENIED", "Cannot apply tag on behalf of another user");
    }

    const { id } = await applyConversationTag(ctx, {
      conversationId: args.conversationId,
      tagId: args.tagId,
      appliedBy: args.appliedBy ?? "manual",
      appliedByUserId: args.appliedByUserId ?? user._id,
    });
    return id;
  },
});

export const removeFromConversation = mutation({
  args: {
    conversationId: v.id("conversations"),
    tagId: v.id("tags"),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      throw createError("NOT_FOUND", "Conversation not found");
    }
    const tag = await ctx.db.get(args.tagId);
    if (!tag) {
      throw createError("NOT_FOUND", "Tag not found");
    }
    if (tag.workspaceId !== conversation.workspaceId) {
      throw createError("PERMISSION_DENIED", "Tag and conversation belong to different workspaces");
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, conversation.workspaceId, "conversations.assign");

    await removeConversationTag(ctx, args.conversationId, args.tagId);
  },
});

export const getConversationTags = query({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) {
      return [];
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }
    const canRead = await hasPermission(
      ctx,
      user._id,
      conversation.workspaceId,
      "conversations.read"
    );
    if (!canRead) {
      return [];
    }

    const conversationTags = await ctx.db
      .query("conversationTags")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .collect();

    const tags = await Promise.all(
      conversationTags.map(async (ct) => {
        const tag = await ctx.db.get(ct.tagId);
        return tag
          ? {
              ...tag,
              appliedBy: ct.appliedBy,
              appliedByUserId: ct.appliedByUserId,
              appliedAt: ct.createdAt,
            }
          : null;
      })
    );

    return tags.filter((t) => t !== null);
  },
});

// Shared by the mutations below and the public API (#33). The caller checks the permission.

export async function createTag(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  input: { name: string; color?: string }
): Promise<Id<"tags">> {
  const existing = await ctx.db
    .query("tags")
    .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId).eq("name", input.name))
    .first();

  if (existing) {
    throw createError("ALREADY_EXISTS", `Tag "${input.name}" already exists`);
  }

  const now = Date.now();
  return await ctx.db.insert("tags", {
    workspaceId,
    name: input.name,
    color: input.color,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateTag(
  ctx: MutationCtx,
  tag: Doc<"tags">,
  input: { name?: string; color?: string }
): Promise<void> {
  if (input.name !== undefined && input.name !== tag.name) {
    const newName = input.name;
    const existing = await ctx.db
      .query("tags")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", tag.workspaceId).eq("name", newName))
      .first();

    if (existing) {
      throw createError("ALREADY_EXISTS", `Tag "${input.name}" already exists`);
    }
  }

  await ctx.db.patch(tag._id, {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.color !== undefined && { color: input.color }),
    updatedAt: Date.now(),
  });
}

/** Links or rules deleted in one transaction. A larger tag continues in a scheduled step. */
export const TAG_DEPENDENTS_BATCH = 100;

type InternalMutationRef<
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"mutation", "internal", Args, Return>;

type ContinueRemoveTagArgs = { tagId: Id<"tags"> };

const CONTINUE_REMOVE_TAG_REF = makeFunctionReference<"mutation", ContinueRemoveTagArgs, null>(
  "tags:continueRemoveTag"
) as unknown as InternalMutationRef<ContinueRemoveTagArgs, null>;

function scheduleContinueRemoveTag(ctx: MutationCtx, tagId: Id<"tags">): Promise<unknown> {
  const runAfter = ctx.scheduler.runAfter as <
    Args extends Record<string, unknown>,
    Return = unknown,
  >(
    delayMs: number,
    functionRef: InternalMutationRef<Args, Return>,
    runArgs: Args
  ) => Promise<unknown>;
  return runAfter(0, CONTINUE_REMOVE_TAG_REF, { tagId });
}

/**
 * Deletes one batch of conversation links, then one batch of auto-tag rules.
 * Returns whether nothing remains.
 */
async function deleteTagDependents(ctx: MutationCtx, tagId: Id<"tags">): Promise<boolean> {
  const links = await ctx.db
    .query("conversationTags")
    .withIndex("by_tag", (q) => q.eq("tagId", tagId))
    .take(TAG_DEPENDENTS_BATCH + 1);
  for (const link of links.slice(0, TAG_DEPENDENTS_BATCH)) {
    await ctx.db.delete(link._id);
  }
  if (links.length > TAG_DEPENDENTS_BATCH) {
    return false;
  }

  const rules = await ctx.db
    .query("autoTagRules")
    .withIndex("by_tag", (q) => q.eq("tagId", tagId))
    .take(TAG_DEPENDENTS_BATCH + 1);
  for (const rule of rules.slice(0, TAG_DEPENDENTS_BATCH)) {
    await ctx.db.delete(rule._id);
  }
  return rules.length <= TAG_DEPENDENTS_BATCH;
}

/** Deletes a tag, its links to conversations and the auto-tag rules that apply it. */
export async function removeTag(ctx: MutationCtx, tag: Doc<"tags">): Promise<void> {
  const done = await deleteTagDependents(ctx, tag._id);
  if (!done) {
    await scheduleContinueRemoveTag(ctx, tag._id);
    return;
  }
  await ctx.db.delete(tag._id);
}

/** Finishes a tag deletion that did not fit in one transaction. The tag stays until nothing points at it. */
export const continueRemoveTag = internalMutation({
  args: { tagId: v.id("tags") },
  handler: async (ctx, args): Promise<null> => {
    const tag = await ctx.db.get(args.tagId);
    if (!tag) {
      const done = await deleteTagDependents(ctx, args.tagId);
      if (!done) {
        await scheduleContinueRemoveTag(ctx, args.tagId);
      }
      return null;
    }
    await removeTag(ctx, tag);
    return null;
  },
});
