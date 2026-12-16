import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { startWorkspaceTrial } from "../billing/access";
import { generateDefaultHelpCenterSlug, generateUniqueHelpCenterSlug } from "./helpCenterSlug";

/** "Ada's Workspace", or the part of the address before the @ when there is no name. */
export function defaultWorkspaceName(name: string | undefined): string {
  // Never built from the e-mail address: the name is public on the help center (#470)
  return name ? `${name}'s Workspace` : "My Workspace";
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
 * The workspace a person gets when they sign up on their own: owner membership (#467), trial
 * started, and the account's current workspace set to it. Without a chosen name it is named
 * after the person, and its help center address stays neutral until it is renamed (#470).
 */
export async function createOwnWorkspace(
  db: DatabaseWriter,
  userId: Id<"users">,
  account: { name?: string; email: string; workspaceName?: string },
  now: number
): Promise<Id<"workspaces">> {
  const chosenName = account.workspaceName?.trim();
  const workspaceId = await db.insert("workspaces", {
    name: chosenName || defaultWorkspaceName(account.name),
    createdAt: now,
    helpCenterAccessPolicy: "public",
    ...(chosenName
      ? { helpCenterSlug: await generateUniqueHelpCenterSlug(db, chosenName) }
      : { helpCenterSlug: await generateDefaultHelpCenterSlug(db), helpCenterSlugIsDefault: true }),
  });
  await db.insert("workspaceMembers", {
    userId,
    workspaceId,
    role: "owner",
    createdAt: now,
  });
  // users.role only knows "admin" and "agent": "admin" is the closest, as for an invited admin
  await db.patch(userId, { workspaceId, role: "admin" });
  await startWorkspaceTrial({ db }, workspaceId, now);
  return workspaceId;
}

/**
 * Gives a workspace that still has its neutral sign-up address one made from the name it has
 * just been given (#470). An address an admin set, or one already made from a real name, is
 * never changed. Returns the new address, or null when nothing changed.
 */
export async function adoptHelpCenterSlugFromName(
  db: DatabaseWriter,
  workspace: Doc<"workspaces">,
  name: string
): Promise<string | null> {
  if (!workspace.helpCenterSlugIsDefault) {
    return null;
  }
  const helpCenterSlug = await generateUniqueHelpCenterSlug(db, name, workspace._id);
  await db.patch(workspace._id, { helpCenterSlug, helpCenterSlugIsDefault: undefined });
  return helpCenterSlug;
}
