"use client";

import { useState, type ChangeEvent } from "react";
import { Alert, AlertDescription, Badge, Button, Input, SettingGroup, Textarea } from "@answel/ui";
import { BellRing, ShieldCheck } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { appConfirm } from "@/lib/appConfirm";
import { usePushCredentialsConvex, type ApnsEnvironment } from "./hooks/usePushCredentialsConvex";

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Per-workspace native push credentials for the Android (FCM HTTP v1) and iOS (APNs) SDKs (#311).
 * Secrets are encrypted on the server and never sent back to the browser.
 */
export function PushCredentialsSection({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { status, saveFcm, saveApns, updateApnsDefaultEnvironment, removeFcm, removeApns } =
    usePushCredentialsConvex(workspaceId);

  const [showFcmForm, setShowFcmForm] = useState(false);
  const [fcmJson, setFcmJson] = useState("");

  const [showApnsForm, setShowApnsForm] = useState(false);
  const [apnsKeyId, setApnsKeyId] = useState("");
  const [apnsTeamId, setApnsTeamId] = useState("");
  const [apnsBundleId, setApnsBundleId] = useState("");
  const [apnsPrivateKey, setApnsPrivateKey] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const run = async (busyKey: string, task: () => Promise<void>) => {
    setBusy(busyKey);
    setError(null);
    setFeedback(null);
    try {
      await task();
    } catch (caught) {
      setError(getErrorMessage(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const readFileText = async (
    event: ChangeEvent<HTMLInputElement>,
    onContent: (text: string) => void
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      onContent(content);
    } catch {
      setError("Could not read the selected file.");
    }
  };

  const handleSaveFcm = () =>
    run("save-fcm", async () => {
      await saveFcm({ workspaceId, serviceAccountJson: fcmJson });
      setFcmJson("");
      setShowFcmForm(false);
      setFeedback("Firebase credentials saved.");
    });

  const handleRemoveFcm = async () => {
    const confirmed = await appConfirm({
      title: "Remove Firebase credentials?",
      message:
        "Push notifications to native Android devices stop until new Firebase credentials are saved.",
      confirmText: "Remove",
      destructive: true,
    });
    if (confirmed) {
      await run("remove-fcm", async () => {
        await removeFcm({ workspaceId });
        setShowFcmForm(false);
        setFeedback("Firebase credentials removed.");
      });
    }
  };

  const handleSaveApns = () =>
    run("save-apns", async () => {
      await saveApns({
        workspaceId,
        keyId: apnsKeyId,
        teamId: apnsTeamId,
        bundleId: apnsBundleId,
        privateKey: apnsPrivateKey,
        defaultEnvironment: status?.apns.defaultEnvironment ?? "production",
      });
      setApnsKeyId("");
      setApnsTeamId("");
      setApnsBundleId("");
      setApnsPrivateKey("");
      setShowApnsForm(false);
      setFeedback("APNs credentials saved.");
    });

  const handleRemoveApns = async () => {
    const confirmed = await appConfirm({
      title: "Remove APNs credentials?",
      message: "Push notifications to native iOS devices stop until a new APNs key is saved.",
      confirmText: "Remove",
      destructive: true,
    });
    if (confirmed) {
      await run("remove-apns", async () => {
        await removeApns({ workspaceId });
        setShowApnsForm(false);
        setFeedback("APNs credentials removed.");
      });
    }
  };

  const handleEnvironmentChange = (environment: ApnsEnvironment) =>
    run("update-apns-env", async () => {
      await updateApnsDefaultEnvironment({ workspaceId, environment });
      setFeedback("Default APNs environment updated.");
    });

  if (status === null) {
    return (
      <SettingGroup icon={<BellRing />} title="Mobile Push Credentials">
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertDescription className="text-foreground" data-testid="push-credentials-denied">
              Permission denied: managing mobile push credentials needs the integrations settings
              permission.
            </AlertDescription>
          </Alert>
        </div>
      </SettingGroup>
    );
  }

  const encryptionUnavailable = status !== undefined && !status.encryptionConfigured;
  const fcmConfigured = status?.fcm.configured === true;
  const apnsConfigured = status?.apns.configured === true;
  const fcmFormVisible = !fcmConfigured || showFcmForm;
  const apnsFormVisible = !apnsConfigured || showApnsForm;

  return (
    <SettingGroup
      icon={<BellRing />}
      title="Mobile Push Credentials"
      description="Configure your own Firebase and Apple credentials to deliver push notifications directly to apps using the native Android and iOS SDKs. Credentials are encrypted on the server and never displayed again after saving."
    >
      {(encryptionUnavailable || error || feedback) && (
        <div className="space-y-2 px-5 py-4">
          {encryptionUnavailable && (
            <Alert role="alert" variant="warning" data-testid="push-encryption-unconfigured">
              <AlertDescription className="text-foreground">
                Server-side push credential encryption is not configured on this deployment.
              </AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription className="text-foreground">{error}</AlertDescription>
            </Alert>
          )}
          {feedback && (
            <Alert variant="success" role="status">
              <AlertDescription className="text-foreground">{feedback}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {status === undefined ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="space-y-4 px-5 py-4">
          {/* Android / FCM HTTP v1 */}
          <div
            className="space-y-4 rounded-xl border border-border bg-surface-2/30 p-4"
            data-testid="fcm-credentials-card"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-foreground">
                    Android: Firebase Cloud Messaging (FCM)
                  </h3>
                  {fcmConfigured ? (
                    <Badge variant="open" data-testid="fcm-configured-badge">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Configured
                    </Badge>
                  ) : (
                    <Badge variant="status">Not configured</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {fcmConfigured && status.fcm.configuredAt !== null
                    ? `Configured on ${formatDate(status.fcm.configuredAt)}. Stored encrypted and hidden.`
                    : "Upload or paste a Firebase service account JSON key for FCM HTTP v1."}
                </p>
              </div>

              {fcmConfigured && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => {
                      setShowFcmForm((open) => !open);
                      setFcmJson("");
                    }}
                  >
                    {showFcmForm ? "Cancel" : "Replace"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void handleRemoveFcm()}
                  >
                    {busy === "remove-fcm" ? "Removing..." : "Remove"}
                  </Button>
                </div>
              )}
            </div>

            {fcmFormVisible && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="fcm-service-account-json"
                    className="text-xs font-medium text-foreground"
                  >
                    Firebase service account JSON
                  </label>
                  <label className="cursor-pointer text-xs text-primary hover:underline">
                    Load .json file
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      disabled={busy !== null || encryptionUnavailable}
                      onChange={(event) => void readFileText(event, setFcmJson)}
                    />
                  </label>
                </div>
                <Textarea
                  id="fcm-service-account-json"
                  aria-label="Firebase service account JSON"
                  value={fcmJson}
                  onChange={(event) => setFcmJson(event.target.value)}
                  placeholder='{"type": "service_account", "project_id": "...", "client_email": "...", "private_key": "-----BEGIN PRIVATE KEY-----..."}'
                  rows={5}
                  spellCheck={false}
                  disabled={busy !== null || encryptionUnavailable}
                  className="font-mono text-xs"
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    Firebase Console &gt; Project settings &gt; Service accounts &gt; Generate new
                    private key.
                  </p>
                  <Button
                    size="sm"
                    disabled={busy !== null || encryptionUnavailable || fcmJson.trim().length === 0}
                    onClick={() => void handleSaveFcm()}
                  >
                    {busy === "save-fcm" ? "Saving..." : "Save Firebase credentials"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* iOS / APNs HTTP/2 */}
          <div
            className="space-y-4 rounded-xl border border-border bg-surface-2/30 p-4"
            data-testid="apns-credentials-card"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-foreground">
                    iOS: Apple Push Notification service (APNs)
                  </h3>
                  {apnsConfigured ? (
                    <Badge variant="open" data-testid="apns-configured-badge">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Configured
                    </Badge>
                  ) : (
                    <Badge variant="status">Not configured</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {apnsConfigured && status.apns.configuredAt !== null
                    ? `Configured on ${formatDate(status.apns.configuredAt)}. Stored encrypted and hidden.`
                    : "Provide an APNs authentication key (.p8) with its Key ID, Team ID, and app Bundle ID."}
                </p>
              </div>

              {apnsConfigured && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => {
                      setShowApnsForm((open) => !open);
                      setApnsKeyId("");
                      setApnsTeamId("");
                      setApnsBundleId("");
                      setApnsPrivateKey("");
                    }}
                  >
                    {showApnsForm ? "Cancel" : "Replace"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void handleRemoveApns()}
                  >
                    {busy === "remove-apns" ? "Removing..." : "Remove"}
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <label
                  htmlFor="apns-default-environment"
                  className="block text-xs font-medium text-foreground"
                >
                  Default APNs environment (fallback)
                </label>
                <p className="text-xs text-muted-foreground">
                  Used only for iOS tokens registered without an explicit environment.
                </p>
              </div>
              <NativeSelect
                id="apns-default-environment"
                aria-label="Default APNs environment"
                value={status.apns.defaultEnvironment}
                disabled={busy !== null}
                onChange={(event) =>
                  void handleEnvironmentChange(event.target.value as ApnsEnvironment)
                }
                wrapperClassName="w-full sm:w-72"
              >
                <option value="production">Production (App Store &amp; TestFlight)</option>
                <option value="sandbox">Sandbox (Xcode debug builds)</option>
              </NativeSelect>
            </div>

            {apnsFormVisible && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="apns-key-id"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      Key ID
                    </label>
                    <Input
                      id="apns-key-id"
                      aria-label="APNs Key ID"
                      value={apnsKeyId}
                      onChange={(event) => setApnsKeyId(event.target.value)}
                      placeholder="ABC123DEFG"
                      maxLength={10}
                      disabled={busy !== null || encryptionUnavailable}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apns-team-id"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      Team ID
                    </label>
                    <Input
                      id="apns-team-id"
                      aria-label="Apple Team ID"
                      value={apnsTeamId}
                      onChange={(event) => setApnsTeamId(event.target.value)}
                      placeholder="1A2B3C4D5E"
                      maxLength={10}
                      disabled={busy !== null || encryptionUnavailable}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apns-bundle-id"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      Bundle ID
                    </label>
                    <Input
                      id="apns-bundle-id"
                      aria-label="App Bundle ID"
                      value={apnsBundleId}
                      onChange={(event) => setApnsBundleId(event.target.value)}
                      placeholder="com.example.myapp"
                      maxLength={255}
                      disabled={busy !== null || encryptionUnavailable}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="apns-private-key"
                      className="text-xs font-medium text-foreground"
                    >
                      APNs Auth Key (.p8)
                    </label>
                    <label className="cursor-pointer text-xs text-primary hover:underline">
                      Load .p8 file
                      <input
                        type="file"
                        accept=".p8,.pem,text/plain"
                        className="sr-only"
                        disabled={busy !== null || encryptionUnavailable}
                        onChange={(event) => void readFileText(event, setApnsPrivateKey)}
                      />
                    </label>
                  </div>
                  <Textarea
                    id="apns-private-key"
                    aria-label="APNs private key (.p8)"
                    value={apnsPrivateKey}
                    onChange={(event) => setApnsPrivateKey(event.target.value)}
                    placeholder={"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"}
                    rows={4}
                    spellCheck={false}
                    disabled={busy !== null || encryptionUnavailable}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    Apple Developer &gt; Certificates, Identifiers &amp; Profiles &gt; Keys &gt;
                    Apple Push Notifications service (APNs).
                  </p>
                  <Button
                    size="sm"
                    disabled={
                      busy !== null ||
                      encryptionUnavailable ||
                      apnsKeyId.trim().length === 0 ||
                      apnsTeamId.trim().length === 0 ||
                      apnsBundleId.trim().length === 0 ||
                      apnsPrivateKey.trim().length === 0
                    }
                    onClick={() => void handleSaveApns()}
                  >
                    {busy === "save-apns" ? "Saving..." : "Save APNs credentials"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </SettingGroup>
  );
}
