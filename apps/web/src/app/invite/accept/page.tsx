"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@answel/ui";
import { AlertCircle, ArrowRight, CheckCircle2, Mail } from "lucide-react";
import { AnswelLogo } from "@/components/AnswelLogo";
import { DeleteAccountSection } from "@/components/DeleteAccountSection";
import { useAuthOptional } from "@/contexts/AuthContext";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";
import { readInvitationToken, useInvitationPreview } from "../useInvitationPreview";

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
const CREATE_FIRST_WORKSPACE_REF = webMutationRef<
  { name?: string },
  { workspaceId: Id<"workspaces"> }
>("auth:createFirstWorkspace");

const NEXT_PARAM = `next=${encodeURIComponent("/invite/accept")}`;

/** Terminal 2.0 entry canvas: dot grid, top beam and the centered answel mark. */
function AuthShell({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="relative isolate flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 py-12">
      <div
        aria-hidden="true"
        className="terminal-dot-grid pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_55%_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="terminal-ambient-beam pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem]"
      />
      <AnswelLogo className="mb-8 h-7 w-auto text-foreground" />
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

function InvitationsSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-label="Loading invitations" className="space-y-3">
      {[0, 1].map((index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-2.5 w-48" />
          </div>
          <Skeleton className="h-9 w-20 shrink-0" />
        </div>
      ))}
    </div>
  );
}

// An account in no workspace (its invitation was revoked before it accepted, #380) starts its
// own, as a sign-up without invitation would have.
function CreateFirstWorkspace(): React.JSX.Element {
  const router = useRouter();
  const createFirstWorkspace = useWebMutation(CREATE_FIRST_WORKSPACE_REF);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    if (isCreating) {
      return;
    }
    setError(null);
    setIsCreating(true);
    try {
      await createFirstWorkspace({});
      router.push("/");
    } catch {
      setError("We couldn't create your workspace. Please try again.");
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}
      <Button className="w-full" onClick={handleCreate} disabled={isCreating}>
        {isCreating ? "Creating..." : "Create my own workspace"}
      </Button>
    </div>
  );
}

function PendingInvitations({
  email,
  hasWorkspace,
}: {
  email: string;
  hasWorkspace: boolean;
}): React.JSX.Element {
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
    const isAdminInvite = joined?.role === "owner" || joined?.role === "admin";
    router.push(isAdminInvite ? "/" : "/inbox");
  };

  if (joined) {
    return (
      <div className="space-y-4 text-center">
        <Alert variant="success" className="text-left">
          <CheckCircle2 />
          <AlertDescription>
            You joined <strong>{joined.workspaceName ?? "the workspace"}</strong>.
          </AlertDescription>
        </Alert>
        <Button className="w-full" onClick={handleOpenWorkspace}>
          Open workspace
          <ArrowRight className="h-4 w-4 ml-2" />
        </Button>
      </div>
    );
  }

  if (invitations === undefined) {
    return <InvitationsSkeleton />;
  }

  if (invitations.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-muted-foreground">
          No pending invitation for <strong>{email}</strong>. An invitation can only be accepted
          from the address it was sent to.
        </p>
        {hasWorkspace ? (
          <Link href="/">
            <Button variant="outline" className="w-full">
              Go to my workspace
            </Button>
          </Link>
        ) : (
          <CreateFirstWorkspace />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}
      {invitations.map((invitation) => (
        <div
          key={invitation._id}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/60 p-3 shadow-[inset_0_1px_0_var(--card-highlight)]"
        >
          <div className="min-w-0 space-y-1 text-sm">
            <p className="truncate font-medium text-foreground">
              {invitation.workspaceName ?? "Workspace"}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <Badge variant="status">{invitation.role}</Badge>
              {invitation.inviterName ? (
                <span className="truncate">Invited by {invitation.inviterName}</span>
              ) : null}
            </div>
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
  const [emailParam, setEmailParam] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  // Only the link's secret reveals the inviting workspace (#380)
  const invitation = useInvitationPreview(token);

  useEffect(() => {
    setEmailParam(searchParams.get("email"));
    setToken(readInvitationToken(searchParams.toString()));
  }, [searchParams]);

  const email = invitation?.email ?? emailParam;
  const signedInUser = auth?.user ?? null;
  const authLoading = auth?.isLoading ?? false;
  const signupHref = token
    ? `/signup?invitation=${token}&${NEXT_PARAM}`
    : email
      ? `/signup?email=${encodeURIComponent(email)}&${NEXT_PARAM}`
      : `/signup?${NEXT_PARAM}`;

  return (
    <AuthShell>
      <Card className="w-full">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
            <Mail className="h-[18px] w-[18px]" />
          </span>
          <p className="label-mono text-muted-foreground/80">Invitation</p>
          <CardTitle className="text-2xl tracking-[-0.025em]">
            {invitation ? `Join ${invitation.workspaceName}` : "You've been invited"}
          </CardTitle>
          <CardDescription>
            {signedInUser ? (
              <>
                Signed in as <strong>{signedInUser.email}</strong>
              </>
            ) : invitation ? (
              <>
                {invitation.inviterName ? (
                  <>
                    <strong>{invitation.inviterName}</strong> invited{" "}
                  </>
                ) : (
                  <>Invitation for </>
                )}
                <strong>{invitation.email}</strong>. Sign up or sign in with this address to join.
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
            <div role="status" aria-label="Loading" className="space-y-3">
              <Skeleton className="mx-auto h-3 w-56" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : signedInUser ? (
            <>
              <PendingInvitations
                email={signedInUser.email}
                hasWorkspace={(auth?.workspaces.length ?? 0) > 0}
              />
              {/* The app sends an account in no workspace here, away from its profile dialog:
                  it must still be able to delete itself (#486) */}
              {(auth?.workspaces.length ?? 0) === 0 && <DeleteAccountSection />}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground text-center">
                We&apos;ll verify your email address, then you can accept the invitation here.
              </p>

              <div className="flex flex-col gap-2">
                <Link href={signupHref}>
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
    </AuthShell>
  );
}
