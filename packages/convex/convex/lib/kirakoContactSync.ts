// Pure helpers for syncing answel users as contacts in Kirako's own answel workspace (#499).
// The target workspace id is configured through the Convex environment variable
// `ANSWEL_SUPPORT_WORKSPACE_ID` (never hardcoded in the repository).

import type { Doc, Id } from "../_generated/dataModel";
import { getFounderPriceIds } from "../billing/config";

export const KIRAKO_CONTACTS_WORKSPACE_ENV = "ANSWEL_SUPPORT_WORKSPACE_ID";

export type SyncedPlan = "none" | "trial" | "founder" | "standard";
export type SyncedSubscriptionStatus = Doc<"workspaceSubscriptions">["status"] | "none";

export function readKirakoWorkspaceIdEnv(
  env: Record<string, string | undefined> = process.env
): string | null {
  const value = env[KIRAKO_CONTACTS_WORKSPACE_ENV]?.trim();
  return value && value.length > 0 ? value : null;
}

export function isKirakoContactSyncConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return readKirakoWorkspaceIdEnv(env) !== null;
}

/**
 * Resolves the user-facing plan label for campaign targeting:
 * - "none": no workspace or no subscription row (pre-billing legacy workspace)
 * - "trial": 14-day free trial (active or expired without a subscription)
 * - "founder": paid subscription at founder pricing
 * - "standard": paid subscription at standard pricing
 */
export function resolveSyncedPlan(
  subscription: Pick<
    Doc<"workspaceSubscriptions">,
    "status" | "stripePriceId" | "founderPricing"
  > | null,
  founderPriceIds: readonly string[] = getFounderPriceIds()
): SyncedPlan {
  if (!subscription) {
    return "none";
  }
  if (subscription.status === "trialing" || subscription.status === "trial_expired") {
    return "trial";
  }
  const isFounder =
    subscription.stripePriceId !== undefined && founderPriceIds.length > 0
      ? founderPriceIds.includes(subscription.stripePriceId)
      : subscription.founderPricing === true;
  return isFounder ? "founder" : "standard";
}

/** UTC ISO date (`YYYY-MM-DD`) so audience date rules (`equals`, `greater_than`, `less_than`) work intuitively. */
export function formatSignedUpAt(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

const STATUS_PRIORITY: Record<SyncedSubscriptionStatus, number> = {
  active: 0,
  past_due: 1,
  trialing: 2,
  canceled: 3,
  trial_expired: 4,
  none: 5,
};

const ROLE_PRIORITY: Record<Doc<"workspaceMembers">["role"], number> = {
  owner: 0,
  admin: 1,
  agent: 2,
  viewer: 3,
};

export type PrimaryWorkspaceCandidate = {
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  role: Doc<"workspaceMembers">["role"];
  membershipCreatedAt: number;
  subscription: Doc<"workspaceSubscriptions"> | null;
};

/**
 * Picks the representative workspace for a user who belongs to several workspaces:
 * highest subscription standing first (`active` > `past_due` > `trialing` > `canceled` >
 * `trial_expired` > `none`), then highest role, then the user's current active workspace,
 * then oldest membership.
 */
export function pickPrimaryWorkspaceCandidate(
  candidates: readonly PrimaryWorkspaceCandidate[],
  preferredWorkspaceId: Id<"workspaces"> | undefined
): PrimaryWorkspaceCandidate | null {
  if (candidates.length === 0) {
    return null;
  }
  const sorted = [...candidates].sort((a, b) => {
    const statusA = a.subscription?.status ?? "none";
    const statusB = b.subscription?.status ?? "none";
    if (STATUS_PRIORITY[statusA] !== STATUS_PRIORITY[statusB]) {
      return STATUS_PRIORITY[statusA] - STATUS_PRIORITY[statusB];
    }
    if (ROLE_PRIORITY[a.role] !== ROLE_PRIORITY[b.role]) {
      return ROLE_PRIORITY[a.role] - ROLE_PRIORITY[b.role];
    }
    const prefA = preferredWorkspaceId && a.workspaceId === preferredWorkspaceId ? 0 : 1;
    const prefB = preferredWorkspaceId && b.workspaceId === preferredWorkspaceId ? 0 : 1;
    if (prefA !== prefB) {
      return prefA - prefB;
    }
    if (a.membershipCreatedAt !== b.membershipCreatedAt) {
      return a.membershipCreatedAt - b.membershipCreatedAt;
    }
    return String(a.workspaceId).localeCompare(String(b.workspaceId));
  });
  return sorted[0] ?? null;
}

export type SyncedContactAttributesPatch = {
  plan: SyncedPlan;
  subscriptionStatus: SyncedSubscriptionStatus;
  signedUpAt: string;
  memberCount: number;
  workspace: string | null;
  workspaceId: string | null;
};

export function buildSyncedCustomAttributesPatch(params: {
  signedUpAtMs: number;
  primaryWorkspace: {
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    subscription: Doc<"workspaceSubscriptions"> | null;
    memberCount: number;
  } | null;
  founderPriceIds?: readonly string[];
}): SyncedContactAttributesPatch {
  const signedUpAt = formatSignedUpAt(params.signedUpAtMs);
  if (!params.primaryWorkspace) {
    return {
      plan: "none",
      subscriptionStatus: "none",
      signedUpAt,
      memberCount: 0,
      workspace: null,
      workspaceId: null,
    };
  }
  const { workspaceId, workspaceName, subscription, memberCount } = params.primaryWorkspace;
  return {
    plan: resolveSyncedPlan(subscription, params.founderPriceIds),
    subscriptionStatus: subscription?.status ?? "none",
    signedUpAt,
    memberCount,
    workspace: workspaceName,
    workspaceId: String(workspaceId),
  };
}

/** Shallow equality on JSON-primitive custom attributes to keep repeated syncs no-op writes. */
export function areCustomAttributesEqual(
  current: Record<string, unknown> | undefined,
  next: Record<string, unknown> | undefined
): boolean {
  const a = current ?? {};
  const b = next ?? {};
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) {
      return false;
    }
    const valA = a[key];
    const valB = b[key];
    if (valA === valB) {
      continue;
    }
    if (typeof valA === "object" && valA !== null && typeof valB === "object" && valB !== null) {
      if (JSON.stringify(valA) !== JSON.stringify(valB)) {
        return false;
      }
      continue;
    }
    return false;
  }
  return true;
}
