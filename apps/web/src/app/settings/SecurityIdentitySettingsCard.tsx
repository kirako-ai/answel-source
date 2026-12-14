"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SettingGroup,
  SettingRow,
  Switch,
  toast,
} from "@answel/ui";
import { AlertTriangle, Check, Copy, Fingerprint } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { appConfirm } from "@/lib/appConfirm";
import { useSecurityIdentitySettingsCardConvex } from "./hooks/useSettingsSectionsConvex";

type SnippetLanguage = "node" | "python" | "go" | "ruby" | "php";

const CLIENT_SNIPPET = `// In the browser, after the user signs in:
window.AnswelWidget.identify({
  userId: user.id,
  email: user.email,
  userHash, // value computed on your server
});`;

const SNIPPETS: Record<SnippetLanguage, { label: string; code: string }> = {
  node: {
    label: "Node / Next.js",
    code: `import { createHmac } from "node:crypto";

export function signUserId(userId: string): string {
  return createHmac("sha256", process.env.ANSWEL_IDENTITY_SECRET!)
    .update(userId)
    .digest("hex");
}

// const userHash = signUserId(user.id);`,
  },
  python: {
    label: "Python",
    code: `import hashlib
import hmac
import os

def sign_user_id(user_id: str) -> str:
    secret = os.environ["ANSWEL_IDENTITY_SECRET"].encode()
    return hmac.new(secret, user_id.encode(), hashlib.sha256).hexdigest()

# user_hash = sign_user_id(user.id)`,
  },
  go: {
    label: "Go",
    code: `import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"os"
)

func SignUserID(userID string) string {
	mac := hmac.New(sha256.New, []byte(os.Getenv("ANSWEL_IDENTITY_SECRET")))
	mac.Write([]byte(userID))
	return hex.EncodeToString(mac.Sum(nil))
}`,
  },
  ruby: {
    label: "Ruby",
    code: `require "openssl"

def sign_user_id(user_id)
  OpenSSL::HMAC.hexdigest("SHA256", ENV.fetch("ANSWEL_IDENTITY_SECRET"), user_id)
end

# user_hash = sign_user_id(user.id)`,
  },
  php: {
    label: "PHP",
    code: `<?php
function sign_user_id(string $userId): string {
    return hash_hmac("sha256", $userId, getenv("ANSWEL_IDENTITY_SECRET"));
}

// $userHash = sign_user_id($user->id);`,
  },
};

const SNIPPET_ORDER: SnippetLanguage[] = ["node", "python", "go", "ruby", "php"];

const SAMPLE_TEST_SECRET = "sample_secret_for_testing";

async function computeHmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await window.crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function copyText(text: string, message: string): void {
  void navigator.clipboard.writeText(text).then(
    () => toast.success(message),
    () => toast.error("Could not copy")
  );
}

