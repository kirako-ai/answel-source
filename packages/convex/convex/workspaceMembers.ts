import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  query,
  mutation,
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedUserFromSession } from "./auth";
import { buildInvitationEmail, buildWorkspaceAddedEmail, sendEmail } from "./email";
import { authAction, authMutation } from "./lib/authWrappers";
import {
  hasPermission,
  requirePermission,
  isWorkspaceOwner,
  assignableRoleValidator,
  getPermissionsForRole,
  getWorkspaceMembership,
  Role,
} from "./permissions";
import { logAudit } from "./auditLogs";
import { revokeMemberGrants } from "./oauth";
import { createError } from "./utils/errors";
import { scheduleSeatSync } from "./billing/seats";
import {
  scheduleUserContactSync,
  scheduleWorkspaceMemberContactSync,
} from "./kirakoContactSync";
import { isReviewDemoEmail } from "./reviewDemo";
import {
  generateInvitationToken,
  hashInvitationToken,
  isWellFormedInvitationToken,
} from "./lib/invitationTokens";

// The store review account stays in its demo workspace (#36, reviewDemo.ts)
function assertNotReviewDemo(email: string | undefined) {
  if (isReviewDemoEmail(email)) {
    throw createError("PERMISSION_DENIED", "This address is reserved and cannot join a workspace");
  }
}

type InternalMutationRef<
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"mutation", "internal", Args, Return>;

type CreateInvitationArgs = {
  inviterId: Id<"users">;
  workspaceId: Id<"workspaces">;
  email: string;
  role: Role;
  tokenHash?: string;
};

type CreateInvitationResult = {
  status: "added" | "invited";
  workspaceName: string;
  inviterName?: string | null;
  targetEmail: string;
};

// TS2589 hotspot: generated internal.workspaceMembers.createInvitation triggers deep instantiation
const CREATE_INVITATION_REF = makeFunctionReference<
  "mutation",
  CreateInvitationArgs,
  CreateInvitationResult
>("workspaceMembers:createInvitation") as unknown as InternalMutationRef<
  CreateInvitationArgs,
  CreateInvitationResult
>;

function getShallowRunMutation(ctx: { runMutation: unknown }) {
  return ctx.runMutation as <Args extends Record<string, unknown>, Return>(
    mutationRef: InternalMutationRef<Args, Return>,
    mutationArgs: Args
  ) => Promise<Return>;
}

export const listByUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }

    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const workspaces = await Promise.all(
      memberships.map(async (m) => {
        const workspace = await ctx.db.get(m.workspaceId);
        return workspace ? { ...workspace, role: m.role } : null;
      })
    );

    return workspaces.filter((w) => w !== null);
  },
});

export const listByWorkspace = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }

    // Check if user has permission to read team members
    const canReadUsers = await hasPermission(ctx, user._id, args.workspaceId, "users.read");

    if (!canReadUsers) {
      return [];
    }

    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const members = await Promise.all(
      memberships.map(async (m) => {
        const memberUser = await ctx.db.get(m.userId);
        return memberUser
          ? {
              _id: m._id,
              userId: m.userId,
              email: memberUser.email,
              name: memberUser.name,
              role: m.role,
              permissions: m.permissions,
              createdAt: m.createdAt,
            }
          : null;
      })
    );

    return members.filter((m) => m !== null);
  },
});

export const add = authMutation({
  args: {
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    role: assignableRoleValidator,
  },
  permission: "users.invite",
  handler: async (ctx, args) => {
    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) {
      throw createError("NOT_FOUND", "User not found");
    }
    assertNotReviewDemo(targetUser.email);

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    const existing = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", args.userId).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (existing) {
      return existing._id;
    }

    const membershipId = await ctx.db.insert("workspaceMembers", {
      userId: args.userId,
      workspaceId: args.workspaceId,
      role: args.role,
      createdAt: Date.now(),
    });
    await scheduleSeatSync(ctx, args.workspaceId);
    await scheduleWorkspaceMemberContactSync(ctx, args.workspaceId);

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "user.invited",
      resourceType: "workspaceMember",
      resourceId: membershipId,
      metadata: {
        targetUserId: args.userId,
        role: args.role,
        method: "direct_add",
      },
    });

    return membershipId;
  },
});

