"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

type MemberRole = "owner" | "admin" | "agent" | "viewer";

/** What deleting the account does to one workspace (accountDeletion:getDeletionPlan, #36). */
export type AccountWorkspaceOutcome =
  | "delete_workspace"
  | "leave"
  | "transfer_ownership"
  | "promote_admin";

export type DeletionPlanWorkspace = {
  workspaceId: Id<"workspaces">;
  name: string;
  role: MemberRole;
  outcome: AccountWorkspaceOutcome;
  otherMemberCount: number;
  candidates: Array<{
    membershipId: Id<"workspaceMembers">;
    userId: Id<"users">;
    name: string | null;
    email: string | null;
    role: MemberRole;
  }>;
};

export type DeletionPlan = {
  email: string | null;
  workspaces: DeletionPlanWorkspace[];
  canDelete: boolean;
};

const DELETION_PLAN_REF = webQueryRef<Record<string, never>, DeletionPlan>(
  "accountDeletion:getDeletionPlan"
);

const DELETE_MY_ACCOUNT_REF = webMutationRef<
  { confirmEmail: string; deleteWorkspaceIds: Array<Id<"workspaces">> },
  { deletedWorkspaceCount: number }
>("accountDeletion:deleteMyAccount");

/** The deletion plan is read only while `enabled`: the query fails once the account is gone. */
export function useAccountDeletionConvex(enabled: boolean) {
  return {
    plan: useWebQuery(DELETION_PLAN_REF, enabled ? {} : "skip"),
    deleteMyAccount: useWebMutation(DELETE_MY_ACCOUNT_REF),
  };
}