function IdentityQuickstart({ workspaceSecret }: { workspaceSecret: string | null }) {
  const [language, setLanguage] = useState<SnippetLanguage>("node");
  const [testUserId, setTestUserId] = useState("usr_demo_42");
  const [testSecret, setTestSecret] = useState(SAMPLE_TEST_SECRET);
  const [hash, setHash] = useState("");
  const [hashError, setHashError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!testUserId || !testSecret) {
      setHash("");
      setHashError(null);
      return;
    }
    if (typeof window === "undefined" || !window.crypto?.subtle) {
      setHashError("Web Crypto is not available in this browser context.");
      return;
    }
    computeHmacHex(testSecret, testUserId).then(
      (value) => {
        if (!cancelled) {
          setHash(value);
          setHashError(null);
        }
      },
      () => {
        if (!cancelled) {
          setHash("");
          setHashError("Could not compute the hash.");
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [testSecret, testUserId]);

  const usingSample = testSecret === SAMPLE_TEST_SECRET;
  const snippet = SNIPPETS[language];

  return (
    <>
      <div className="space-y-3 px-5 py-4" data-testid="identity-signing-snippets">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label-mono text-muted-foreground">Server-side signing</p>
          <div role="tablist" aria-label="Language" className="flex flex-wrap gap-1">
            {SNIPPET_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={language === key}
                onClick={() => setLanguage(key)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  language === key
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {SNIPPETS[key].label}
              </button>
            ))}
          </div>
        </div>
        <div className="relative">
          <pre className="overflow-x-auto rounded-lg border border-border bg-surface-2/60 p-3 pr-12 font-mono text-xs leading-5 text-foreground">
            {snippet.code}
          </pre>
          <Button
            variant="outline"
            size="sm"
            className="absolute right-2 top-2"
            onClick={() => copyText(snippet.code, "Snippet copied")}
            aria-label={`Copy ${snippet.label} snippet`}
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">
          Store the secret in <code className="font-mono">ANSWEL_IDENTITY_SECRET</code>, never in
          browser code. Then pass the hash to the widget:
        </p>
        <div className="relative">
          <pre className="overflow-x-auto rounded-lg border border-border bg-surface-2/60 p-3 pr-12 font-mono text-xs leading-5 text-foreground">
            {CLIENT_SNIPPET}
          </pre>
          <Button
            variant="outline"
            size="sm"
            className="absolute right-2 top-2"
            onClick={() => copyText(CLIENT_SNIPPET, "Snippet copied")}
            aria-label="Copy widget snippet"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="space-y-3 px-5 py-4" data-testid="identity-hmac-tester">
        <p className="label-mono text-muted-foreground">HMAC tester</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-[13px] text-muted-foreground">
            <span>User ID</span>
            <Input
              value={testUserId}
              onChange={(event) => setTestUserId(event.target.value)}
              className="font-mono"
              spellCheck={false}
            />
          </label>
          <label className="space-y-1.5 text-[13px] text-muted-foreground">
            <span>{usingSample ? "Sample secret (not your real one)" : "Custom test secret"}</span>
            <Input
              value={testSecret}
              onChange={(event) => setTestSecret(event.target.value)}
              className="font-mono"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
        </div>
        {workspaceSecret && (
          <Button variant="outline" size="sm" onClick={() => setTestSecret(workspaceSecret)}>
            Use my workspace secret
          </Button>
        )}
        <div className="flex items-center gap-2">
          <code
            className="min-w-0 flex-1 truncate rounded-lg border border-border bg-surface-2/60 px-3 py-2 font-mono text-xs text-foreground"
            data-testid="identity-hmac-result"
          >
            {hashError ?? (hash || "Enter a user ID and a secret")}
          </code>
          <Button
            variant="outline"
            size="sm"
            disabled={!hash}
            onClick={() => copyText(hash, "Hash copied")}
            aria-label="Copy userHash"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">
          Computed locally with Web Crypto. Nothing is sent anywhere. Your server must return this
          exact value as <code className="font-mono">userHash</code>.
        </p>
      </div>
    </>
  );
}

export function SecurityIdentitySettingsCard({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const {
    disableIdentity,
    enableIdentity,
    identitySecret,
    identitySettings,
    rotateSecret,
    updateMode,
  } = useSecurityIdentitySettingsCardConvex(workspaceId);

  const [showSecret, setShowSecret] = useState(false);
  const [showDisableConfirm, setShowDisableConfirm] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);

  const handleEnableIdentity = async () => {
    setIsSaving(true);
    try {
      const result = await enableIdentity({ workspaceId });
      if (result.secret) {
        setNewSecret(result.secret);
        setShowSecret(true);
      }
    } catch (error) {
      console.error("Failed to enable identity verification:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisableIdentity = async () => {
    setIsSaving(true);
    try {
      await disableIdentity({ workspaceId, confirmDisable: true });
      setShowDisableConfirm(false);
    } catch (error) {
      console.error("Failed to disable identity verification:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRotateSecret = async () => {
    if (
      !(await appConfirm("Are you sure? Users with the old secret will no longer be verified."))
    ) {
      return;
    }

    setIsSaving(true);
    try {
      const result = await rotateSecret({ workspaceId });
      if (result.secret) {
        setNewSecret(result.secret);
        setShowSecret(true);
      }
    } catch (error) {
      console.error("Failed to rotate secret:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleModeChange = async (mode: "optional" | "required") => {
    try {
      await updateMode({ workspaceId, mode });
    } catch (error) {
      console.error("Failed to update mode:", error);
    }
  };

  const copySecret = () => {
    const secret = newSecret || identitySecret?.secret;
    if (!secret) {
      return;
    }

    void navigator.clipboard.writeText(secret);
    setSecretCopied(true);
    setTimeout(() => setSecretCopied(false), 2000);
  };

  const identityEnabled = Boolean(identitySettings?.enabled);

  return (
    <SettingGroup
      headingLevel={3}
      icon={<Fingerprint />}
      title="Identity Verification (HMAC)"
      description="Verify user identity in the widget to prevent impersonation"
      badge={
        identityEnabled ? (
          <Badge variant="open" dotColor="open">
            On
          </Badge>
        ) : null
      }
      headerAction={
        <Switch
          checked={identityEnabled}
          onCheckedChange={(checked) => {
            if (checked) {
              void handleEnableIdentity();
            } else {
              setShowDisableConfirm(true);
            }
          }}
          disabled={isSaving}
          aria-label="Identity verification"
        />
      }
    >
      {!identityEnabled && (
        <div className="px-5 py-4">
          <Alert variant="warning">
            <AlertTriangle />
            <AlertDescription className="text-foreground">
              <strong>Warning:</strong> Without identity verification, users can be impersonated in
              the widget.
            </AlertDescription>
          </Alert>
        </div>
      )}

      {identitySettings?.enabled && (
        <>
          <SettingRow
            label="Verification Mode"
            htmlFor="identity-verification-mode"
            description="Required mode rejects visitors whose user hash does not match."
          >
            <NativeSelect
              id="identity-verification-mode"
              value={identitySettings.mode}
              onChange={(event) => handleModeChange(event.target.value as "optional" | "required")}
              aria-describedby="identity-verification-mode-description"
              wrapperClassName="w-full sm:w-72"
            >
              <option value="optional">Optional (recommended for getting started)</option>
              <option value="required">Required (reject unverified users)</option>
            </NativeSelect>
          </SettingRow>

          <div className="space-y-2 px-5 py-4">
            <p className="text-sm font-medium text-foreground">HMAC Secret</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-surface-2/60 px-3 py-2 font-mono text-sm text-foreground">
                {showSecret
                  ? newSecret || identitySecret?.secret || "********"
                  : "••••••••••••••••••••••••"}
              </code>
              <Button variant="outline" size="sm" onClick={() => setShowSecret(!showSecret)}>
                {showSecret ? "Hide" : "Show"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={copySecret}
                aria-label={secretCopied ? "Copied" : "Copy secret"}
              >
                {secretCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-[13px] text-muted-foreground">
              Use this secret server-side to generate HMAC hashes for user IDs.
            </p>
          </div>

          <IdentityQuickstart workspaceSecret={newSecret || identitySecret?.secret || null} />

          <SettingRow
            label="Rotate secret"
            description="Issue a new secret. Users signed with the old one will no longer be verified."
          >
            <Button variant="outline" size="sm" onClick={handleRotateSecret} disabled={isSaving}>
              Rotate Secret
            </Button>
          </SettingRow>
        </>
      )}

      <Dialog open={showDisableConfirm} onOpenChange={setShowDisableConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Disable Identity Verification?</DialogTitle>
            <DialogDescription>
              This will allow anyone to impersonate users in your widget. Are you sure?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDisableConfirm(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDisableIdentity} disabled={isSaving}>
              {isSaving ? "Disabling..." : "Disable"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingGroup>
  );
}
