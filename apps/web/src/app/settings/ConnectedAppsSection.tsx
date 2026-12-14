"use client";

import { useState } from "react";
import { Button, Card } from "@answel/ui";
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
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-2">
        <PlugZap className="h-5 w-5" />
        <h2 className="text-base font-medium">Connected apps</h2>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Apps you connect to answel with your account, such as claude.ai or ChatGPT through the MCP
        server. Each one sees this workspace only, with the access chosen when it was connected.
      </p>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      {apps === undefined ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : apps.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No connected apps.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">App</th>
                <th className="py-2 pr-3 font-medium">Access</th>
                <th className="py-2 pr-3 font-medium">Connected</th>
                <th className="py-2 pr-3 font-medium">Last used</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {apps.map((app) => {
                const revoked = app.revokedAt !== null;
                return (
                  <tr
                    key={app._id}
                    className={`border-t align-top ${revoked ? "text-muted-foreground" : ""}`}
                  >
                    <td className="py-2 pr-3">
                      <span className="font-medium">{app.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {app.host}
                        {app.verified ? "" : " (unverified)"}
                      </span>
                    </td>
                    <td className="py-2 pr-3">{SCOPE_LABELS[app.scope]}</td>
                    <td className="py-2 pr-3">
                      {formatDate(app.createdAt)}
                      {app.createdByName && (
                        <span className="block text-xs text-muted-foreground">
                          by {app.mine ? "you" : app.createdByName}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {app.lastUsedAt !== null ? formatDate(app.lastUsedAt) : "Never"}
                    </td>
                    <td className="py-2 text-right">
                      {revoked ? (
                        <span className="text-xs">Revoked {formatDate(app.revokedAt!)}</span>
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
    </Card>
  );
}
