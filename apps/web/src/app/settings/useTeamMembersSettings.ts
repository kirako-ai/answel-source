"use client";

import { useState } from "react";
import { appConfirm } from "@/lib/appConfirm";
import type { Id } from "@answel/convex/dataModel";
import {
  useTeamMembersSettingsConvex,
  type BillingStatus,
} from "./hooks/useSettingsSectionsConvex";
import { getErrorMessage } from "@answel/web-shared";

type WorkspaceMemberRole = "owner" | "admin" | "agent" | "viewer";

export interface RoleConfirmState {
  membershipId: Id<"workspaceMembers">;
  memberName: string;
  currentRole: string;
  newRole: WorkspaceMemberRole;
}

interface UseTeamMembersSettingsOptions {
  workspaceId?: Id<"workspaces"> | null;
  onError: (error: unknown, fallbackMessage: string, nextAction: string) => void;
}

export interface TeamMembersSettingsController {
  inviteEmail: string;
  setInviteEmail: (value: string) => void;
  inviteRole: "admin" | "agent" | "viewer";
  setInviteRole: (value: "admin" | "agent" | "viewer") => void;
  isInviting: boolean;
  inviteError: string;
  inviteSuccess: string;
  roleDropdownOpen: string | null;
  setRoleDropdownOpen: (value: string | null) => void;
  showTransferOwnership: boolean;
  setShowTransferOwnership: (value: boolean) => void;
  transferTargetId: Id<"users"> | null;
  setTransferTargetId: (value: Id<"users"> | null) => void;
  showRoleConfirm: RoleConfirmState | null;
  setShowRoleConfirm: (value: RoleConfirmState | null) => void;
  handleInvite: (e: React.FormEvent<HTMLFormElement>) => Promise<void>;
  handleRoleChange: (
    membershipId: Id<"workspaceMembers">,
    newRole: WorkspaceMemberRole,
    memberName: string,
    currentRole: string
  ) => Promise<void>;
  executeRoleChange: (
    membershipId: Id<"workspaceMembers">,
    newRole: "admin" | "agent" | "viewer"
  ) => Promise<void>;
  handleTransferOwnership: () => Promise<void>;
  handleRemoveMember: (membershipId: Id<"workspaceMembers">, memberName: string) => Promise<void>;
  handleCancelInvitation: (invitationId: Id<"workspaceInvitations">) => Promise<void>;
}

function seatPrice(currency: string | null): string {
  if (currency === "eur") return "9 € per month (90 € per year on a yearly plan)";
  if (currency === "usd") return "$9 per month ($90 per year on a yearly plan)";
  return "9 per month (90 per year on a yearly plan)";
}

/**
 * Warning shown before an invitation that will add a paid seat (#48): the workspace already
 * has its included seats taken by members and pending invitations. `null`: no warning.
 */
export function paidSeatWarning(billing: BillingStatus | undefined): string | null {
  if (!billing?.enforced) return null;
  const { members, pendingInvitations, included } = billing.seats;
  if (members + pendingInvitations < included) return null;
  const price = seatPrice(billing.currency);
  const subscribed = billing.status === "active" || billing.status === "past_due";
  if (subscribed && billing.subscriptionTrialing) {
    // Seats added during the Stripe trial are not prorated (proration_behavior "none"): they are
    // billed in full with the first payment, at the end of the trial
    const firstPayment =
      billing.currentPeriodEnd !== null
        ? `on ${new Date(billing.currentPeriodEnd).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`
        : "when the trial ends";
    return `Your plan includes ${included} seats and they are all taken. When this person joins, a seat is added to your subscription at ${price}, excluding taxes. Your subscription is still in its free trial: nothing is charged now, and the seat is billed with the first payment ${firstPayment}. Removing the member before then removes the seat at no cost.`;
  }
  return subscribed
    ? `Your plan includes ${included} seats and they are all taken. When this person joins, a seat is added to your subscription at ${price}, excluding taxes. The rest of the current period is charged right away, prorated. Removing a member later removes the seat, without refund for the current period.`
    : `Your plan includes ${included} seats and they are all taken. When you subscribe, each member beyond ${included} is billed ${price}, excluding taxes.`;
}