export const updateRole = authMutation({
  args: {
    membershipId: v.id("workspaceMembers"),
    role: assignableRoleValidator,
  },
  permission: "users.manage",
  resolveWorkspaceId: async (ctx, args) => {
    const membership = await ctx.db.get(args.membershipId);
    if (!membership) {
      throw createError("NOT_FOUND", "Membership not found");
    }
    return membership.workspaceId;
  },
  handler: async (ctx, args) => {
    const membership = await ctx.db.get(args.membershipId);
    if (!membership) {
      throw createError("NOT_FOUND", "Membership not found");
    }

    // Cannot change owner role (owner transfer is separate)
    if (membership.role === "owner") {
      throw createError("CONFLICT", "Cannot change owner role. Use ownership transfer instead.");
    }

    // Prevent privilege escalation: non-owners cannot make someone admin
    const isOwner = await isWorkspaceOwner(ctx, ctx.user._id, membership.workspaceId);
    if (args.role === "admin" && !isOwner) {
      // Check if current user is admin - admins can promote to admin
      const userMembership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", ctx.user._id).eq("workspaceId", membership.workspaceId)
        )
        .first();
      if (userMembership?.role !== "admin" && userMembership?.role !== "owner") {
        throw createError("PERMISSION_DENIED", "Only owners and admins can promote users to admin");
      }
    }

    // Update role and set default permissions for the new role
    const newPermissions = getPermissionsForRole(args.role as Role);
    await ctx.db.patch(args.membershipId, {
      role: args.role,
      permissions: newPermissions,
    });

    await logAudit(ctx, {
      workspaceId: membership.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "user.role.changed",
      resourceType: "workspaceMember",
      resourceId: args.membershipId,
      metadata: {
        targetUserId: membership.userId,
        previousRole: membership.role,
        newRole: args.role,
      },
    });

    return { success: true };
  },
});

export const remove = authMutation({
  args: {
    membershipId: v.id("workspaceMembers"),
  },
  permission: "users.remove",
  resolveWorkspaceId: async (ctx, args) => {
    const membership = await ctx.db.get(args.membershipId);
    if (!membership) {
      throw createError("NOT_FOUND", "Membership not found");
    }
    return membership.workspaceId;
  },
  handler: async (ctx, args) => {
    const membership = await ctx.db.get(args.membershipId);
    if (!membership) {
      throw createError("NOT_FOUND", "Membership not found");
    }

    // Cannot remove owner
    if (membership.role === "owner") {
      throw createError("CONFLICT", "Cannot remove workspace owner. Transfer ownership first.");
    }

    await ctx.db.delete(args.membershipId);
    // The apps they connected by OAuth (#270) lose their access with them
    await revokeMemberGrants(ctx, membership.userId, membership.workspaceId, ctx.user._id);
    await scheduleSeatSync(ctx, membership.workspaceId);
    await scheduleWorkspaceMemberContactSync(ctx, membership.workspaceId);
    await scheduleUserContactSync(ctx, membership.userId);

    await logAudit(ctx, {
      workspaceId: membership.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "user.removed",
      resourceType: "workspaceMember",
      resourceId: args.membershipId,
      metadata: {
        removedUserId: membership.userId,
        removedRole: membership.role,
      },
    });

    return { success: true };
  },
});

export const createInvitation = internalMutation({
  args: {
    inviterId: v.id("users"),
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: assignableRoleValidator,
    tokenHash: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.inviterId);
    if (!user) {
      throw createError("PERMISSION_DENIED", "Unauthorized");
    }

    const normalizedEmail = args.email.toLowerCase();
    assertNotReviewDemo(normalizedEmail);

    // Check permission to invite users
    await requirePermission(ctx, args.inviterId, args.workspaceId, "users.invite");

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw createError("NOT_FOUND", "Workspace not found");
    }

    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .first();

    if (existingUser) {
      const existingMembership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", existingUser._id).eq("workspaceId", args.workspaceId)
        )
        .first();

      if (existingMembership) {
        throw createError("ALREADY_EXISTS", "User is already a member of this workspace");
      }

      await ctx.db.insert("workspaceMembers", {
        userId: existingUser._id,
        workspaceId: args.workspaceId,
        role: args.role,
        createdAt: Date.now(),
      });
      await scheduleSeatSync(ctx, args.workspaceId);
      await scheduleWorkspaceMemberContactSync(ctx, args.workspaceId);

      await logAudit(ctx, {
        workspaceId: args.workspaceId,
        actorId: args.inviterId,
        actorType: "user",
        action: "user.invited",
        resourceType: "workspaceMember",
        resourceId: existingUser._id,
        metadata: {
          targetUserId: existingUser._id,
          targetEmail: normalizedEmail,
          role: args.role,
          method: "existing_user_add",
        },
      });

      return {
        status: "added" as const,
        workspaceName: workspace.name,
        inviterName: user.name || user.email,
        targetEmail: normalizedEmail,
      };
    }

    const existingInvitation = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_email_workspace", (q) =>
        q.eq("email", normalizedEmail).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (existingInvitation && existingInvitation.status === "pending") {
      throw createError("CONFLICT", "Invitation already sent to this email");
    }

    await ctx.db.insert("workspaceInvitations", {
      workspaceId: args.workspaceId,
      email: normalizedEmail,
      role: args.role,
      invitedBy: user._id,
      status: "pending",
      createdAt: Date.now(),
      ...(args.tokenHash ? { tokenHash: args.tokenHash } : {}),
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: args.inviterId,
      actorType: "user",
      action: "user.invited",
      resourceType: "workspaceInvitation",
      metadata: {
        targetEmail: normalizedEmail,
        role: args.role,
        method: "email_invite",
      },
    });

    return {
      status: "invited" as const,
      workspaceName: workspace.name,
      inviterName: user.name || user.email,
      targetEmail: normalizedEmail,
    };
  },
});

