import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { startWorkspaceTrial } from "../billing/access";
import { generateUniqueHelpCenterSlug } from "./helpCenterSlug";

/** "Ada's Workspace", or the part of the address before the @ when there is no name. */
export function defaultWorkspaceName(name: string | undefined, email: string): string {
  return name ? `${name}'s Workspace` : `${email.split("@")[0]}'s Workspace`;
}

/** True when a pending invitation is waiting for this (normalized) address. */
export async function hasPendingInvitation(db: DatabaseReader, email: string): Promise<boolean> {
  const invitations = await db
    .query("workspaceInvitations")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  return invitations.some((invitation) => invitation.status === "pending");
}

/**
 * The workspace a person gets when they sign up on their own: admin membership, trial started,
 * and the account's current workspace set to it.
 */
export async function createOwnWorkspace(
  db: DatabaseWriter,
  userId: Id<"users">,
  workspaceName: string,
  now: number
): Promise<Id<"workspaces">> {
  const workspaceId = await db.insert("workspaces", {
    name: workspaceName,
    createdAt: now,
    helpCenterAccessPolicy: "public",
    helpCenterSlug: await generateUniqueHelpCenterSlug(db, workspaceName),
  });
  await db.insert("workspaceMembers", {
    userId,
    workspaceId,
    role: "admin",
    createdAt: now,
  });
  await db.patch(userId, { workspaceId, role: "admin" });
  await startWorkspaceTrial({ db }, workspaceId, now);
  return workspaceId;
}
