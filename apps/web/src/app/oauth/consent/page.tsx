"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@answel/ui";
import { AlertCircle, AlertTriangle, BadgeCheck, PlugZap } from "lucide-react";
import { AnswelLogo } from "@/components/AnswelLogo";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuthOptional } from "@/contexts/AuthContext";
import {
  useOAuthConsentConvex,
  type ConsentRequest,
  type GrantScope,
} from "./hooks/useOAuthConsentConvex";

// The page is never shown in a frame: next.config.js sends frame-ancestors 'none' and
// X-Frame-Options: DENY on every page, so a click cannot be stolen from it (#270).

const REQUEST_ID_PATTERN = /^[0-9A-Za-z]{32}$/;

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

function ConsentSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <Skeleton className="mx-auto h-3.5 w-64" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-10 flex-1" />
        <Skeleton className="h-10 flex-1" />
      </div>
    </div>
  );
}

/** What the person should know before allowing an app answel does not vouch for. */
function consentWarnings(request: ConsentRequest): string[] {
  const warnings: string[] = [];
  if (!request.client.verified) {
    warnings.push(
      `answel has not verified this app: its name is what it says about itself. Continue only if you started this connection and you trust ${request.redirectHost}.`
    );
  }
  if (request.hostMismatch && request.client.clientIdHost) {
    warnings.push(
      `The app is published by ${request.client.clientIdHost}, but the answer goes to ${request.redirectHost}.`
    );
  }
  if (request.loopbackRedirect) {
    warnings.push(
      "The answer goes to an app on this computer: any program running on it could receive the access."
    );
  }
  return warnings;
}

