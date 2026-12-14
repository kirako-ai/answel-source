"use client";

import { Button, Card, Input } from "@answel/ui";
import { Copy, Mail } from "lucide-react";

interface EmailChannelSectionProps {
  emailEnabled: boolean;
  setEmailEnabled: (value: boolean) => void;
  forwardingAddress?: string;
  emailFromName: string;
  setEmailFromName: (value: string) => void;
  emailFromEmail: string;
  setEmailFromEmail: (value: string) => void;
  /** Address of the workspace on the answel receiving subdomain, the default reply address. */
  defaultFromAddress?: string;
  /** Domains of the workspace verified in the email domains section. */
  verifiedDomains: string[];
  emailSignature: string;
  setEmailSignature: (value: string) => void;
  isSavingEmail: boolean;
  onSave: () => Promise<void>;
}

export function EmailChannelSection({
  emailEnabled,
  setEmailEnabled,
  forwardingAddress,
  emailFromName,
  setEmailFromName,
  emailFromEmail,
  setEmailFromEmail,
  defaultFromAddress,
  verifiedDomains,
  emailSignature,
  setEmailSignature,
  isSavingEmail,
  onSave,
}: EmailChannelSectionProps): React.JSX.Element {
  const usesOwnDomain = emailFromEmail !== "";
  const at = emailFromEmail.lastIndexOf("@");
  const localPart = at >= 0 ? emailFromEmail.slice(0, at) : emailFromEmail;
  const currentDomain = at >= 0 ? emailFromEmail.slice(at + 1) : "";
  const domainIsVerified = verifiedDomains.includes(currentDomain);
  const domainOptions =
    currentDomain && !domainIsVerified ? [...verifiedDomains, currentDomain] : verifiedDomains;

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-4">
        <Mail className="h-5 w-5" />
        <h2 className="text-base font-medium">Email Channel</h2>
      </div>

      <div className="space-y-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => setEmailEnabled(e.target.checked)}
            className="rounded border-gray-300"
          />
          <span className="text-sm font-medium">Enable Email Channel</span>
        </label>

        {forwardingAddress && (
          <div className="p-4 bg-muted/50 rounded-lg">
            <label className="text-sm font-medium">Forwarding Address</label>
            <div className="flex items-center gap-2 mt-1">
              <code className="bg-background px-3 py-2 rounded font-mono text-sm flex-1 border">
                {forwardingAddress}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(forwardingAddress);
                }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Forward emails to this address to receive them in your inbox.
            </p>
          </div>
        )}

        <div className="space-y-2">
          <label className="text-sm font-medium">From Name</label>
          <Input
            value={emailFromName}
            onChange={(e) => setEmailFromName(e.target.value)}
            placeholder="Support Team"
          />
          <p className="text-xs text-muted-foreground">
            The name that appears in outbound emails.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Reply address</legend>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="radio"
              name="email-reply-address"
              checked={!usesOwnDomain}
              onChange={() => setEmailFromEmail("")}
              className="mt-1"
            />
            <span className="text-sm">
              answel address
              {defaultFromAddress && (
                <code className="ml-2 bg-muted px-2 py-0.5 rounded font-mono text-xs">
                  {defaultFromAddress}
                </code>
              )}
            </span>
          </label>
          <label
            className={`flex items-start gap-2 ${verifiedDomains.length > 0 ? "cursor-pointer" : "opacity-60"}`}
          >
            <input
              type="radio"
              name="email-reply-address"
              checked={usesOwnDomain}
              disabled={verifiedDomains.length === 0}
              onChange={() => setEmailFromEmail(`support@${verifiedDomains[0]}`)}
              className="mt-1"
            />
            <span className="text-sm">Address on one of your verified domains</span>
          </label>
          {usesOwnDomain && (
            <div className="flex items-center gap-2 pl-6">
              <Input
                value={localPart}
                onChange={(e) => setEmailFromEmail(`${e.target.value}@${currentDomain}`)}
                placeholder="support"
                aria-label="Reply address, part before the @"
              />
              <span className="text-sm text-muted-foreground">@</span>
              <select
                value={currentDomain}
                onChange={(e) => setEmailFromEmail(`${localPart}@${e.target.value}`)}
                aria-label="Reply address domain"
                className="px-3 py-2 border rounded-md text-sm bg-background"
              >
                {domainOptions.map((domain) => (
                  <option key={domain} value={domain}>
                    {domain}
                  </option>
                ))}
              </select>
            </div>
          )}
          {usesOwnDomain && !domainIsVerified && (
            <p className="text-xs text-destructive pl-6">
              This domain is not verified: replies from it are refused. Verify it in Email Domains
              or choose another address.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {verifiedDomains.length === 0
              ? "Verify a domain in Email Domains to reply from your own address."
              : "Replies from your own domain land back in your inbox when you forward that address to the forwarding address above."}
          </p>
        </fieldset>

        <div className="space-y-2">
          <label className="text-sm font-medium">Email Signature</label>
          <textarea
            value={emailSignature}
            onChange={(e) => setEmailSignature(e.target.value)}
            placeholder={"Best regards,\nThe Support Team"}
            className="w-full px-3 py-2 border rounded-md text-sm min-h-[80px] bg-background"
          />
          <p className="text-xs text-muted-foreground">
            Automatically appended to all outbound emails.
          </p>
        </div>

        <Button onClick={() => void onSave()} disabled={isSavingEmail}>
          {isSavingEmail ? "Saving..." : "Save Email Settings"}
        </Button>
      </div>
    </Card>
  );
}
