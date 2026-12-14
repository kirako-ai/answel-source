import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { emitConversationStatusChanged } from "../webhooks/emit";

export type ConversationStatus = Doc<"conversations">["status"];

/**
 * Change a conversation's status: closing records when it was resolved, reopening clears it.
 * The caller checks the permission. Shared by the single and bulk actions (#186).
 */
export async function applyConversationStatus(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  status: ConversationStatus
): Promise<void> {
  const now = Date.now();
  const patch: Partial<Doc<"conversations">> = {
    status,
    updatedAt: now,
    snoozedUntil: undefined,
  };

  if (status === "closed") {
    patch.resolvedAt = now;
  } else if (status === "open") {
    patch.resolvedAt = undefined;
  }

  await ctx.db.patch(conversation._id, patch);
  await emitConversationStatusChanged(ctx, conversation._id, conversation.status, status);
}
