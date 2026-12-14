"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Input,
  SettingGroup,
  type BadgeDotColor,
} from "@answel/ui";
import { AtSign, Copy, Globe, RefreshCw, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { DnsRegistrarGuide } from "./DnsRegistrarGuide";
import { EmailCreditsPanel } from "./EmailCreditsPanel";
import { useEmailDomainsConvex, type EmailDomainStatus } from "./hooks/useEmailDomainsConvex";

const STATUS_LABELS: Record<EmailDomainStatus, { label: string; dot: BadgeDotColor }> = {
  verified: { label: "Verified", dot: "open" },
  pending: { label: "Checking DNS", dot: "snoozed" },
  not_started: { label: "Not verified", dot: "neutral" },
  failed: { label: "Failed", dot: "error" },
  temporary_failure: { label: "Temporary failure", dot: "error" },
};

/** Sending domains and sender of campaigns and series (#25). */
export function EmailDomainsSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const {
    settings,
    addDomain,
    verifyDomain,
    removeDomain,
    setSender,
    packOffer,
    createPackCheckout,
  } = useEmailDomainsConvex(workspaceId);
  const [newDomain, setNewDomain] = useState("");
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (settings?.sender) {
      setFromName(settings.sender.fromName);
      setFromEmail(settings.sender.fromEmail);
    }
  }, [settings?.sender]);

  const run = async (key: string, task: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await task();
      if (success) setNotice(success);
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const handleAdd = () =>
    run(
      "add",
      async () => {
        await addDomain({ workspaceId, domain: newDomain });
        setNewDomain("");
      },
      "Domain added. Publish the DNS records below, then click Verify."
    );

  const handleRemove = async (domainId: Id<"emailSendingDomains">, domain: string) => {
    const confirmed = await appConfirm({
      title: `Remove ${domain}?`,
      message: "Campaigns and series can no longer be sent from addresses on this domain.",
      confirmText: "Remove",
      destructive: true,
    });
    if (confirmed) {
      await run(`remove:${domainId}`, () => removeDomain({ workspaceId, domainId }));
    }
  };

  if (settings === undefined) {
    return <SettingGroup icon={<Globe />} title="Email domains" description="Loading..." />;
  }

  const verifiedDomains = settings.domains.filter((domain) => domain.status === "verified");

  return (
    <div className="space-y-6">
      <SettingGroup
        icon={<Globe />}
        title="Email domains"
        description="Campaigns and series are sent from your own domain. Add it, publish the DNS records at your DNS provider, then verify it."
      >
        {(error || notice) && (
          <div className="space-y-2 px-5 py-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription className="text-foreground">{error}</AlertDescription>
              </Alert>
            )}
            {notice && (
              <Alert variant="success" role="status">
                <AlertDescription className="text-foreground">{notice}</AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <div className="space-y-3 px-5 py-4">
          {settings.domains.map((domain) => {
            const status = STATUS_LABELS[domain.status];
            return (
              <div key={domain._id} className="rounded-xl border border-border bg-surface-2/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm text-foreground">{domain.domain}</span>
                    <Badge variant="status" dotColor={status.dot}>
                      {status.label}
                    </Badge>
                  </div>
                  <div className="flex gap-2">
                    {domain.status !== "verified" && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() =>
                          void run(`verify:${domain._id}`, async () => {
                            const result = await verifyDomain({
                              workspaceId,
                              domainId: domain._id,
                            });
                            setNotice(
                              result === "verified"
                                ? `${domain.domain} is verified.`
                                : "Verification started. DNS changes can take a few minutes to a few hours."
                            );
                          })
                        }
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {busy === `verify:${domain._id}` ? "Checking..." : "Verify"}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      aria-label={`Remove ${domain.domain}`}
                      onClick={() => void handleRemove(domain._id, domain.domain)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {domain.status !== "verified" && domain.records.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-surface">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-surface-2/40">
                        <tr>
                          <th className="label-mono px-3 py-2 font-normal text-muted-foreground">
                            Type
                          </th>
                          <th className="label-mono px-3 py-2 font-normal text-muted-foreground">
                            Name
                          </th>
                          <th className="label-mono px-3 py-2 font-normal text-muted-foreground">
                            Value
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {domain.records.map((record) => (
                          <tr
                            key={`${record.type}:${record.name}:${record.value}`}
                            className="align-top"
                          >
                            <td className="px-3 py-2 font-mono text-foreground">
                              {record.type}
                              {record.status === "recommended" && (
                                <span className="block font-sans text-muted-foreground">
                                  recommended
                                </span>
                              )}
                            </td>
                            <td className="break-all px-3 py-2 font-mono text-foreground">
                              {record.name}
                            </td>
                            <td className="break-all px-3 py-2 font-mono text-foreground">
                              <div className="flex items-start gap-1">
                                <span className="flex-1">{record.value}</span>
                                <button
                                  type="button"
                                  aria-label="Copy value"
                                  className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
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
                )}
                {domain.status !== "verified" && domain.records.length > 0 && (
                  <DnsRegistrarGuide
                    kind="email"
                    records={domain.records.map((record) => ({
                      type: record.type,
                      host: record.name,
                      value: record.value,
                    }))}
                  />
                )}
              </div>
            );
          })}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              className="flex-1 font-mono"
              value={newDomain}
              onChange={(event) => setNewDomain(event.target.value)}
              placeholder="mail.yourcompany.com"
              aria-label="Domain"
            />
            <Button
              onClick={() => void handleAdd()}
              disabled={busy !== null || newDomain.trim().length === 0}
            >
              {busy === "add" ? "Adding..." : "Add domain"}
            </Button>
          </div>
        </div>
      </SettingGroup>

      <SettingGroup
        icon={<AtSign />}
        title="Sender"
        description="Name and address shown to recipients of campaigns and series. The address must be on a verified domain."
      >
        <div className="space-y-4 px-5 py-4">
          {settings.sender && !settings.sender.verified && (
            <Alert variant="warning">
              <AlertDescription className="text-foreground">
                The domain of {settings.sender.fromEmail} is not verified: nothing can be sent.
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground" htmlFor="sender-name">
                Sender name
              </label>
              <Input
                id="sender-name"
                value={fromName}
                onChange={(event) => setFromName(event.target.value)}
                placeholder="Acme"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground" htmlFor="sender-email">
                Sender address
              </label>
              <Input
                id="sender-email"
                value={fromEmail}
                onChange={(event) => setFromEmail(event.target.value)}
                placeholder={
                  verifiedDomains[0]
                    ? `hello@${verifiedDomains[0].domain}`
                    : "hello@yourcompany.com"
                }
              />
            </div>
          </div>
          <Button
            onClick={() =>
              void run(
                "sender",
                () => setSender({ workspaceId, fromName, fromEmail }),
                "Sender saved."
              )
            }
            disabled={busy !== null || verifiedDomains.length === 0}
          >
            {busy === "sender" ? "Saving..." : "Save sender"}
          </Button>
        </div>
      </SettingGroup>

      <EmailCreditsPanel
        workspaceId={workspaceId}
        usage={settings.allowance}
        offer={packOffer}
        buy={createPackCheckout}
      />
    </div>
  );
}
