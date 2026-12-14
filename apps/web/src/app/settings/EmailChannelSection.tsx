"use client";

import { Button, Input, SettingGroup, SettingRow, Switch } from "@answel/ui";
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
    <SettingGroup
      title="Email Channel"
      description="Receive visitor email in the inbox and choose the address replies come from."
      icon={<Mail />}
    >
      <SettingRow
        label="Enable Email Channel"
        description="Turn the email channel on for this workspace."
        htmlFor="email-channel-enabled"
      >
        <Switch
          id="email-channel-enabled"
          checked={emailEnabled}
          onCheckedChange={setEmailEnabled}
          aria-describedby="email-channel-enabled-description"
        />
      </SettingRow>

      {forwardingAddress ? (
        <div className="space-y-2 px-5 py-4">
          <p className="text-sm font-medium">Forwarding Address</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded border border-border bg-surface px-3 py-2 font-mono text-sm">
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
          <p className="text-xs text-muted-foreground">
            Forward emails to this address to receive them in your inbox.
          </p>
        </div>
      ) : null}

      <SettingRow
        label="From Name"
        description="The name that appears in outbound emails."
        htmlFor="email-from-name"
      >
        <Input
          id="email-from-name"
          value={emailFromName}
          onChange={(e) => setEmailFromName(e.target.value)}
          placeholder="Support Team"
          className="sm:w-64"
          aria-describedby="email-from-name-description"
        />
      </SettingRow>

      <fieldset className="space-y-2 px-5 py-4">
        <legend className="text-sm font-medium">Reply address</legend>
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="radio"
            name="email-reply-address"
            checked={!usesOwnDomain}
            onChange={() => setEmailFromEmail("")}
            className="mt-1"
          />
          <span className="text-sm">
            answel address
            {defaultFromAddress ? (
              <code className="ml-2 rounded bg-muted px-2 py-0.5 font-mono text-xs">
                {defaultFromAddress}
              </code>
            ) : null}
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
        {usesOwnDomain ? (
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
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              {domainOptions.map((domain) => (
                <option key={domain} value={domain}>
                  {domain}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {usesOwnDomain && !domainIsVerified ? (
          <p className="pl-6 text-xs text-destructive">
            This domain is not verified: replies from it are refused. Verify it in Email Domains or
            choose another address.
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {verifiedDomains.length === 0
            ? "Verify a domain in Email Domains to reply from your own address."
            : "Replies from your own domain land back in your inbox when you forward that address to the forwarding address above."}
        </p>
      </fieldset>

      <SettingRow
        label="Email Signature"
        description="Automatically appended to all outbound emails."
        htmlFor="email-signature"
      >
        <textarea
          id="email-signature"
          value={emailSignature}
          onChange={(e) => setEmailSignature(e.target.value)}
          placeholder={"Best regards,\nThe Support Team"}
          aria-describedby="email-signature-description"
          className="min-h-[80px] w-full rounded-md border bg-background px-3 py-2 text-sm sm:w-80"
        />
      </SettingRow>

      <div className="flex justify-end px-5 py-4">
        <Button onClick={() => void onSave()} disabled={isSavingEmail}>
          {isSavingEmail ? "Saving..." : "Save Email Settings"}
        </Button>
      </div>
    </SettingGroup>
  );
}
