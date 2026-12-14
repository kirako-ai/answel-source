"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@answel/ui";
import { AlertTriangle, BadgeCheck, PlugZap } from "lucide-react";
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
        <div
          className="flex gap-2 rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-900"
          data-testid="oauth-warnings"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor="oauth-workspace" className="text-sm font-medium">
          Workspace
        </label>
        <select
          id="oauth-workspace"
          value={workspaceId ?? ""}
          onChange={(event) => setWorkspaceId(event.target.value as Id<"workspaces">)}
          className="block w-full px-3 py-2 border rounded-md text-sm bg-background"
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

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium mb-1">Access</legend>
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
        <span className="font-mono">{request.redirectUri}</span>
        {request.loopbackRedirect ? " (an app on this computer)" : ""}. You can revoke this
        access at any time in Settings &gt; Connected apps.
      </p>

      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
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
        <Button className="flex-1" disabled={busy !== null || !workspaceId} onClick={() => void handleApprove()}>
          {busy === "approve" ? "Connecting..." : "Allow"}
        </Button>
      </div>
    </div>
  );
}

function SignedInConsent({ requestId }: { requestId: string }): React.JSX.Element {
  const { request } = useOAuthConsentConvex(requestId);
  if (request === undefined) {
    return <p className="text-sm text-muted-foreground text-center">Loading...</p>;
  }
  if (request === null) {
    return (
      <p className="text-sm text-muted-foreground text-center" data-testid="oauth-request-gone">
        This authorization request has expired or was already answered. Start the connection
        again from your app.
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-center" data-testid="oauth-client">
        <strong>{request.client.name}</strong>{" "}
        <span className="text-muted-foreground">({request.redirectHost})</span>
        {request.client.verified && (
          <span className="ml-1 inline-flex items-center gap-0.5 text-xs font-medium text-green-700">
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
  const next = requestId
    ? `next=${encodeURIComponent(`/oauth/consent?request=${requestId}`)}`
    : "";

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <PlugZap className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">Connect an app</CardTitle>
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
            <p className="text-sm text-muted-foreground text-center">Loading...</p>
          ) : signedInUser ? (
            <SignedInConsent requestId={requestId} />
          ) : (
            <Link href={`/login?${next}`}>
              <Button className="w-full">Sign in to continue</Button>
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
