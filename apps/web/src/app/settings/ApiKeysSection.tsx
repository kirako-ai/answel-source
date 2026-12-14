"use client";

import { useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  EmptyState,
  Input,
  SettingGroup,
  cn,
  toast,
} from "@answel/ui";
import { Check, Copy, KeyRound } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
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
      toast.success("API key created");
    });

  const handleCopy = async () => {
    if (!newKey) return;
    await navigator.clipboard.writeText(newKey.key);
    setCopied(true);
    toast.success("API key copied");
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
        toast.success("API key revoked");
      });
    }
  };

  if (keys === null) {
    return (
      <SettingGroup icon={<KeyRound />} title="API keys">
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertDescription className="text-foreground" data-testid="api-keys-denied">
              Permission denied: managing API keys needs the integrations settings permission.
            </AlertDescription>
          </Alert>
        </div>
      </SettingGroup>
    );
  }

  return (
    <SettingGroup
      icon={<KeyRound />}
      title="API keys"
      description={
        <>
          Keys let your code and your AI agents use the answel API on this workspace. Send a key in
          the <code className="font-mono text-xs text-foreground">Authorization: Bearer</code>{" "}
          header, from your server only: never put it in a web page or a mobile app.
        </>
      }
    >
      {error && (
        <div className="px-5 py-4">
          <Alert variant="destructive">
            <AlertDescription className="text-foreground">{error}</AlertDescription>
          </Alert>
        </div>
      )}

      {newKey && (
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertTitle>
              Copy the key &quot;{newKey.name}&quot; now. It will not be shown again.
            </AlertTitle>
            <div className="mt-3 flex items-center gap-2">
              <code
                className="flex-1 break-all rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-foreground"
                data-testid="new-api-key"
              >
                {newKey.key}
              </code>
              <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => setNewKey(null)}>
              Done
            </Button>
          </Alert>
        </div>
      )}

      {keys === undefined ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading...</p>
      ) : keys.length === 0 ? (
        <EmptyState
          icon={<KeyRound />}
          title="No API keys yet."
          description="Create a key below to call the answel API from your server or your agents."
          className="border-0"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-2/40">
              <tr>
                <th className="label-mono px-5 py-2.5 font-normal text-muted-foreground">Name</th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">Key</th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">Access</th>
                <th className="label-mono px-3 py-2.5 font-normal text-muted-foreground">
                  Created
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
              {keys.map((key) => {
                const revoked = key.revokedAt !== null;
                return (
                  <tr
                    key={key._id}
                    className={cn(
                      "align-top transition-colors hover:bg-foreground/[0.02]",
                      revoked && "text-muted-foreground"
                    )}
                  >
                    <td className="px-5 py-3 font-medium">{key.name}</td>
                    <td className="px-3 py-3 font-mono text-xs">{key.prefix}...</td>
                    <td className="px-3 py-3">
                      <Badge variant={key.scope === "read_write" ? "ai" : "secondary"}>
                        {SCOPE_LABELS[key.scope]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {formatDate(key.createdAt)}
                      {key.createdByName && (
                        <span className="block text-xs text-muted-foreground">
                          by {key.createdByName}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {key.lastUsedAt !== null ? formatDate(key.lastUsedAt) : "Never"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {revoked ? (
                        <Badge variant="status">Revoked {formatDate(key.revokedAt!)}</Badge>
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

      <div className="space-y-3 px-5 py-4">
        <h3 className="text-sm font-medium text-foreground">New key</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Production server"
            aria-label="Key name"
            maxLength={60}
            className="flex-1"
          />
          <NativeSelect
            aria-label="Access"
            value={scope}
            onChange={(event) => setScope(event.target.value as ApiKeyScope)}
            wrapperClassName="sm:w-40"
          >
            <option value="read">Read only</option>
            <option value="read_write">Read &amp; write</option>
          </NativeSelect>
          <Button
            onClick={() => void handleCreate()}
            disabled={busy !== null || name.trim().length === 0}
          >
            {busy === "create" ? "Creating..." : "Create key"}
          </Button>
        </div>
      </div>
    </SettingGroup>
  );
}
