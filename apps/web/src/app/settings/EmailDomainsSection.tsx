"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input } from "@answel/ui";
import { Copy, Globe, RefreshCw, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { EmailCreditsPanel } from "./EmailCreditsPanel";
import {
  useEmailDomainsConvex,
  type EmailDomainStatus,
} from "./hooks/useEmailDomainsConvex";

const STATUS_LABELS: Record<EmailDomainStatus, { label: string; className: string }> = {
  verified: { label: "Verified", className: "bg-green-100 text-green-800" },
  pending: { label: "Checking DNS", className: "bg-yellow-100 text-yellow-800" },
  not_started: { label: "Not verified", className: "bg-gray-100 text-gray-700" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
  temporary_failure: { label: "Temporary failure", className: "bg-red-100 text-red-800" },
};

/** Sending domains and sender of campaigns and series (#25). */
export function EmailDomainsSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { settings, addDomain, verifyDomain, removeDomain, setSender, packOffer, createPackCheckout } =
    useEmailDomainsConvex(workspaceId);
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
    return <Card className="p-6 text-sm text-muted-foreground">Loading...</Card>;
  }

  const verifiedDomains = settings.domains.filter((domain) => domain.status === "verified");

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-2">
        <Globe className="h-5 w-5" />
        <h2 className="text-base font-medium">Email domains</h2>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Campaigns and series are sent from your own domain. Add it, publish the DNS records at
        your DNS provider, then verify it.
      </p>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>
      )}

      <div className="space-y-4">
        {settings.domains.map((domain) => {
          const status = STATUS_LABELS[domain.status];
          return (
            <div key={domain._id} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm">{domain.domain}</span>
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${status.className}`}>
                    {status.label}
                  </span>
                </div>
                <div className="flex gap-2">
                  {domain.status !== "verified" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(`verify:${domain._id}`, async () => {
                          const result = await verifyDomain({ workspaceId, domainId: domain._id });
                          setNotice(
                            result === "verified"
                              ? `${domain.domain} is verified.`
                              : "Verification started. DNS changes can take a few minutes to a few hours."
                          );
                        })
                      }
                    >
                      <RefreshCw className="h-4 w-4 mr-1" />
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
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-3 font-medium">Type</th>
                        <th className="py-1 pr-3 font-medium">Name</th>
                        <th className="py-1 pr-3 font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {domain.records.map((record) => (
                        <tr key={`${record.type}:${record.name}:${record.value}`} className="border-t align-top">
                          <td className="py-2 pr-3 font-mono">
                            {record.type}
                            {record.status === "recommended" && (
                              <span className="block font-sans text-muted-foreground">recommended</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 font-mono break-all">{record.name}</td>
                          <td className="py-2 pr-3 font-mono break-all">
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
              )}
            </div>
          );
        })}

        <div className="flex gap-2">
          <Input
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

      <div className="mt-8 space-y-4 border-t pt-6">
        <div>
          <h3 className="font-medium">Sender</h3>
          <p className="text-sm text-muted-foreground">
            Name and address shown to recipients of campaigns and series. The address must be on
            a verified domain.
          </p>
        </div>
        {settings.sender && !settings.sender.verified && (
          <p className="rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            The domain of {settings.sender.fromEmail} is not verified: nothing can be sent.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="sender-name">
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
            <label className="text-sm font-medium" htmlFor="sender-email">
              Sender address
            </label>
            <Input
              id="sender-email"
              value={fromEmail}
              onChange={(event) => setFromEmail(event.target.value)}
              placeholder={
                verifiedDomains[0] ? `hello@${verifiedDomains[0].domain}` : "hello@yourcompany.com"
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

      <EmailCreditsPanel
        workspaceId={workspaceId}
        usage={settings.allowance}
        offer={packOffer}
        buy={createPackCheckout}
      />
    </Card>
  );
}
