"use client";

import type { Id } from "@answel/convex/dataModel";
import {
  useWebMutation,
  useWebPaginatedQuery,
  useWebQuery,
  webMutationRef,
  webQueryRef,
  type WebPage,
} from "@/lib/convex/hooks";

// Shapes returned by packages/convex/convex/platformAdmin.ts (#416), the fields this area reads.

export type PlatformSubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "trial_expired"
  | "none";

export type PlatformWorkspaceRow = {
  _id: Id<"workspaces">;
  name: string;
  createdAt: number;
  ownerEmail: string | null;
  status: PlatformSubscriptionStatus;
  trialEndsAt: number | null;
  readOnly: boolean;
  suspended: boolean;
  founder: boolean;
  members: number;
  ai: { responses: number; included: number; packCredits: number; quotaReached: boolean };
  email: { used: number; included: number; remaining: number };
  lastActivityAt: number | null;
};

export type PlatformAuditAction =
  | "trial.extended"
  | "ai_credits.granted"
  | "email_credits.granted"
  | "workspace.suspended"
  | "workspace.reactivated";

export type PlatformAuditEntry = {
  _id: string;
  actorEmail: string;
  action: PlatformAuditAction;
  workspaceId: Id<"workspaces">;
  workspaceName: string | null;
  reason: string;
  details: Record<string, string | number | boolean | null> | null;
  createdAt: number;
};

export type PlatformWorkspaceDetail = PlatformWorkspaceRow & {
  suspendedAt: number | null;
  suspendedReason: string | null;
  subscription: {
    status: Exclude<PlatformSubscriptionStatus, "none">;
    trialStartedAt: number;
    trialEndsAt: number;
    stripeSubscriptionStatus: string | null;
    billingInterval: "month" | "year" | null;
    currency: string | null;
    currentPeriodEnd: number | null;
    cancelAtPeriodEnd: boolean;
    readOnlySince: number | null;
    readOnlyStage: string | null;
    seatQuantity: number | null;
    canceledForNonPayment: boolean;
    paymentReversal: string | null;
    hasStripeSubscription: boolean;
  } | null;
  stripe: { customerUrl: string | null; subscriptionUrl: string | null };
  memberList: Array<{
    email: string | null;
    role: string;
    joinedAt: number;
    emailVerified: boolean;
  }>;
  pendingInvitations: number;
  aiUsage: {
    periodStart: number;
    periodEnd: number;
    responses: number;
    included: number;
    packCredits: number;
    available: number | null;
    quotaReached: boolean;
  };
  emailUsage: {
    periodStart: number;
    periodEnd: number;
    used: number;
    included: number;
    packCredits: number;
    remaining: number;
    trialWithoutCard: boolean;
  };
  credits: Array<{
    kind: "ai" | "email";
    granted: boolean;
    amount: number;
    remaining: number;
    purchasedAt: number;
    expiresAt: number;
  }>;
  suppressions: { bounced: number; complained: number; unsubscribed: number; capped: boolean };
  campaigns: Array<{ sentAt: number; sent: number; bounced: number; complained: number }>;
  auditLog: PlatformAuditEntry[];
};

export type PlatformSignup = {
  userId: Id<"users">;
  email: string;
  name: string | null;
  createdAt: number;
  emailVerified: boolean;
  workspaceId: Id<"workspaces"> | null;
  workspaceName: string | null;
};

export type PlatformAlerts = {
  quota: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    kind: "ai" | "email";
    periodEnd: number;
  }>;
  failedPayments: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    readOnlySince: number | null;
    subscriptionUrl: string | null;
  }>;
  deliverability: Array<{
    workspaceId: Id<"workspaces">;
    workspaceName: string;
    sent: number;
    bounceRate: number;
    complaintRate: number;
  }>;
};

type NoArgs = Record<string, never>;
type WorkspaceArgs = { workspaceId: Id<"workspaces"> };
type ReasonArgs = WorkspaceArgs & { reason: string };

const LIST_WORKSPACES_QUERY_REF = webQueryRef<
  { paginationOpts: { numItems: number; cursor: string | null } },
  WebPage<PlatformWorkspaceRow>
>("platformAdmin:listWorkspaces");
const GET_WORKSPACE_QUERY_REF = webQueryRef<WorkspaceArgs, PlatformWorkspaceDetail | null>(
  "platformAdmin:getWorkspace"
);
const RECENT_SIGNUPS_QUERY_REF = webQueryRef<NoArgs, PlatformSignup[]>(
  "platformAdmin:listRecentSignups"
);
const ALERTS_QUERY_REF = webQueryRef<NoArgs, PlatformAlerts>("platformAdmin:getAlerts");
const AUDIT_LOG_QUERY_REF = webQueryRef<NoArgs, PlatformAuditEntry[]>("platformAdmin:listAuditLog");

const EXTEND_TRIAL_MUTATION_REF = webMutationRef<
  WorkspaceArgs & { days: number; reason: string },
  { trialEndsAt: number }
>("platformAdmin:extendTrial");
const GRANT_AI_CREDITS_MUTATION_REF = webMutationRef<
  WorkspaceArgs & { responses: number; reason: string },
  { expiresAt: number }
>("platformAdmin:grantAICredits");
const GRANT_EMAIL_CREDITS_MUTATION_REF = webMutationRef<
  WorkspaceArgs & { emails: number; reason: string },
  { expiresAt: number }
>("platformAdmin:grantEmailCredits");
const SUSPEND_WORKSPACE_MUTATION_REF = webMutationRef<ReasonArgs, null>(
  "platformAdmin:suspendWorkspace"
);
const REACTIVATE_WORKSPACE_MUTATION_REF = webMutationRef<ReasonArgs, null>(
  "platformAdmin:reactivateWorkspace"
);

export function usePlatformWorkspaces(enabled: boolean) {
  return useWebPaginatedQuery(LIST_WORKSPACES_QUERY_REF, enabled ? {} : "skip", {
    initialNumItems: 25,
  });
}

export function usePlatformWorkspace(workspaceId: Id<"workspaces"> | null) {
  return useWebQuery(GET_WORKSPACE_QUERY_REF, workspaceId ? { workspaceId } : "skip");
}

export function usePlatformSignups(enabled: boolean) {
  return useWebQuery(RECENT_SIGNUPS_QUERY_REF, enabled ? {} : "skip");
}

export function usePlatformAlerts(enabled: boolean) {
  return useWebQuery(ALERTS_QUERY_REF, enabled ? {} : "skip");
}

export function usePlatformAuditLog(enabled: boolean) {
  return useWebQuery(AUDIT_LOG_QUERY_REF, enabled ? {} : "skip");
}

export function usePlatformActions() {
  return {
    extendTrial: useWebMutation(EXTEND_TRIAL_MUTATION_REF),
    grantAICredits: useWebMutation(GRANT_AI_CREDITS_MUTATION_REF),
    grantEmailCredits: useWebMutation(GRANT_EMAIL_CREDITS_MUTATION_REF),
    suspendWorkspace: useWebMutation(SUSPEND_WORKSPACE_MUTATION_REF),
    reactivateWorkspace: useWebMutation(REACTIVATE_WORKSPACE_MUTATION_REF),
  };
}
