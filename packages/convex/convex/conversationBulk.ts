import { v } from "convex/values";
import { mutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { requirePermission, type Permission } from "./permissions";
import { createError, throwNotAuthenticated, throwNotFound } from "./utils/errors";
import { applyConversationAssignment, assertAssignableMember } from "./lib/conversationAssignment";
import { applyConversationStatus } from "./lib/conversationStatus";
import { applyConversationTag, removeConversationTag } from "./lib/conversationTagging";
import { createTag } from "./tags";

/**
 * Bulk actions on inbox conversations (#186, #478). Each action takes at most
 * MAX_BULK_CONVERSATIONS ids, checks the member's permission on the workspace, and applies the
 * same logic as the single action to each conversation of that workspace. A conversation that
 * does not exist or belongs to another workspace is reported as failed, without telling which.
 */

export const MAX_BULK_CONVERSATIONS = 100;
export const MAX_TAG_NAME_LENGTH = 50;

const idsValidator = v.array(v.id("conversations"));

export type BulkFailure = { id: Id<"conversations">; reason: "not_found" };
export type BulkResult = { succeeded: Id<"conversations">[]; failed: BulkFailure[] };

async function loadBulkTargets(
  ctx: MutationCtx,
  args: { workspaceId: Id<"workspaces">; ids: Id<"conversations">[] },
  permission: Permission
): Promise<{
  userId: Id<"users">;
  conversations: Doc<"conversations">[];
  failed: BulkFailure[];
}> {
  const user = await getAuthenticatedUserFromSession(ctx);
  if (!user) {
    throwNotAuthenticated();
  }
  const ids = [...new Set(args.ids)];
  if (ids.length === 0) {
    throw createError("INVALID_INPUT", "Select at least one conversation");
  }
  if (ids.length > MAX_BULK_CONVERSATIONS) {
    throw createError(
      "INVALID_INPUT",
      `At most ${MAX_BULK_CONVERSATIONS} conversations can be updated at once`
    );
  }
  await requirePermission(ctx, user._id, args.workspaceId, permission);

  const conversations: Doc<"conversations">[] = [];
  const failed: BulkFailure[] = [];
  for (const id of ids) {
    const conversation = await ctx.db.get(id);
    if (!conversation || conversation.workspaceId !== args.workspaceId) {
      failed.push({ id, reason: "not_found" });
    } else {
      conversations.push(conversation);
    }
  }
  return { userId: user._id, conversations, failed };
}

async function loadWorkspaceTag(
  ctx: MutationCtx,
  tagId: Id<"tags">,
  workspaceId: Id<"workspaces">
): Promise<Doc<"tags">> {
  const tag = await ctx.db.get(tagId);
  if (!tag || tag.workspaceId !== workspaceId) {
    throwNotFound("Tag");
  }
  return tag;
}

/** Assign conversations to a member, or unassign them with no agentId. */
export const assign = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ids: idsValidator,
    agentId: v.optional(v.union(v.id("users"), v.null())),
  },
  handler: async (ctx, args): Promise<BulkResult> => {
    const { userId, conversations, failed } = await loadBulkTargets(
      ctx,
      args,
      "conversations.assign"
    );
    const agentId = args.agentId ?? undefined;
    if (agentId) {
      await assertAssignableMember(ctx, agentId, args.workspaceId);
    }
    for (const conversation of conversations) {
      await applyConversationAssignment(ctx, conversation, agentId, userId);
    }
    return { succeeded: conversations.map((c) => c._id), failed };
  },
});

/** Close or reopen conversations. */
export const updateStatus = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ids: idsValidator,
    status: v.union(v.literal("open"), v.literal("closed")),
  },
  handler: async (ctx, args): Promise<BulkResult> => {
    const { conversations, failed } = await loadBulkTargets(ctx, args, "conversations.close");
    for (const conversation of conversations) {
      if (conversation.status !== args.status) {
        await applyConversationStatus(ctx, conversation, args.status);
      }
    }
    return { succeeded: conversations.map((c) => c._id), failed };
  },
});

/** Put a tag on conversations. Same permission as tagging one conversation. */
export const addTag = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ids: idsValidator,
    tagId: v.id("tags"),
  },
  handler: async (ctx, args): Promise<BulkResult> => {
    const { userId, conversations, failed } = await loadBulkTargets(
      ctx,
      args,
      "conversations.assign"
    );
    await loadWorkspaceTag(ctx, args.tagId, args.workspaceId);
    for (const conversation of conversations) {
      await applyConversationTag(ctx, {
        conversationId: conversation._id,
        tagId: args.tagId,
        appliedBy: "manual",
        appliedByUserId: userId,
      });
    }
    return { succeeded: conversations.map((c) => c._id), failed };
  },
});

/** Take a tag off conversations. */
export const removeTag = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ids: idsValidator,
    tagId: v.id("tags"),
  },
  handler: async (ctx, args): Promise<BulkResult> => {
    const { conversations, failed } = await loadBulkTargets(ctx, args, "conversations.assign");
    await loadWorkspaceTag(ctx, args.tagId, args.workspaceId);
    for (const conversation of conversations) {
      await removeConversationTag(ctx, conversation._id, args.tagId);
    }
    return { succeeded: conversations.map((c) => c._id), failed };
  },
});

/** Create a workspace tag (or reuse an existing one with the same name) and apply it to conversations. */
export const createAndAddTag = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    ids: idsValidator,
    name: v.string(),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<BulkResult> => {
    const name = args.name.trim();
    if (!name) {
      throw createError("INVALID_INPUT", "Tag name is required");
    }
    if (name.length > MAX_TAG_NAME_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `Tag name must be at most ${MAX_TAG_NAME_LENGTH} characters`
      );
    }

    const { userId, conversations, failed } = await loadBulkTargets(
      ctx,
      args,
      "conversations.assign"
    );

    const existing = await ctx.db
      .query("tags")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", args.workspaceId).eq("name", name))
      .first();

    if (!existing) {
      await requirePermission(ctx, userId, args.workspaceId, "checklists.manage");
    }

    if (conversations.length === 0) {
      return { succeeded: [], failed };
    }

    const tagId =
      existing?._id ?? (await createTag(ctx, args.workspaceId, { name, color: args.color }));

    for (const conversation of conversations) {
      await applyConversationTag(ctx, {
        conversationId: conversation._id,
        tagId,
        appliedBy: "manual",
        appliedByUserId: userId,
      });
    }
    return { succeeded: conversations.map((c) => c._id), failed };
  },
});
