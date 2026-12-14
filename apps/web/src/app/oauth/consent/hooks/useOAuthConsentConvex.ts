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

export type GrantScope = "read" | "read_write";

export type ConsentWorkspace = {
  workspaceId: Id<"workspaces">;
  name: string;
  role: string;
  canGrantRead: boolean;
  canGrantWrite: boolean;
};

export type ConsentRequest = {
  requestId: string;
  client: { name: string; verified: boolean; clientIdHost: string | null };
  redirectUri: string;
  redirectHost: string;
  hostMismatch: boolean;
  loopbackRedirect: boolean;
  requestedWrite: boolean;
  expiresAt: number;
  workspaces: ConsentWorkspace[];
};

// null once the request expired, was answered, or never existed
const REQUEST_REF = webQueryRef<{ requestId: string }, ConsentRequest | null>(
  "oauth:getConsentRequest"
);
const APPROVE_REF = webActionRef<
  { requestId: string; workspaceId: Id<"workspaces">; scope: GrantScope },
  { redirectUrl: string }
>("oauth:approve");
const DENY_REF = webMutationRef<{ requestId: string }, { redirectUrl: string } | null>("oauth:deny");

/** An OAuth authorization request of an MCP client, and the person's answer (#270). */
export function useOAuthConsentConvex(requestId: string | null) {
  return {
    request: useWebQuery(REQUEST_REF, requestId ? { requestId } : "skip"),
    approve: useWebAction(APPROVE_REF),
    deny: useWebMutation(DENY_REF),
  };
}