export const inviteToWorkspace = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: assignableRoleValidator,
    baseUrl: v.string(),
  },
  permission: "users.invite",
  handler: async (ctx, args): Promise<{ status: "added" | "invited" }> => {
    const runMutation = getShallowRunMutation(ctx);
    // The link carries a secret so the sign-up page can show which workspace invites (#380)
    const token = generateInvitationToken();
    const result = await runMutation(CREATE_INVITATION_REF, {
      inviterId: ctx.user._id,
      workspaceId: args.workspaceId,
      email: args.email,
      role: args.role,
      tokenHash: await hashInvitationToken(token),
    });

    if (result.status === "added") {
      await sendEmail(
        result.targetEmail,
        buildWorkspaceAddedEmail(
          result.workspaceName,
          result.inviterName ?? "A team member",
          args.baseUrl
        )
      );
    } else {
      const acceptLink = `${args.baseUrl}/invite/accept?invitation=${token}`;
      await sendEmail(
        result.targetEmail,
        buildInvitationEmail(result.workspaceName, result.inviterName ?? "A team member", acceptLink)
      );
    }

    return { status: result.status };
  },
});

// The signed-in account with a proven address, whether or not it has a workspace yet: an
// invited person who signed up has none before accepting (#380).
async function getSessionUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    return null;
  }
  const user = await ctx.db.get(userId);
  if (!user?.email) {
    return null;
  }
  return user;
}

export const acceptInvitation = mutation({
  args: {
    invitationId: v.id("workspaceInvitations"),
  },
  handler: async (ctx, args) => {
    const user = await getSessionUser(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }

    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation) {
      throw createError("NOT_FOUND", "Invitation not found");
    }

    if (invitation.email !== user.email) {
      throw createError("PERMISSION_DENIED", "This invitation is not for you");
    }

    if (user.emailVerificationTime === undefined) {
      throw createError("CONFLICT", "Verify your email address before accepting this invitation");
    }

    if (invitation.status !== "pending") {
      throw createError("CONFLICT", "Invitation is no longer valid");
    }

    await ctx.db.insert("workspaceMembers", {
      userId: user._id,
      workspaceId: invitation.workspaceId,
      role: invitation.role,
      createdAt: Date.now(),
    });

    await ctx.db.patch(args.invitationId, { status: "accepted" });
    await scheduleSeatSync(ctx, invitation.workspaceId);
    await scheduleWorkspaceMemberContactSync(ctx, invitation.workspaceId);

    // An account without a workspace of its own opens in the one it just joined
    if (!user.workspaceId || !user.role) {
      await ctx.db.patch(user._id, {
        workspaceId: invitation.workspaceId,
        role: invitation.role === "admin" ? "admin" : "agent",
      });
    }

    await logAudit(ctx, {
      workspaceId: invitation.workspaceId,
      actorId: user._id,
      actorType: "user",
      action: "user.invited",
      resourceType: "workspaceInvitation",
      resourceId: args.invitationId,
      metadata: {
        invitationStatus: "accepted",
        role: invitation.role,
        invitedBy: invitation.invitedBy,
      },
    });

    return { success: true };
  },
});

export const getPendingInvitations = query({
  args: {},
  handler: async (ctx) => {
    const user = await getSessionUser(ctx);
    if (!user?.email || user.emailVerificationTime === undefined) {
      return [];
    }
    const email = user.email;

    const invitations = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_email", (q) => q.eq("email", email))
      .filter((q) => q.eq(q.field("status"), "pending"))
      .collect();

    const withWorkspaces = await Promise.all(
      invitations.map(async (inv) => {
        const workspace = await ctx.db.get(inv.workspaceId);
        const inviter = await ctx.db.get(inv.invitedBy);
        return {
          _id: inv._id,
          workspaceId: inv.workspaceId,
          role: inv.role,
          workspaceName: workspace?.name,
          inviterName: inviter?.name || inviter?.email,
        };
      })
    );

    return withWorkspaces;
  },
});

