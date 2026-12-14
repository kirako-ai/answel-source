"use client";

import { useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SettingGroup,
  SettingRow,
  Textarea,
  cn,
  toast,
} from "@answel/ui";
import {
  Check,
  ChevronDown,
  Clock,
  Crown,
  Mail,
  Minus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { appConfirm } from "@/lib/appConfirm";
import { useTeamMembersSettingsConvex } from "./hooks/useSettingsSectionsConvex";
import { paidSeatWarning, type TeamMembersSettingsController } from "./useTeamMembersSettings";

type MemberRole = "owner" | "admin" | "agent" | "viewer";

export interface TeamMemberRecord {
  _id: Id<"workspaceMembers">;
  userId?: Id<"users"> | null;
  name?: string | null;
  email?: string | null;
  role: MemberRole;
}

export interface PendingInvitationRecord {
  _id: Id<"workspaceInvitations">;
  email: string;
  role: "admin" | "agent" | "viewer";
}

interface TeamMembersSectionProps {
  workspaceId: Id<"workspaces">;
  isAdmin: boolean;
  isOwner: boolean;
  currentUserId?: Id<"users"> | null;
  members: TeamMemberRecord[] | undefined;
  pendingInvitations: PendingInvitationRecord[] | undefined;
  controller: TeamMembersSettingsController;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_MATRIX: Array<{
  capability: string;
  owner: boolean;
  admin: boolean;
  member: boolean;
}> = [
  { capability: "Inbox & Tickets", owner: true, admin: true, member: true },
  { capability: "Knowledge & Engage", owner: true, admin: true, member: true },
  { capability: "AI Agent & Rules", owner: true, admin: true, member: false },
  { capability: "API Keys & Webhooks", owner: true, admin: true, member: false },
  { capability: "Billing & Team", owner: true, admin: true, member: false },
];

function parseInviteEmails(raw: string): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const email = part.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    if (EMAIL_PATTERN.test(email)) valid.push(email);
    else invalid.push(email);
  }
  return { valid, invalid };
}

