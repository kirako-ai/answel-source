"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

export type ConnectedApp = {
  _id: Id<"apiKeys">;
  name: string;
  host: string;
  verified: boolean;
  scope: "read" | "read_write";
  createdAt: number;
  createdByName: string | null;
  mine: boolean;
  lastUsedAt: number | null;
  revokedAt: number | null;
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };

// Every app for a member who manages integrations, else the member's own
const LIST_REF = webQueryRef<WorkspaceArgs, ConnectedApp[]>("oauth:listGrants");
const REVOKE_REF = webMutationRef<WorkspaceArgs & { grantId: Id<"apiKeys"> }, null>(
  "oauth:revokeGrant"
);

/** Apps connected to a workspace by OAuth, such as claude.ai or ChatGPT (#270). */
export function useConnectedAppsConvex(workspaceId: Id<"workspaces">) {
  return {
    apps: useWebQuery(LIST_REF, { workspaceId }),
    revokeApp: useWebMutation(REVOKE_REF),
  };
}
