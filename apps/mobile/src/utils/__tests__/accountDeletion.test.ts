import { describe, expect, it } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import {
  describeWorkspaceOutcome,
  isDeletionConfirmed,
  workspacesDeletedWithAccount,
  type DeletionPlan,
  type DeletionPlanWorkspace,
} from "../accountDeletion";

function workspace(
  id: string,
  outcome: DeletionPlanWorkspace["outcome"],
  otherMemberCount = 0
): DeletionPlanWorkspace {
  return {
    workspaceId: id as Id<"workspaces">,
    name: id,
    role: "admin",
    outcome,
    otherMemberCount,
    candidates: [],
  };
}

const plan: DeletionPlan = {
  email: "me@example.com",
  workspaces: [workspace("alone", "delete_workspace"), workspace("team", "leave", 2)],
  canDelete: true,
};

describe("account deletion helpers", () => {
  it("lists the workspaces deleted with the account", () => {
    expect(workspacesDeletedWithAccount(plan)).toEqual(["alone"]);
  });

  it("confirms only with the account's address", () => {
    expect(isDeletionConfirmed(plan, " Me@Example.com ")).toBe(true);
    expect(isDeletionConfirmed(plan, "other@example.com")).toBe(false);
    expect(isDeletionConfirmed(plan, "")).toBe(false);
  });

  it("never confirms while a workspace must be handed over", () => {
    const blocked: DeletionPlan = {
      ...plan,
      workspaces: [workspace("team", "transfer_ownership", 1)],
      canDelete: false,
    };
    expect(isDeletionConfirmed(blocked, "me@example.com")).toBe(false);
  });

  it("explains each outcome", () => {
    expect(describeWorkspaceOutcome(workspace("a", "delete_workspace"))).toMatch(/deleted/);
    expect(describeWorkspaceOutcome(workspace("b", "leave", 1))).toMatch(/1 other member keep/);
    expect(describeWorkspaceOutcome(workspace("c", "leave", 3))).toMatch(/3 other members/);
    expect(describeWorkspaceOutcome(workspace("d", "transfer_ownership", 1))).toMatch(/owner/);
    expect(describeWorkspaceOutcome(workspace("e", "promote_admin", 1))).toMatch(/admin/);
  });
});
