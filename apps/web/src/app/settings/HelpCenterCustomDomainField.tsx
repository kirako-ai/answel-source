"use client";

import { useState } from "react";
import { Alert, AlertDescription, Badge, Button, Input, type BadgeProps } from "@answel/ui";
import { Copy, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { DnsRegistrarGuide } from "./DnsRegistrarGuide";
import {
  useHelpCenterCustomDomainConvex,
  type CustomDomainRecord,
  type CustomDomainState,
} from "./hooks/useHelpCenterCustomDomainConvex";

const STATE_BADGES: Record<
  CustomDomainState,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  active: { label: "Active", variant: "open" },
  pending: { label: "Waiting for DNS", variant: "snoozed" },
  failed: { label: "Failed", variant: "destructive" },
};

const RECORD_NOTES: Record<CustomDomainRecord["purpose"], string> = {
  routing: "required",
  ownership: "optional, verifies the domain before the CNAME",
  certificate: "optional, validates the certificate before the CNAME",
};

/** Custom domain of the public help center (#190), such as help.yourcompany.com. */
export function HelpCenterCustomDomainField({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element | null {
  const { settings, addDomain, checkDomain, removeDomain } =
    useHelpCenterCustomDomainConvex(workspaceId);
  const [hostname, setHostname] = useState("");
  const [busy, setBusy] = useState<"add" | "check" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (settings === undefined) {
    return null;
  }

  const run = async (key: "add" | "check" | "remove", task: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const domain = settings.domain;

  const handleRemove = async () => {
    if (!domain) return;
    const confirmed = await appConfirm({
      title: `Remove ${domain.hostname}?`,
      message:
        "Your help center will only be served at its answel address. Links to this domain stop working.",
      confirmText: "Remove",
      destructive: true,
    });
    if (confirmed) {
      await run("remove", () => removeDomain({ workspaceId, domainId: domain._id }));
    }
  };

  return (
    <div className="space-y-2" data-testid="help-center-custom-domain">
      <span className="text-sm font-medium text-foreground">Custom domain</span>

      {!settings.configured && !domain ? (
        <p className="text-xs text-muted-foreground">
          Custom domains are not configured on this deployment.
        </p>
      ) : !domain ? (
        <>
          <p className="text-xs text-muted-foreground">
            Serve your help center on your own subdomain, such as help.yourcompany.com. answel
            issues and renews its certificate.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={hostname}
              onChange={(event) => setHostname(event.target.value)}
              placeholder="help.yourcompany.com"
              aria-label="Custom domain"
              autoComplete="off"
              spellCheck={false}
            />
            <Button
              variant="outline"
              disabled={busy !== null || hostname.trim().length === 0}
              onClick={() =>
                void run("add", async () => {
                  await addDomain({ workspaceId, hostname });
                  setHostname("");
                  setNotice("Domain added. Create the DNS record below at your DNS provider.");
                })
              }
            >
              {busy === "add" ? "Adding..." : "Add Domain"}
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-foreground">{domain.hostname}</span>
              <Badge variant={STATE_BADGES[domain.state].variant}>
                {STATE_BADGES[domain.state].label}
              </Badge>
            </div>
            <div className="flex gap-2">
              {domain.state !== "active" && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() =>
                    void run("check", async () => {
                      const state = await checkDomain({ workspaceId, domainId: domain._id });
                      setNotice(
                        state === "active"
                          ? `${domain.hostname} is active.`
                          : "Not active yet. DNS changes can take a few minutes to a few hours."
                      );
                    })
                  }
                >
                  <RefreshCw className="h-4 w-4" />
                  {busy === "check" ? "Checking..." : "Check Status"}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                aria-label={`Remove ${domain.hostname}`}
                onClick={() => void handleRemove()}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {domain.state === "active" ? (
            <a
              href={`https://${domain.hostname}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              https://{domain.hostname}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <>
              <p className="mt-3 text-xs text-muted-foreground">
                Create this DNS record at your DNS provider. The status is checked automatically
                for 48 hours after the domain is added.
              </p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs text-foreground">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Type</th>
                      <th className="py-1 pr-3 font-medium">Name</th>
                      <th className="py-1 pr-3 font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {domain.records.map((record) => (
                      <tr
                        key={`${record.type}:${record.name}:${record.value}`}
                        className="border-t border-border align-top"
                      >
                        <td className="py-2 pr-3 font-mono">
                          {record.type}
                          <span className="block font-sans text-muted-foreground">
                            {RECORD_NOTES[record.purpose]}
                          </span>
                        </td>
                        <td className="break-all py-2 pr-3 font-mono">{record.name}</td>
                        <td className="break-all py-2 pr-3 font-mono">
                          <div className="flex items-start gap-1">
                            <span className="flex-1">{record.value}</span>
                            <button
                              type="button"
                              aria-label="Copy value"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => void navigator.clipboard.writeText(record.value)}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DnsRegistrarGuide
                kind="help-center"
                records={domain.records.map((record) => ({
                  type: record.type,
                  host: record.name,
                  value: record.value,
                }))}
              />
              {domain.verificationErrors.length > 0 && (
                <ul className="mt-2 list-disc pl-4 text-xs text-muted-foreground">
                  {domain.verificationErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert variant="success">
          <AlertDescription className="text-foreground">{notice}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
