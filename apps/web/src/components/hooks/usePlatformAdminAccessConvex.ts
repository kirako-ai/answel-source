"use client";

import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

const AM_I_PLATFORM_ADMIN_QUERY_REF = webQueryRef<Record<string, never>, boolean>(
  "platformAdmin:amIPlatformAdmin"
);

/**
 * Whether the signed-in user is a Kirako platform admin (#416), `undefined` while loading.
 * Only decides whether the menu entry shows: every platform function checks on the server.
 */
export function usePlatformAdminAccess(enabled = true): boolean | undefined {
  return useWebQuery(AM_I_PLATFORM_ADMIN_QUERY_REF, enabled ? {} : "skip");
}
