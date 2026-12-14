"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Alert, AlertDescription, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from "@answel/ui";
import { useOnboardingConvex } from "@/app/onboarding/hooks/useOnboardingConvex";
import type { Id } from "@answel/convex/dataModel";
import { PlatformInstallSnippets } from "./platform-snippets";

interface InstallTabProps {
  workspaceId: Id<"workspaces">;
  convexUrl: string | null;
}

export function InstallTab({ workspaceId, convexUrl }: InstallTabProps): React.JSX.Element {
  const { integrationSignals } = useOnboardingConvex(workspaceId);
  const integrations = integrationSignals?.integrations ?? [];
  const activeCount = integrations.filter((signal) => signal.isActiveNow).length;
  const connected = activeCount > 0;

  return (
    <div className="space-y-6">
      <Alert
        variant={connected ? "success" : "warning"}
        className={
          connected
            ? "shadow-[0_0_24px_-10px_rgb(74_222_128/0.55)]"
            : "shadow-[0_0_24px_-10px_rgb(251_191_36/0.5)]"
        }
      >
        <AlertDescription>
          <p
            className={cn(
              "label-mono inline-flex items-center gap-2",
              connected ? "text-status-open" : "text-status-snoozed"
            )}
          >
            <span
              aria-hidden="true"
              className={connected ? "glow-dot-open" : "glow-dot-snoozed"}
            />
            {connected ? "CONNECTED" : "WAITING FOR SIGNAL"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {connected
              ? `${activeCount} active integration${activeCount === 1 ? "" : "s"} from the last 30 days.`
              : "No live widget or SDK session yet. Install the snippet, then open your site or app."}
          </p>
        </AlertDescription>
      </Alert>

      {convexUrl ? (
        <Card className="terminal-card">
          <CardHeader>
            <CardTitle>Install</CardTitle>
            <CardDescription>
              Add the chat widget to your site or the SDK to your app. Every snippet is filled in
              for this workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <PlatformInstallSnippets workspaceId={workspaceId} convexUrl={convexUrl} />
          </CardContent>
        </Card>
      ) : (
        <Alert>
          <AlertDescription>Waiting for the backend URL before the snippets can be filled in.</AlertDescription>
        </Alert>
      )}

      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/widget-preview" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-4 w-4" />
            Live Widget Preview
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href="/settings#messenger" className="text-primary hover:underline">
          Test in Messenger
        </Link>
        <Link href="/onboarding" className="text-primary hover:underline">
          Open setup
        </Link>
        <Link href="/settings#allowed-origins" className="text-primary hover:underline">
          Allowed origins
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Before production, list the sites that may embed the widget under Allowed origins. An empty
        list allows every origin.
      </p>
    </div>
  );
}
