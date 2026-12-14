"use client";

import { Button, Input, SettingGroup, SettingRow } from "@answel/ui";
import { Shield } from "lucide-react";

interface SignupAuthSectionProps {
  signupMode: "invite-only" | "domain-allowlist";
  setSignupMode: (mode: "invite-only" | "domain-allowlist") => void;
  allowedDomains: string;
  setAllowedDomains: (value: string) => void;
  isSavingSignup: boolean;
  onSave: () => Promise<void>;
}

export function SignupAuthSection({
  signupMode,
  setSignupMode,
  allowedDomains,
  setAllowedDomains,
  isSavingSignup,
  onSave,
}: SignupAuthSectionProps): React.JSX.Element {
  return (
    <SettingGroup
      title="Signup Settings"
      description="Control how new users can join this workspace."
      icon={<Shield />}
    >
      <SettingRow
        label="Signup Mode"
        description={
          signupMode === "invite-only"
            ? "Only users you invite can join this workspace."
            : "Users with emails from allowed domains can self-signup."
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:w-72">
          <button
            type="button"
            onClick={() => setSignupMode("invite-only")}
            className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
              signupMode === "invite-only"
                ? "border-primary bg-primary text-primary-foreground shadow-[var(--glow-primary-sm)]"
                : "border-input bg-background hover:bg-muted"
            }`}
          >
            Invite Only
          </button>
          <button
            type="button"
            onClick={() => setSignupMode("domain-allowlist")}
            className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
              signupMode === "domain-allowlist"
                ? "border-primary bg-primary text-primary-foreground shadow-[var(--glow-primary-sm)]"
                : "border-input bg-background hover:bg-muted"
            }`}
          >
            Domain Allowlist
          </button>
        </div>
      </SettingRow>

      {signupMode === "domain-allowlist" ? (
        <SettingRow
          label="Allowed Domains"
          description="Comma-separated list of email domains (e.g., example.com, company.org)"
          htmlFor="signup-allowed-domains"
        >
          <Input
            id="signup-allowed-domains"
            value={allowedDomains}
            onChange={(e) => setAllowedDomains(e.target.value)}
            placeholder="example.com, company.org"
            className="sm:w-72"
            aria-describedby="signup-allowed-domains-description"
          />
        </SettingRow>
      ) : null}

      <SettingRow
        label="Sign-in methods"
        description="Email code, Google, GitHub and Apple. answel does not use passwords."
      />

      <div className="flex justify-end px-5 py-4">
        <Button onClick={() => void onSave()} disabled={isSavingSignup}>
          {isSavingSignup ? "Saving..." : "Save Settings"}
        </Button>
      </div>
    </SettingGroup>
  );
}
