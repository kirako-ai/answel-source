"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@answel/ui";
import { Mail, ArrowRight } from "lucide-react";
import { useAuthOptional } from "@/contexts/AuthContext";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

type PendingInvitation = {
  _id: Id<"workspaceInvitations">;
  workspaceId: Id<"workspaces">;
  role: string;
  workspaceName?: string;
  inviterName?: string;
};

const PENDING_INVITATIONS_QUERY_REF = webQueryRef<Record<string, never>, PendingInvitation[]>(
  "workspaceMembers:getPendingInvitations"
);
const ACCEPT_INVITATION_REF = webMutationRef<
  { invitationId: Id<"workspaceInvitations"> },
  { success: boolean }
>("workspaceMembers:acceptInvitation");

const NEXT_PARAM = `next=${encodeURIComponent("/invite/accept")}`;

function PendingInvitations({ email }: { email: string }): React.JSX.Element {
  const router = useRouter();
  const auth = useAuthOptional();
  const invitations = useWebQuery(PENDING_INVITATIONS_QUERY_REF, {});
  const acceptInvitation = useWebMutation(ACCEPT_INVITATION_REF);
  const [acceptingId, setAcceptingId] = useState<Id<"workspaceInvitations"> | null>(null);
  const [joined, setJoined] = useState<PendingInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async (invitation: PendingInvitation) => {
    if (acceptingId) {
      return;
    }
    setError(null);
    setAcceptingId(invitation._id);
    try {
      await acceptInvitation({ invitationId: invitation._id });
      setJoined(invitation);
    } catch {
      setError("We couldn't accept this invitation. It may have expired or been revoked.");
    } finally {
      setAcceptingId(null);
    }
  };

  const handleOpenWorkspace = async () => {
    if (joined && auth) {
      try {
        await auth.switchWorkspace(joined.workspaceId);
      } catch {
        // The workspace list may not be refreshed yet: going home still works.
      }
    }
    router.push("/");
  };

  if (joined) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm">
          You joined <strong>{joined.workspaceName ?? "the workspace"}</strong>.
        </p>
        <Button className="w-full" onClick={handleOpenWorkspace}>
          Open workspace
          <ArrowRight className="h-4 w-4 ml-2" />
        </Button>
      </div>
    );
  }

  if (invitations === undefined) {
    return <p className="text-sm text-muted-foreground text-center">Loading invitations...</p>;
  }

  if (invitations.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-muted-foreground">
          No pending invitation for <strong>{email}</strong>. An invitation can only be accepted
          from the address it was sent to.
        </p>
        <Link href="/">
          <Button variant="outline" className="w-full">
            Go to my workspace
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <div className="p-3 text-sm text-red-600 bg-red-50 rounded-md">{error}</div>}
      {invitations.map((invitation) => (
        <div
          key={invitation._id}
          className="flex items-center justify-between gap-3 rounded-md border p-3"
        >
          <div className="text-sm">
            <p className="font-medium">{invitation.workspaceName ?? "Workspace"}</p>
            <p className="text-muted-foreground">
              Role: {invitation.role}
              {invitation.inviterName ? ` • Invited by ${invitation.inviterName}` : null}
            </p>
          </div>
          <Button
            onClick={() => handleAccept(invitation)}
            disabled={acceptingId !== null}
            aria-label={`Accept invitation to ${invitation.workspaceName ?? "workspace"}`}
          >
            {acceptingId === invitation._id ? "Joining..." : "Accept"}
          </Button>
        </div>
      ))}
    </div>
  );
}

export default function InviteAcceptPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const auth = useAuthOptional();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    const emailParam = searchParams.get("email");
    if (emailParam) {
      setEmail(emailParam);
    }
  }, [searchParams]);

  const signedInUser = auth?.user ?? null;
  const authLoading = auth?.isLoading ?? false;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <Mail className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">You&apos;ve been invited!</CardTitle>
          <CardDescription>
            {signedInUser ? (
              <>
                Signed in as <strong>{signedInUser.email}</strong>
              </>
            ) : email ? (
              <>
                Sign up or sign in with <strong>{email}</strong> to accept the invitation
              </>
            ) : (
              <>Sign up or sign in to accept the invitation</>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {authLoading ? (
            <p className="text-sm text-muted-foreground text-center">Loading...</p>
          ) : signedInUser ? (
            <PendingInvitations email={signedInUser.email} />
          ) : (
            <>
              <p className="text-sm text-muted-foreground text-center">
                We&apos;ll verify your email address, then you can accept the invitation here.
              </p>

              <div className="space-y-2">
                <Link
                  href={
                    email
                      ? `/signup?email=${encodeURIComponent(email)}&${NEXT_PARAM}`
                      : `/signup?${NEXT_PARAM}`
                  }
                >
                  <Button className="w-full">
                    Create Account
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </Link>

                <Link href={`/login?${NEXT_PARAM}`}>
                  <Button variant="outline" className="w-full">
                    Already have an account? Sign in
                  </Button>
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
