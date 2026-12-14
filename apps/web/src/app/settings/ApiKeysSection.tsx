"use client";

import { useState } from "react";
import { Button, Card, Input } from "@answel/ui";
import { Check, Copy, KeyRound } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { useApiKeysConvex, type ApiKeyScope } from "./hooks/useApiKeysConvex";

const SCOPE_LABELS: Record<ApiKeyScope, string> = {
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

/** API keys of the workspace (#32): created here, shown in full once, revocable at any time. */
export function ApiKeysSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { keys, createKey, revokeKey } = useApiKeysConvex(workspaceId);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ApiKeyScope>("read");
  const [newKey, setNewKey] = useState<{ key: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (busyKey: string, task: () => Promise<void>) => {
    setBusy(busyKey);
    setError(null);
    try {
      await task();
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const handleCreate = () =>
    run("create", async () => {
      const created = await createKey({ workspaceId, name, scope });
      setNewKey({ key: created.key, name: name.trim() });
      setCopied(false);
      setName("");
      setScope("read");
    });

  const handleCopy = async () => {
    if (!newKey) return;
    await navigator.clipboard.writeText(newKey.key);
    setCopied(true);
  };

  const handleRevoke = async (keyId: Id<"apiKeys">, keyName: string) => {
    const confirmed = await appConfirm({
      title: `Revoke ${keyName}?`,
      message: "Requests made with this key are refused at once. This cannot be undone.",
      confirmText: "Revoke",
      destructive: true,
    });
    if (confirmed) {
      await run(`revoke:${keyId}`, async () => {
        await revokeKey({ workspaceId, keyId });
      });
    }
  };

  if (keys === null) {
    return (
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-2">
          <KeyRound className="h-5 w-5" />
          <h2 className="text-base font-medium">API keys</h2>
        </div>
        <p className="text-sm text-muted-foreground" data-testid="api-keys-denied">
          Permission denied: managing API keys needs the integrations settings permission.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-2">
        <KeyRound className="h-5 w-5" />
        <h2 className="text-base font-medium">API keys</h2>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Keys let your code and your AI agents use the answel API on this workspace. Send a key in
        the <code className="font-mono text-xs">Authorization: Bearer</code> header, from your
        server only: never put it in a web page or a mobile app.
      </p>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      {newKey && (
        <div className="mb-6 rounded-lg border border-yellow-300 bg-yellow-50 p-4" role="status">
          <p className="text-sm font-medium text-yellow-900">
            Copy the key &quot;{newKey.name}&quot; now. It will not be shown again.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <code
              className="flex-1 break-all rounded bg-background px-3 py-2 font-mono text-sm"
              data-testid="new-api-key"
            >
              {newKey.key}
            </code>
            <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span className="ml-1">{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <Button className="mt-3" size="sm" variant="outline" onClick={() => setNewKey(null)}>
            Done
          </Button>
        </div>
      )}

      {keys === undefined ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : keys.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No API keys yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Key</th>
                <th className="py-2 pr-3 font-medium">Access</th>
                <th className="py-2 pr-3 font-medium">Created</th>
                <th className="py-2 pr-3 font-medium">Last used</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const revoked = key.revokedAt !== null;
                return (
                  <tr
                    key={key._id}
                    className={`border-t align-top ${revoked ? "text-muted-foreground" : ""}`}
                  >
                    <td className="py-2 pr-3 font-medium">{key.name}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{key.prefix}...</td>
                    <td className="py-2 pr-3">{SCOPE_LABELS[key.scope]}</td>
                    <td className="py-2 pr-3">
                      {formatDate(key.createdAt)}
                      {key.createdByName && (
                        <span className="block text-xs text-muted-foreground">
                          by {key.createdByName}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {key.lastUsedAt !== null ? formatDate(key.lastUsedAt) : "Never"}
                    </td>
                    <td className="py-2 text-right">
                      {revoked ? (
                        <span className="text-xs">Revoked {formatDate(key.revokedAt!)}</span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy !== null}
                          aria-label={`Revoke ${key.name}`}
                          onClick={() => void handleRevoke(key._id, key.name)}
                        >
                          {busy === `revoke:${key._id}` ? "Revoking..." : "Revoke"}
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

      <div className="mt-6 space-y-3 border-t pt-6">
        <h3 className="font-medium">New key</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Production server"
            aria-label="Key name"
            maxLength={60}
            className="flex-1"
          />
          <select
            aria-label="Access"
            value={scope}
            onChange={(event) => setScope(event.target.value as ApiKeyScope)}
            className="block px-3 py-2 border rounded-md text-sm bg-background"
          >
            <option value="read">Read only</option>
            <option value="read_write">Read &amp; write</option>
          </select>
          <Button
            onClick={() => void handleCreate()}
            disabled={busy !== null || name.trim().length === 0}
          >
            {busy === "create" ? "Creating..." : "Create key"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