// What the invitation link shows before signing in (#380): only to whoever holds the link's
// secret, which only the invited inbox received. Null for an unknown or used invitation.
export const getInvitationPreview = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    if (!isWellFormedInvitationToken(args.token)) {
      return null;
    }
    const tokenHash = await hashInvitationToken(args.token);
    const invitation = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!invitation || invitation.status !== "pending") {
      return null;
    }
    const workspace = await ctx.db.get(invitation.workspaceId);
    if (!workspace) {
      return null;
    }
    const inviter = await ctx.db.get(invitation.invitedBy);
    return {
      email: invitation.email,
      workspaceName: workspace.name,
      inviterName: inviter?.name || inviter?.email || null,
      role: invitation.role,
    };
  },
});

export const getWorkspacePendingInvitations = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }

    // Check permission to read users
    const canReadUsers = await hasPermission(ctx, user._id, args.workspaceId, "users.read");

    if (!canReadUsers) {
      return [];
    }

    const invitations = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .filter((q) => q.eq(q.field("status"), "pending"))
      .collect();

    const withInviters = await Promise.all(
      invitations.map(async (inv) => {
        const inviter = await ctx.db.get(inv.invitedBy);
        // Everything but the link's token hash
        return {
          _id: inv._id,
          _creationTime: inv._creationTime,
          workspaceId: inv.workspaceId,
          email: inv.email,
          role: inv.role,
          invitedBy: inv.invitedBy,
          status: inv.status,
          createdAt: inv.createdAt,
          inviterName: inviter?.name || inviter?.email,
        };
      })
    );

    return withInviters;
  },
});

export const cancelInvitation = authMutation({
  args: {
    invitationId: v.id("workspaceInvitations"),
  },
  permission: "users.manage",
  resolveWorkspaceId: async (ctx, args) => {
    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation) {
      throw createError("NOT_FOUND", "Invitation not found");
    }
    return invitation.workspaceId;
  },
  handler: async (ctx, args) => {
    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation) {
      throw createError("NOT_FOUND", "Invitation not found");
    }

    await ctx.db.patch(args.invitationId, { status: "declined" });

    await logAudit(ctx, {
      workspaceId: invitation.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "user.removed",
      resourceType: "workspaceInvitation",
      resourceId: args.invitationId,
      metadata: {
        invitationStatus: "declined",
        targetEmail: invitation.email,
      },
    });

    return { success: true };
  },
});

// Transfer workspace ownership (task 3.2)
export const transferOwnership = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    newOwnerId: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Only current owner can transfer ownership
    const isOwner = await isWorkspaceOwner(ctx, ctx.user._id, args.workspaceId);
    if (!isOwner) {
      throw createError("PERMISSION_DENIED", "Only the workspace owner can transfer ownership");
    }

    // Transferring to oneself would demote the only owner and leave the workspace without one
    if (args.newOwnerId === ctx.user._id) {
      throw createError("INVALID_INPUT", "You already own this workspace");
    }

    // New owner must be an existing member
    const newOwnerMembership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", args.newOwnerId).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (!newOwnerMembership) {
      throw createError("INVALID_INPUT", "New owner must be an existing workspace member");
    }

    // Get current owner's membership
    const currentOwnerMembership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", ctx.user._id).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (!currentOwnerMembership) {
      throw createError("NOT_FOUND", "Current owner membership not found");
    }

    // Update new owner to owner role
    const ownerPermissions = getPermissionsForRole("owner");
    await ctx.db.patch(newOwnerMembership._id, {
      role: "owner",
      permissions: ownerPermissions,
    });

    // Demote current owner to admin
    const adminPermissions = getPermissionsForRole("admin");
    await ctx.db.patch(currentOwnerMembership._id, {
      role: "admin",
      permissions: adminPermissions,
    });

    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: ctx.user._id,
      actorType: "user",
      action: "user.ownership.transferred",
      resourceType: "workspaceMember",
      resourceId: newOwnerMembership._id,
      metadata: {
        previousOwnerId: ctx.user._id,
        newOwnerId: args.newOwnerId,
      },
    });

    return { success: true };
  },
});

// What the signed-in member may do in a workspace (role permissions, or the custom list when
// one is set). Pages use it to show an access-denied state instead of calling queries that
// would refuse them (#317). Null for a non-member.
// Null rather than an error when signed out: the app still asks for a moment while one session
// replaces another in the tab (#488), and an error there takes the whole page down
export const getMyPermissions = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }
    const membership = await getWorkspaceMembership(ctx, user._id, args.workspaceId);
    if (!membership) {
      return null;
    }
    return membership.permissions && membership.permissions.length > 0
      ? membership.permissions
      : getPermissionsForRole(membership.role as Role);
  },
});

// Get user's role in a workspace
export const getMemberRole = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }

    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", user._id).eq("workspaceId", args.workspaceId)
      )
      .first();

    if (!membership) {
      return null;
    }

    return {
      role: membership.role,
      permissions: membership.permissions,
      isOwner: membership.role === "owner",
    };
  },
});