function AccessMark({ allowed }: { allowed: boolean }): React.JSX.Element {
  return (
    <span
      className="inline-flex justify-center"
      role="img"
      aria-label={allowed ? "Included" : "Not included"}
    >
      {allowed ? (
        <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
      ) : (
        <Minus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}

function RolePermissionsMatrix(): React.JSX.Element {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-border bg-surface-2/80">
            <th className="px-3 py-2 font-medium text-muted-foreground">Capability</th>
            <th className="px-2 py-2 text-center font-medium text-foreground">Owner</th>
            <th className="px-2 py-2 text-center font-medium text-foreground">Admin</th>
            <th className="px-2 py-2 text-center font-medium text-foreground">Member</th>
          </tr>
        </thead>
        <tbody>
          {ROLE_MATRIX.map((row) => (
            <tr key={row.capability} className="border-b border-border last:border-0">
              <th scope="row" className="px-3 py-2 font-normal text-foreground">
                {row.capability}
              </th>
              <td className="px-2 py-2 text-center">
                <AccessMark allowed={row.owner} />
              </td>
              <td className="px-2 py-2 text-center">
                <AccessMark allowed={row.admin} />
              </td>
              <td className="px-2 py-2 text-center">
                <AccessMark allowed={row.member} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        Member is the agent role. Viewer can only read the inbox, contacts, and articles.
      </p>
    </div>
  );
}

const ASSIGNABLE_ROLES: { value: "admin" | "agent" | "viewer"; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "agent", label: "Agent" },
  { value: "viewer", label: "Viewer" },
];

function roleBadgeVariant(role: MemberRole): "snoozed" | "ai" | "secondary" | "status" {
  if (role === "owner") return "snoozed";
  if (role === "admin") return "ai";
  if (role === "agent") return "secondary";
  return "status";
}

function initials(label: string): string {
  const parts = label.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?").concat(parts[1]?.[0] ?? "").toUpperCase();
}

export function TeamMembersSection({
  workspaceId,
  isAdmin,
  isOwner,
  currentUserId,
  members,
  pendingInvitations,
  controller,
}: TeamMembersSectionProps): React.JSX.Element {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteDraft, setInviteDraft] = useState("");
  const [isSendingInvites, setIsSendingInvites] = useState(false);
  const [inviteDialogError, setInviteDialogError] = useState("");
  const { billingStatus, inviteToWorkspace } = useTeamMembersSettingsConvex(workspaceId);
  const parsedInvites = parseInviteEmails(inviteDraft);
  const transferCandidates =
    members?.filter((m) => m.role === "admin" && m.userId !== currentUserId) ?? [];

  const handleBatchInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { valid, invalid } = parseInviteEmails(inviteDraft);
    if (valid.length === 0) {
      setInviteDialogError(
        invalid.length > 0 ? "Enter at least one valid email address." : "Enter an email address."
      );
      return;
    }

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

    setIsSendingInvites(true);
    setInviteDialogError("");
    let sent = 0;
    const failures: string[] = [];
    for (const email of valid) {
      try {
        await inviteToWorkspace({
          workspaceId,
          email,
          role: controller.inviteRole,
          baseUrl: window.location.origin,
        });
        sent += 1;
      } catch (error) {
        failures.push(`${email}: ${getErrorMessage(error, "Failed to invite")}`);
      }
    }
    setIsSendingInvites(false);

    const sentLabel = sent === 1 ? "1 invitation sent" : `${sent} invitations sent`;
    const problemParts = [...failures, ...invalid.map((email) => `${email} is not a valid email`)];
    if (sent > 0 && problemParts.length === 0) {
      toast.success(sentLabel);
      setInviteDraft("");
      setInviteOpen(false);
      return;
    }
    if (sent > 0) {
      const failedEmails = failures
        .map((line) => {
          const splitAt = line.indexOf(": ");
          return splitAt === -1 ? "" : line.slice(0, splitAt);
        })
        .filter(Boolean);
      toast.success(sentLabel, problemParts.join("; "));
      setInviteDialogError(problemParts.join("\n"));
      setInviteDraft([...failedEmails, ...invalid].join("\n"));
      return;
    }
    const message = problemParts.join("\n") || "No invitations sent.";
    setInviteDialogError(message);
    toast.error("No invitations sent", failures[0] ?? invalid[0]);
  };

  return (
    <div className="space-y-6">
      <SettingGroup
        icon={<Users />}
        title="Team Members"
        description="People who can sign in to this workspace and what they can do."
        badge={
          members ? (
            <Badge variant="status" className="tabular-nums">
              {members.length}
            </Badge>
          ) : null
        }
      >
        {isAdmin && (
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <UserPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>Invite Team Member</span>
            </div>
            <Button type="button" onClick={() => setInviteOpen(true)}>
              Invite
            </Button>
          </div>
        )}

        {isAdmin && pendingInvitations && pendingInvitations.length > 0 && (
          <div className="space-y-2 px-5 py-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="label-mono text-muted-foreground">Pending Invitations</span>
            </div>
            <ul className="space-y-1.5">
              {pendingInvitations.map((invitation) => (
                <li
                  key={invitation._id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border-strong bg-surface-2/40 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate text-sm text-foreground">{invitation.email}</span>
                    <Badge variant="snoozed" dotColor="snoozed">
                      {invitation.role}
                    </Badge>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Cancel invitation for ${invitation.email}`}
                    onClick={() => controller.handleCancelInvitation(invitation._id)}
                    className="text-muted-foreground hover:bg-status-error/10 hover:text-status-error"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {members?.map((member) => {
          const label = member.name || member.email || "Unknown member";
          return (
            <SettingRow
              key={member._id}
              className="sm:gap-4"
              label={
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-[11px] text-muted-foreground"
                  >
                    {initials(label)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">{member.name || member.email}</span>
                    {member.name && member.email ? (
                      <span className="block truncate text-[13px] font-normal text-muted-foreground">
                        {member.email}
                      </span>
                    ) : null}
                  </span>
                </span>
              }
            >
              {isAdmin && member.role !== "owner" ? (
                <DropdownMenu
                  open={controller.roleDropdownOpen === member._id}
                  onOpenChange={(open) => controller.setRoleDropdownOpen(open ? member._id : null)}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Change role for ${label}`}
                      className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Badge variant={roleBadgeVariant(member.role)} className="cursor-pointer">
                        {member.role}
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      </Badge>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36">
                    {ASSIGNABLE_ROLES.map((role) => (
                      <DropdownMenuItem
                        key={role.value}
                        onSelect={() =>
                          controller.handleRoleChange(member._id, role.value, label, member.role)
                        }
                        className={cn(member.role === role.value && "font-medium")}
                      >
                        <span className="flex-1">{role.label}</span>
                        {member.role === role.value ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : null}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Badge variant={roleBadgeVariant(member.role)}>
                  {member.role === "owner" ? (
                    <Crown className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {member.role}
                </Badge>
              )}
              {isAdmin && member.userId !== currentUserId && member.role !== "owner" && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${label}`}
                  onClick={() => controller.handleRemoveMember(member._id, label)}
                  className="text-muted-foreground hover:bg-status-error/10 hover:text-status-error"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </SettingRow>
          );
        })}
      </SettingGroup>

      {isOwner && (
        <SettingGroup icon={<Crown />} title="Danger zone" className="border-status-error/30">
          <SettingRow
            label="Transfer Ownership"
            description="Transfer workspace ownership to another admin. This action cannot be undone."
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => controller.setShowTransferOwnership(true)}
              className="border-status-error/40 text-status-error hover:bg-status-error/10 hover:text-status-error"
            >
              Transfer Ownership
            </Button>
          </SettingRow>
        </SettingGroup>
      )}

      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInviteDialogError("");
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Invite member</DialogTitle>
            <DialogDescription>
              One address, or several separated by commas or new lines.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBatchInvite} className="space-y-4">
            {inviteDialogError ? (
              <Alert variant="destructive">
                <AlertDescription className="whitespace-pre-line text-foreground">
                  {inviteDialogError}
                </AlertDescription>
              </Alert>
            ) : null}
            <Textarea
              aria-label="Invite emails"
              value={inviteDraft}
              onChange={(event) => setInviteDraft(event.target.value)}
              placeholder={"alex@acme.com, sam@acme.com"}
              rows={4}
            />
            <NativeSelect
              aria-label="Invite role"
              value={controller.inviteRole}
              onChange={(event) =>
                controller.setInviteRole(event.target.value as "admin" | "agent" | "viewer")
              }
            >
              <option value="viewer">Viewer</option>
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
            </NativeSelect>
            <RolePermissionsMatrix />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSendingInvites || inviteDraft.trim().length === 0}>
                {isSendingInvites
                  ? "Sending..."
                  : parsedInvites.valid.length > 1
                    ? `Invite ${parsedInvites.valid.length}`
                    : "Invite"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(controller.showRoleConfirm)}
        onOpenChange={(open) => {
          if (!open) controller.setShowRoleConfirm(null);
        }}
      >
        <DialogContent className="max-w-md">
          {controller.showRoleConfirm && (
            <>
              <DialogHeader>
                <DialogTitle>Confirm Role Change</DialogTitle>
                <DialogDescription>
                  Change{" "}
                  <strong className="text-foreground">
                    {controller.showRoleConfirm.memberName}
                  </strong>
                  &apos;s role from{" "}
                  <strong className="text-foreground">
                    {controller.showRoleConfirm.currentRole}
                  </strong>{" "}
                  to{" "}
                  <strong className="text-foreground">{controller.showRoleConfirm.newRole}</strong>?
                </DialogDescription>
              </DialogHeader>
              {controller.showRoleConfirm.newRole === "admin" && (
                <Alert variant="warning">
                  <AlertDescription className="text-foreground">
                    Admins have full management access to this workspace.
                  </AlertDescription>
                </Alert>
              )}
              {(controller.showRoleConfirm.currentRole === "admin" ||
                controller.showRoleConfirm.currentRole === "owner") &&
                controller.showRoleConfirm.newRole !== "admin" &&
                controller.showRoleConfirm.newRole !== "owner" && (
                  <Alert variant="warning">
                    <AlertDescription className="text-foreground">
                      This will revoke their administrative privileges.
                    </AlertDescription>
                  </Alert>
                )}
              <DialogFooter>
                <Button variant="outline" onClick={() => controller.setShowRoleConfirm(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={() =>
                    controller.executeRoleChange(
                      controller.showRoleConfirm!.membershipId,
                      controller.showRoleConfirm!.newRole as "admin" | "agent" | "viewer"
                    )
                  }
                >
                  Confirm Change
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={controller.showTransferOwnership}
        onOpenChange={(open) => {
          if (!open) {
            controller.setShowTransferOwnership(false);
            controller.setTransferTargetId(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Ownership</DialogTitle>
            <DialogDescription>
              Select an admin to transfer ownership to. You will become an admin after the transfer.
            </DialogDescription>
          </DialogHeader>
          <NativeSelect
            aria-label="New owner"
            value={controller.transferTargetId ?? ""}
            onChange={(e) => controller.setTransferTargetId(e.target.value as Id<"users">)}
          >
            <option value="">Select a team member...</option>
            {transferCandidates.map((member) => (
              <option key={member.userId} value={member.userId ?? ""}>
                {member.name || member.email}
              </option>
            ))}
          </NativeSelect>
          {transferCandidates.length === 0 && (
            <p className="text-[13px] text-muted-foreground">
              Promote a member to admin first: only admins can become owner.
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                controller.setShowTransferOwnership(false);
                controller.setTransferTargetId(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={controller.handleTransferOwnership}
              disabled={!controller.transferTargetId}
            >
              Transfer Ownership
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
