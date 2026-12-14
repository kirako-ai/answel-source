import type { Id } from "@answel/convex/dataModel";

/** What deleting the account does to one workspace (accountDeletion:getDeletionPlan, #36). */
export type AccountWorkspaceOutcome =
  | "delete_workspace"
  | "leave"
  | "transfer_ownership"
  | "promote_admin";

export type DeletionCandidate = {
  membershipId: Id<"workspaceMembers">;
  userId: Id<"users">;
  name: string | null;
  email: string | null;
  role: "owner" | "admin" | "agent" | "viewer";
};

export type DeletionPlanWorkspace = {
  workspaceId: Id<"workspaces">;
  name: string;
  role: "owner" | "admin" | "agent" | "viewer";
  outcome: AccountWorkspaceOutcome;
  otherMemberCount: number;
  candidates: DeletionCandidate[];
};

export type DeletionPlan = {
  email: string | null;
  workspaces: DeletionPlanWorkspace[];
  canDelete: boolean;
};

export function describeWorkspaceOutcome(workspace: DeletionPlanWorkspace): string {
  switch (workspace.outcome) {
    case "delete_workspace":
      return "You are its only member: the workspace, its conversations, contacts and content are deleted with your account. An active subscription is canceled without refund.";
    case "leave":
      return `You leave this workspace. Its ${workspace.otherMemberCount} other member${workspace.otherMemberCount === 1 ? "" : "s"} keep it, with the messages you wrote.`;
    case "transfer_ownership":
      return "You own this workspace and other members use it. Make one of them the owner first.";
    case "promote_admin":
      return "You are the only admin of this workspace. Make another member an admin first.";
  }
}

/** The workspaces deleted with the account: the app sends them back to confirm the plan. */
export function workspacesDeletedWithAccount(plan: DeletionPlan): Array<Id<"workspaces">> {
  return plan.workspaces
    .filter((workspace) => workspace.outcome === "delete_workspace")
    .map((workspace) => workspace.workspaceId);
}

/** The typed address must be the account's, ignoring case and surrounding spaces. */
export function isDeletionConfirmed(plan: DeletionPlan, typedEmail: string): boolean {
  const email = plan.email?.trim().toLowerCase();
  return plan.canDelete && !!email && typedEmail.trim().toLowerCase() === email;
}
