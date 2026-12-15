"use client";

import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

/** What an invitation link shows before signing in (#380). */
export type InvitationPreview = {
  email: string;
  workspaceName: string;
  inviterName: string | null;
  role: string;
};

const INVITATION_PREVIEW_QUERY_REF = webQueryRef<{ token: string }, InvitationPreview | null>(
  "workspaceMembers:getInvitationPreview"
);

const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The `invitation` secret of an e-mail link, when the query string carries a well-formed one. */
export function readInvitationToken(search: string): string | null {
  const token = new URLSearchParams(search).get("invitation");
  return token && INVITATION_TOKEN_PATTERN.test(token) ? token : null;
}

/**
 * The invitation behind a link: undefined while loading or without a token, null when the
 * link is unknown or already used.
 */
export function useInvitationPreview(token: string | null): InvitationPreview | null | undefined {
  return useWebQuery(INVITATION_PREVIEW_QUERY_REF, token ? { token } : "skip");
}
