import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * Put a tag on a conversation, unless it already has it. The caller checks the permission and
 * that the tag and the conversation share a workspace. Shared by the single and bulk actions (#186).
 */
export async function applyConversationTag(
  ctx: MutationCtx,
  args: {
    conversationId: Id<"conversations">;
    tagId: Id<"tags">;
    appliedBy: "manual" | "auto";
    appliedByUserId: Id<"users">;
  }
): Promise<{ id: Id<"conversationTags">; created: boolean }> {
  const existing = await ctx.db
    .query("conversationTags")
    .withIndex("by_conversation_tag", (q) =>
      q.eq("conversationId", args.conversationId).eq("tagId", args.tagId)
    )
    .first();

  if (existing) {
    return { id: existing._id, created: false };
  }

  const id = await ctx.db.insert("conversationTags", {
    conversationId: args.conversationId,
    tagId: args.tagId,
    appliedBy: args.appliedBy,
    appliedByUserId: args.appliedByUserId,
    createdAt: Date.now(),
  });
  return { id, created: true };
}

/** Take a tag off a conversation, if it has it. Returns whether it had it. */
export async function removeConversationTag(
  ctx: MutationCtx,
  conversationId: Id<"conversations">,
  tagId: Id<"tags">
): Promise<boolean> {
  const existing = await ctx.db
    .query("conversationTags")
    .withIndex("by_conversation_tag", (q) =>
      q.eq("conversationId", conversationId).eq("tagId", tagId)
    )
    .first();

  if (!existing) {
    return false;
  }
  await ctx.db.delete(existing._id);
  return true;
}
