"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

// Fields of `billing/subscriptions:getBillingStatus` the banner reads
export type BillingBannerStatus = {
  status: "trialing" | "active" | "past_due" | "canceled" | "trial_expired" | "none";
  access: "full" | "read_only";
  // Suspended by a platform admin (#416). Optional: older backends do not return it.
  suspended?: boolean;
  enforced: boolean;
  canManage?: boolean;
  readOnlySince: number | null;
  dataDeletionAt: number | null;
  trialEndsAt?: number | null;
  currency?: string | null;
  founder?: {
    current: boolean;
    atCheckout: boolean;
    endsAt: number | null;
  };
};

const BILLING_STATUS_QUERY_REF = webQueryRef<WorkspaceArgs, BillingBannerStatus>(
  "billing/subscriptions:getBillingStatus"
);

export function useBillingBannerConvex(workspaceId?: Id<"workspaces"> | null) {
  return useWebQuery(BILLING_STATUS_QUERY_REF, workspaceId ? { workspaceId } : "skip");
}