export function useTeamMembersSettings({
  workspaceId,
  onError,
}: UseTeamMembersSettingsOptions): TeamMembersSettingsController {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "agent" | "viewer">("agent");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [roleDropdownOpen, setRoleDropdownOpen] = useState<string | null>(null);
  const [showTransferOwnership, setShowTransferOwnership] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<Id<"users"> | null>(null);
  const [showRoleConfirm, setShowRoleConfirm] = useState<RoleConfirmState | null>(null);
  const {
    billingStatus,
    cancelInvitation,
    inviteToWorkspace,
    removeMember,
    transferOwnership,
    updateRole,
  } = useTeamMembersSettingsConvex(workspaceId);

  const handleInvite = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!workspaceId || !inviteEmail.trim()) return;

    const seatWarning = paidSeatWarning(billingStatus);
    if (
      seatWarning &&
      !(await appConfirm({
        title: "This adds a paid seat",
        message: seatWarning,
        confirmText: "Invite",
      }))
    ) {
      return;
    }

    setIsInviting(true);
    setInviteError("");
    setInviteSuccess("");

    try {
      const result = await inviteToWorkspace({
        workspaceId,
        email: inviteEmail.trim().toLowerCase(),
        role: inviteRole,
        baseUrl: window.location.origin,
      });

      if (result.status === "added") {
        setInviteSuccess("User added to workspace!");
      } else {
        setInviteSuccess("Invitation sent!");
      }
      setInviteEmail("");
      setInviteRole("agent");
    } catch (err) {
      setInviteError(getErrorMessage(err, "Failed to invite user"));
    } finally {
      setIsInviting(false);
    }
  };

  const executeRoleChange = async (
    membershipId: Id<"workspaceMembers">,
    newRole: "admin" | "agent" | "viewer"
  ) => {
    try {
      await updateRole({ membershipId, role: newRole });
      setShowRoleConfirm(null);
    } catch (err) {
      onError(err, "Failed to update role", "Refresh the member list and try again.");
    }
  };

  const handleRoleChange = async (
    membershipId: Id<"workspaceMembers">,
    newRole: WorkspaceMemberRole,
    memberName: string,
    currentRole: string
  ) => {
    setRoleDropdownOpen(null);

    const isPrivilegeChange =
      (newRole === "admin" && currentRole !== "owner") ||
      newRole === "owner" ||
      currentRole === "admin" ||
      currentRole === "owner";

    if (isPrivilegeChange) {
      setShowRoleConfirm({ membershipId, memberName, currentRole, newRole });
      return;
    }

    await executeRoleChange(membershipId, newRole);
  };

  const handleTransferOwnership = async () => {
    if (!workspaceId || !transferTargetId) return;

    try {
      await transferOwnership({ workspaceId, newOwnerId: transferTargetId });
      setShowTransferOwnership(false);
      setTransferTargetId(null);
    } catch (err) {
      onError(err, "Failed to transfer ownership", "Verify target admin permissions and try again.");
    }
  };

  const handleRemoveMember = async (membershipId: Id<"workspaceMembers">, memberName: string) => {
    if (!(await appConfirm(`Are you sure you want to remove ${memberName} from this workspace?`))) {
      return;
    }

    try {
      await removeMember({ membershipId });
    } catch (err) {
      onError(err, "Failed to remove member", "Try again in a moment.");
    }
  };

  const handleCancelInvitation = async (invitationId: Id<"workspaceInvitations">) => {
    try {
      await cancelInvitation({ invitationId });
    } catch (err) {
      onError(err, "Failed to cancel invitation", "Refresh invitations and retry.");
    }
  };

  return {
    inviteEmail,
    setInviteEmail,
    inviteRole,
    setInviteRole,
    isInviting,
    inviteError,
    inviteSuccess,
    roleDropdownOpen,
    setRoleDropdownOpen,
    showTransferOwnership,
    setShowTransferOwnership,
    transferTargetId,
    setTransferTargetId,
    showRoleConfirm,
    setShowRoleConfirm,
    handleInvite,
    handleRoleChange,
    executeRoleChange,
    handleTransferOwnership,
    handleRemoveMember,
    handleCancelInvitation,
  };
}
