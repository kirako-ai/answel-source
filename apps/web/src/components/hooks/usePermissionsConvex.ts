"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

// Permissions of the signed-in member (`workspaceMembers:getMyPermissions`): null for a non-member.
const MY_PERMISSIONS_QUERY_REF = webQueryRef<WorkspaceArgs, string[] | null>(
  "workspaceMembers:getMyPermissions"
);

export function useMyPermissionsConvex(workspaceId?: Id<"workspaces"> | null) {
  return useWebQuery(MY_PERMISSIONS_QUERY_REF, workspaceId ? { workspaceId } : "skip");
}
