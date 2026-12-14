"use client";

import type { Id } from "@answel/convex/dataModel";
import {
  useWebAction,
  useWebMutation,
  useWebQuery,
  webActionRef,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";

export type ApiKeyScope = "read" | "read_write";

export type ApiKeySummary = {
  _id: Id<"apiKeys">;
  name: string;
  prefix: string;
  scope: ApiKeyScope;
  createdAt: number;
  createdByName: string | null;
  lastUsedAt: number | null;
  revokedAt: number | null;
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };

// null when the member lacks settings.integrations
const LIST_REF = webQueryRef<WorkspaceArgs, ApiKeySummary[] | null>("apiKeys:list");
const CREATE_REF = webActionRef<
  WorkspaceArgs & { name: string; scope: ApiKeyScope },
  { keyId: Id<"apiKeys">; key: string; prefix: string }
>("apiKeys:create");
const REVOKE_REF = webMutationRef<WorkspaceArgs & { keyId: Id<"apiKeys"> }, null>(
  "apiKeys:revoke"
);

/** API keys of a workspace (#32). */
export function useApiKeysConvex(workspaceId: Id<"workspaces">) {
  return {
    keys: useWebQuery(LIST_REF, { workspaceId }),
    createKey: useWebAction(CREATE_REF),
    revokeKey: useWebMutation(REVOKE_REF),
  };
}