function ConsentForm({ request }: { request: ConsentRequest }): React.JSX.Element {
  const auth = useAuthOptional();
  const { approve, deny } = useOAuthConsentConvex(request.requestId);
  const grantable = request.workspaces.filter((workspace) => workspace.canGrantRead);
  const preferred =
    grantable.find((workspace) => workspace.workspaceId === auth?.activeWorkspace?._id) ??
    grantable[0];
  const [workspaceId, setWorkspaceId] = useState<Id<"workspaces"> | null>(
    preferred?.workspaceId ?? null
  );
  const workspace = grantable.find((candidate) => candidate.workspaceId === workspaceId);
  const writeAllowed = request.requestedWrite && workspace?.canGrantWrite === true;
  // Least privilege: read only unless the person ticks write access
  const [scope, setScope] = useState<GrantScope>("read");
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const warnings = consentWarnings(request);

  useEffect(() => {
    if (!writeAllowed && scope === "read_write") {
      setScope("read");
    }
  }, [scope, writeAllowed]);

  const handleApprove = async () => {
    if (!workspaceId || busy) return;
    setBusy("approve");
    setError(null);
    try {
      const { redirectUrl } = await approve({ requestId: request.requestId, workspaceId, scope });
      window.location.assign(redirectUrl);
    } catch (caught) {
      setError(getErrorMessage(caught, "The authorization failed. Start again from the app."));
      setBusy(null);
    }
  };

  const handleDeny = async () => {
    if (busy) return;
    setBusy("deny");
    setError(null);
    try {
      const result = await deny({ requestId: request.requestId });
      if (result) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setBusy(null);
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
      setBusy(null);
    }
  };

  if (grantable.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center" data-testid="oauth-no-workspace">
        You have no workspace you can connect to {request.client.name}.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {warnings.length > 0 && (
        <Alert variant="warning" data-testid="oauth-warnings">
          <AlertTriangle />
          <AlertDescription className="space-y-1">
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <label htmlFor="oauth-workspace" className="label-mono text-muted-foreground">
          Workspace
        </label>
        <select
          id="oauth-workspace"
          value={workspaceId ?? ""}
          onChange={(event) => setWorkspaceId(event.target.value as Id<"workspaces">)}
          className="block h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground shadow-[inset_0_1px_0_var(--card-highlight)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {grantable.map((candidate) => (
            <option key={candidate.workspaceId} value={candidate.workspaceId}>
              {candidate.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          The app sees this workspace only, never your other workspaces.
        </p>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-border bg-surface/60 p-3.5">
        <legend className="label-mono px-1 text-muted-foreground">Access</legend>
        <p className="text-sm">
          <span className="font-medium">Read</span>
          <span className="block text-muted-foreground">
            Conversations, contacts, tickets and help center articles.
          </span>
        </p>
        <label className={`flex items-start gap-2 text-sm ${writeAllowed ? "" : "opacity-60"}`}>
          <input
            type="checkbox"
            name="oauth-write"
            checked={scope === "read_write"}
            disabled={!writeAllowed}
            onChange={(event) => setScope(event.target.checked ? "read_write" : "read")}
            className="mt-1"
          />
          <span>
            <span className="font-medium">Also allow write access</span>
            <span className="block text-muted-foreground">
              Also reply to contacts, add notes, update tickets and articles, in your name.
            </span>
            {!request.requestedWrite ? (
              <span className="block text-xs text-muted-foreground">
                The app asked for read access only.
              </span>
            ) : !workspace?.canGrantWrite ? (
              <span className="block text-xs text-muted-foreground">
                Only the owner and admins can give write access
                {workspace ? ", and not while the workspace is read-only" : ""}.
              </span>
            ) : null}
          </span>
        </label>
      </fieldset>

      <p className="text-xs text-muted-foreground break-all">
        After your answer, you go back to{" "}
        <span className="font-mono text-foreground">{request.redirectUri}</span>
        {request.loopbackRedirect ? " (an app on this computer)" : ""}. You can revoke this access
        at any time in Settings &gt; Connected apps.
      </p>

      {error && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          disabled={busy !== null}
          onClick={() => void handleDeny()}
        >
          {busy === "deny" ? "Cancelling..." : "Cancel"}
        </Button>
        <Button
          className="flex-1"
          disabled={busy !== null || !workspaceId}
          onClick={() => void handleApprove()}
        >
          {busy === "approve" ? "Connecting..." : "Allow"}
        </Button>
      </div>
    </div>
  );
}

function SignedInConsent({ requestId }: { requestId: string }): React.JSX.Element {
  const { request } = useOAuthConsentConvex(requestId);
  if (request === undefined) {
    return <ConsentSkeleton />;
  }
  if (request === null) {
    return (
      <p className="text-sm text-muted-foreground text-center" data-testid="oauth-request-gone">
        This authorization request has expired or was already answered. Start the connection again
        from your app.
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-center" data-testid="oauth-client">
        <strong>{request.client.name}</strong>{" "}
        <span className="text-muted-foreground">({request.redirectHost})</span>
        {request.client.verified && (
          <span className="ml-1 inline-flex items-center gap-0.5 text-xs font-medium text-status-open">
            <BadgeCheck className="h-3.5 w-3.5" />
            verified
          </span>
        )}{" "}
        wants to use an answel workspace on your behalf.
      </p>
      <ConsentForm request={request} />
    </>
  );
}

/** Consent page of an MCP client connecting by OAuth, such as claude.ai or ChatGPT (#270). */
export default function OAuthConsentPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const auth = useAuthOptional();
  const requestId = useMemo(() => {
    const value = searchParams.get("request");
    return value && REQUEST_ID_PATTERN.test(value) ? value : null;
  }, [searchParams]);
  const signedInUser = auth?.user ?? null;
  const authLoading = auth?.isLoading ?? false;
  const next = requestId ? `next=${encodeURIComponent(`/oauth/consent?request=${requestId}`)}` : "";

  return (
    <AuthShell>
      <Card className="w-full">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
            <PlugZap className="h-[18px] w-[18px]" />
          </span>
          <p className="label-mono text-muted-foreground/80">Authorize access</p>
          <CardTitle className="text-2xl tracking-[-0.025em]">Connect an app</CardTitle>
          <CardDescription>
            {signedInUser ? (
              <>
                Signed in as <strong>{signedInUser.email}</strong>
              </>
            ) : (
              <>Sign in to choose what the app may do</>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!requestId ? (
            <p className="text-sm text-muted-foreground text-center">
              This link is incomplete. Start the connection again from your app.
            </p>
          ) : authLoading ? (
            <ConsentSkeleton />
          ) : signedInUser ? (
            <SignedInConsent requestId={requestId} />
          ) : (
            <Link href={`/login?${next}`}>
              <Button className="w-full">Sign in to continue</Button>
            </Link>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}
