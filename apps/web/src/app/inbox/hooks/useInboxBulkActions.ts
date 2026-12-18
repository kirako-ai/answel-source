"use client";

import { useCallback, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useWebMutation, webMutationRef } from "@/lib/convex/hooks";

/** Bulk actions on the selected inbox conversations (#186). */

type BulkTargetArgs = {
  workspaceId: Id<"workspaces">;
  ids: Id<"conversations">[];
};

export type InboxBulkResult = {
  succeeded: Id<"conversations">[];
  failed: Array<{ id: Id<"conversations">; reason: "not_found" }>;
};

const BULK_ASSIGN_REF = webMutationRef<
  BulkTargetArgs & { agentId: Id<"users"> | null },
  InboxBulkResult
>("conversationBulk:assign");
const BULK_UPDATE_STATUS_REF = webMutationRef<
  BulkTargetArgs & { status: "open" | "closed" },
  InboxBulkResult
>("conversationBulk:updateStatus");
const BULK_ADD_TAG_REF = webMutationRef<BulkTargetArgs & { tagId: Id<"tags"> }, InboxBulkResult>(
  "conversationBulk:addTag"
);
const BULK_REMOVE_TAG_REF = webMutationRef<BulkTargetArgs & { tagId: Id<"tags"> }, InboxBulkResult>(
  "conversationBulk:removeTag"
);
const BULK_CREATE_AND_ADD_TAG_REF = webMutationRef<
  BulkTargetArgs & { name: string; color?: string },
  InboxBulkResult
>("conversationBulk:createAndAddTag");

export type InboxBulkAction =
  | { type: "assign"; agentId: Id<"users"> | null }
  | { type: "status"; status: "open" | "closed" }
  | { type: "addTag"; tagId: Id<"tags"> }
  | { type: "removeTag"; tagId: Id<"tags"> }
  | { type: "createAndAddTag"; name: string };

export type InboxBulkFeedback = { tone: "success" | "error"; message: string };

function plural(count: number): string {
  return `${count} conversation${count === 1 ? "" : "s"}`;
}

export function describeBulkResult(result: InboxBulkResult): InboxBulkFeedback {
  const updated = `Updated ${plural(result.succeeded.length)}.`;
  if (result.failed.length === 0) {
    return { tone: "success", message: updated };
  }
  return {
    tone: "error",
    message: `${updated} ${plural(result.failed.length)} could not be updated: they no longer exist or moved.`,
  };
}

export function useInboxBulkActions(workspaceId: Id<"workspaces"> | null | undefined) {
  const bulkAssign = useWebMutation(BULK_ASSIGN_REF);
  const bulkUpdateStatus = useWebMutation(BULK_UPDATE_STATUS_REF);
  const bulkAddTag = useWebMutation(BULK_ADD_TAG_REF);
  const bulkRemoveTag = useWebMutation(BULK_REMOVE_TAG_REF);
  const bulkCreateAndAddTag = useWebMutation(BULK_CREATE_AND_ADD_TAG_REF);
  const [isRunning, setIsRunning] = useState(false);
  const [feedback, setFeedback] = useState<InboxBulkFeedback | null>(null);

  const run = useCallback(
    async (ids: Id<"conversations">[], action: InboxBulkAction): Promise<boolean> => {
      if (!workspaceId || ids.length === 0) {
        return false;
      }
      setIsRunning(true);
      setFeedback(null);
      try {
        const target = { workspaceId, ids };
        const result =
          action.type === "assign"
            ? await bulkAssign({ ...target, agentId: action.agentId })
            : action.type === "status"
              ? await bulkUpdateStatus({ ...target, status: action.status })
              : action.type === "addTag"
                ? await bulkAddTag({ ...target, tagId: action.tagId })
                : action.type === "removeTag"
                  ? await bulkRemoveTag({ ...target, tagId: action.tagId })
                  : await bulkCreateAndAddTag({ ...target, name: action.name });
        setFeedback(describeBulkResult(result));
        return true;
      } catch (error) {
        console.error("Bulk action failed:", error);
        setFeedback({
          tone: "error",
          message: getErrorMessage(error, "The action failed. Nothing was changed."),
        });
        return false;
      } finally {
        setIsRunning(false);
      }
    },
    [bulkAddTag, bulkAssign, bulkCreateAndAddTag, bulkRemoveTag, bulkUpdateStatus, workspaceId]
  );

  return {
    run,
    isRunning,
    feedback,
    clearFeedback: useCallback(() => setFeedback(null), []),
  };
}
