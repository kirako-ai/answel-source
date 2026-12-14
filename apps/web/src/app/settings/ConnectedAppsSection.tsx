"use client";

import { useState } from "react";
import { Alert, AlertDescription, Badge, Button, EmptyState, SettingGroup, cn } from "@answel/ui";
import { PlugZap } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { useConnectedAppsConvex, type ConnectedApp } from "./hooks/useConnectedAppsConvex";

const SCOPE_LABELS: Record<ConnectedApp["scope"], string> = {
  read: "Read only",
  read_write: "Read & write",
};

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Apps connected to the workspace by OAuth (#270), such as claude.ai or ChatGPT through the MCP
 * server: every app for the owner and admins, else the member's own. Revocable at any time.
 */
export function ConnectedAppsSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { apps, revokeApp } = useConnectedAppsConvex(workspaceId);
  const [busy, setBusy] = useState<Id<"apiKeys"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRevoke = async (app: ConnectedApp) => {
    const confirmed = await appConfirm({
      title: `Disconnect ${app.name}?`,
      message: "The app loses access to this workspace at once. It can be connected again later.",
      confirmText: "Disconnect",
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(app._id);
    setError(null);
    try {
      await revokeApp({ workspaceId, grantId: app._id });
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingGroup
      icon={<PlugZap />}
      title="Connected apps"
      description="Apps you connect to answel with your account, such as claude.ai or ChatGPT through the MCP server. Each one sees this workspace only, with the access chosen when it was connected."
    >
      {error && (
        <div className="px-5 py-4">
          <Alert variant="destructive">
            <AlertDescription className="text-foreground">{error}</AlertDescription>
          </Alert>
        </div>
      )}

      {apps === undefined ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading...</p>
      ) : apps.length === 0 ? (
        <EmptyState
          icon={<PlugZap />}
          title="No connected apps."
          description="Connect claude.ai, ChatGPT or any MCP client to manage this workspace from an agent."
          className="border-0"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-2/40">
              <tr>
                <th className="label-mono px-5 py-2.5 font-normal text-muted-foreground">App</th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">Access</th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">
                  Connected
                </th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">
                  Last used
                </th>
                <th className="px-5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {apps.map((app) => {
                const revoked = app.revokedAt !== null;
                return (
                  <tr
                    key={app._id}
                    className={cn(
                      "align-top transition-colors hover:bg-foreground/[0.02]",
                      revoked && "text-muted-foreground"
                    )}
                  >
                    <td className="px-5 py-3">
                      <span className="font-medium">{app.name}</span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {app.host}
                        {app.verified ? "" : " (unverified)"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={app.scope === "read_write" ? "ai" : "secondary"}>
                        {SCOPE_LABELS[app.scope]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {formatDate(app.createdAt)}
                      {app.createdByName && (
                        <span className="block text-xs text-muted-foreground">
                          by {app.mine ? "you" : app.createdByName}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {app.lastUsedAt !== null ? formatDate(app.lastUsedAt) : "Never"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {revoked ? (
                        <Badge variant="status">Revoked {formatDate(app.revokedAt!)}</Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy !== null}
                          aria-label={`Disconnect ${app.name}`}
                          onClick={() => void handleRevoke(app)}
                        >
                          {busy === app._id ? "Disconnecting..." : "Disconnect"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SettingGroup>
  );
}
