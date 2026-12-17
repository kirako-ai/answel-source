"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { Alert, AlertDescription, Button, Input } from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuthOptional } from "@/contexts/AuthContext";
import { appConfirm } from "@/lib/appConfirm";
import {
  useAccountDeletionConvex,
  type DeletionPlan,
  type DeletionPlanWorkspace,
} from "./hooks/useAccountDeletionConvex";

function describeWorkspaceOutcome(workspace: DeletionPlanWorkspace): string {
  switch (workspace.outcome) {
    case "delete_workspace":
      return "You are its only member: the workspace, its conversations, contacts and content are deleted with your account. An active subscription is canceled without refund.";
    case "leave":
      return workspace.otherMemberCount === 1
        ? "You leave this workspace. Its other member keeps it, with the messages you wrote."
        : `You leave this workspace. Its ${workspace.otherMemberCount} other members keep it, with the messages you wrote.`;
    case "transfer_ownership":
      return "You own this workspace and other members use it. Make one of them the owner first, in Settings > Team of this workspace.";
    case "promote_admin":
      return "You are the only admin of this workspace. Make another member an admin first, in Settings > Team of this workspace.";
  }
}

function workspacesDeletedWithAccount(plan: DeletionPlan): Array<Id<"workspaces">> {
  return plan.workspaces
    .filter((workspace) => workspace.outcome === "delete_workspace")
    .map((workspace) => workspace.workspaceId);
}

/** The typed address must be the account's, ignoring case and surrounding spaces. */
function isDeletionConfirmed(plan: DeletionPlan, typedEmail: string): boolean {
  const email = plan.email?.trim().toLowerCase();
  return plan.canDelete && !!email && typedEmail.trim().toLowerCase() === email;
}

/**
 * Deletion of the signed-in account from the web app (#468), as in the mobile app (#36):
 * `accountDeletion:deleteMyAccount`, then sign-out and back to the login page.
 */
export function DeleteAccountSection(): React.JSX.Element {
  const router = useRouter();
  const auth = useAuthOptional();
  const [expanded, setExpanded] = useState(false);
  const [typedEmail, setTypedEmail] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stops reading the plan while the account goes: the query fails once it is deleted
  const { plan, deleteMyAccount } = useAccountDeletionConvex(expanded && !isDeleting);

  const confirmed = plan ? isDeletionConfirmed(plan, typedEmail) : false;

  const handleDelete = async () => {
    if (!plan || !isDeletionConfirmed(plan, typedEmail)) return;
    const deleted = workspacesDeletedWithAccount(plan);
    const ok = await appConfirm({
      title: "Delete your account?",
      message:
        deleted.length > 0
          ? `Your account and ${deleted.length} workspace${deleted.length === 1 ? "" : "s"} will be deleted. This cannot be undone.`
          : "Your account will be deleted. This cannot be undone.",
      confirmText: "Delete account",
      destructive: true,
    });
    if (!ok) return;

    setIsDeleting(true);
    setError(null);
    try {
      await deleteMyAccount({ confirmEmail: typedEmail, deleteWorkspaceIds: deleted });
    } catch (caught) {
      setIsDeleting(false);
      setError(getErrorMessage(caught, "Could not delete your account. Please try again."));
      return;
    }
    try {
      await auth?.logout();
    } catch (caught) {
      console.warn("Sign-out after account deletion failed", caught);
    }
    router.replace("/login");
  };

  return (
    <section
      className="space-y-3 border-t border-border pt-5"
      aria-labelledby="delete-account-title"
      data-testid="delete-account-section"
    >
      <div className="space-y-1">
        <h3 id="delete-account-title" className="text-sm font-medium text-foreground">
          Delete account
        </h3>
        <p className="text-xs text-muted-foreground">
          Deletes your profile, sign-in methods, sessions, devices and notification settings, and
          every workspace you are the only member of. In a workspace shared with others, you leave
          it: the messages and notes you wrote stay with that workspace. Accounting records of past
          payments are kept as the law requires. This cannot be undone.
        </p>
      </div>

      {!expanded ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setExpanded(true)}
          className="text-destructive hover:text-destructive"
          data-testid="delete-account-start"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete account...
        </Button>
      ) : plan === undefined ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Checking your workspaces...
        </p>
      ) : (
        <div className="space-y-3">
          {plan.workspaces.length > 0 && (
            <ul className="space-y-2" data-testid="delete-account-workspaces">
              {plan.workspaces.map((workspace) => (
                <li
                  key={workspace.workspaceId}
                  className="rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <p className="font-medium text-foreground">{workspace.name}</p>
                  <p className="text-muted-foreground">{describeWorkspaceOutcome(workspace)}</p>
                </li>
              ))}
            </ul>
          )}

          {plan.canDelete ? (
            <div className="space-y-2">
              <label
                htmlFor="delete-account-confirm-email"
                className="block text-xs text-muted-foreground"
              >
                Type your email address
                {plan.email ? (
                  <>
                    , <strong className="text-foreground">{plan.email}</strong>,
                  </>
                ) : null}{" "}
                to confirm.
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="delete-account-confirm-email"
                  type="email"
                  value={typedEmail}
                  onChange={(event) => setTypedEmail(event.target.value)}
                  placeholder={plan.email ?? "Email"}
                  autoComplete="off"
                  className="flex-1"
                  data-testid="delete-account-confirm-email"
                />
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => void handleDelete()}
                  disabled={!confirmed || isDeleting}
                  data-testid="delete-account-submit"
                >
                  {isDeleting ? "Deleting..." : "Delete my account"}
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="delete-account-blocked">
              Hand over the workspaces above, then come back here to delete your account.
            </p>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      )}
    </section>
  );
}
