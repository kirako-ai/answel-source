import type { Id } from "@answel/convex/dataModel";
import { makeFunctionReference } from "convex/server";
import { useMobileMutation, useMobileQuery } from "../../lib/convex/hooks";
import type { DeletionPlan } from "../../utils/accountDeletion";

type DeleteMyAccountArgs = {
  confirmEmail: string;
  deleteWorkspaceIds: Array<Id<"workspaces">>;
};

type TransferOwnershipArgs = {
  workspaceId: Id<"workspaces">;
  newOwnerId: Id<"users">;
};

type UpdateRoleArgs = {
  membershipId: Id<"workspaceMembers">;
  role: "admin" | "agent";
};

const DELETION_PLAN_QUERY_REF = makeFunctionReference<"query", Record<string, never>, DeletionPlan>(
  "accountDeletion:getDeletionPlan"
);
const DELETE_MY_ACCOUNT_MUTATION_REF = makeFunctionReference<
  "mutation",
  DeleteMyAccountArgs,
  { deletedWorkspaceCount: number }
>("accountDeletion:deleteMyAccount");
const TRANSFER_OWNERSHIP_MUTATION_REF = makeFunctionReference<
  "mutation",
  TransferOwnershipArgs,
  { success: true }
>("workspaceMembers:transferOwnership");
const UPDATE_ROLE_MUTATION_REF = makeFunctionReference<
  "mutation",
  UpdateRoleArgs,
  { success: true }
>("workspaceMembers:updateRole");

export function useAccountDeletionConvex(enabled: boolean) {
  return {
    plan: useMobileQuery(DELETION_PLAN_QUERY_REF, enabled ? {} : "skip"),
    deleteMyAccount: useMobileMutation(DELETE_MY_ACCOUNT_MUTATION_REF),
    transferOwnership: useMobileMutation(TRANSFER_OWNERSHIP_MUTATION_REF),
    updateRole: useMobileMutation(UPDATE_ROLE_MUTATION_REF),
  };
}
