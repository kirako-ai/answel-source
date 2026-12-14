"use client";

import { useState, type ChangeEvent } from "react";
import { Button, Card, Input } from "@answel/ui";
import { BellRing, ShieldCheck } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import {
  usePushCredentialsConvex,
  type ApnsEnvironment,
} from "./hooks/usePushCredentialsConvex";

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
  const {
    status,
    saveFcm,
    saveApns,
    updateApnsDefaultEnvironment,
    removeFcm,
    removeApns,
  } = usePushCredentialsConvex(workspaceId);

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
      message:
        "Push notifications to native iOS devices stop until a new APNs key is saved.",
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
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-2">
          <BellRing className="h-5 w-5" />
          <h2 className="text-base font-medium">Mobile Push Credentials</h2>
        </div>
        <p className="text-sm text-muted-foreground" data-testid="push-credentials-denied">
          Permission denied: managing mobile push credentials needs the integrations settings
          permission.
        </p>
      </Card>
    );
  }

  const encryptionUnavailable = status !== undefined && !status.encryptionConfigured;
  const fcmConfigured = status?.fcm.configured === true;
  const apnsConfigured = status?.apns.configured === true;
  const fcmFormVisible = !fcmConfigured || showFcmForm;
  const apnsFormVisible = !apnsConfigured || showApnsForm;

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-2">
        <BellRing className="h-5 w-5" />
        <h2 className="text-base font-medium">Mobile Push Credentials</h2>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Configure your own Firebase and Apple credentials to deliver push notifications directly to
        apps using the native Android and iOS SDKs. Credentials are encrypted on the server and
        never displayed again after saving.
      </p>

      {encryptionUnavailable && (
        <p
          className="mb-4 rounded-md border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900"
          role="alert"
          data-testid="push-encryption-unconfigured"
        >
          Server-side push credential encryption is not configured on this deployment.
        </p>
      )}

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      {feedback && (
        <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
          {feedback}
        </p>
      )}

      {status === undefined ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="space-y-6">
          {/* Android / FCM HTTP v1 */}
          <div className="rounded-lg border p-4 space-y-4" data-testid="fcm-credentials-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-sm">Android — Firebase Cloud Messaging (FCM)</h3>
                  {fcmConfigured ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800"
                      data-testid="fcm-configured-badge"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      Not configured
                    </span>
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
              <div className="space-y-3 border-t pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="fcm-service-account-json" className="text-xs font-medium">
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
                <textarea
                  id="fcm-service-account-json"
                  aria-label="Firebase service account JSON"
                  value={fcmJson}
                  onChange={(event) => setFcmJson(event.target.value)}
                  placeholder='{"type": "service_account", "project_id": "...", "client_email": "...", "private_key": "-----BEGIN PRIVATE KEY-----..."}'
                  rows={5}
                  spellCheck={false}
                  disabled={busy !== null || encryptionUnavailable}
                  className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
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
          <div className="rounded-lg border p-4 space-y-4" data-testid="apns-credentials-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-sm">iOS — Apple Push Notification service (APNs)</h3>
                  {apnsConfigured ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800"
                      data-testid="apns-configured-badge"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      Not configured
                    </span>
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

            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between border-t pt-4">
              <div>
                <label htmlFor="apns-default-environment" className="text-xs font-medium block">
                  Default APNs environment (fallback)
                </label>
                <p className="text-xs text-muted-foreground">
                  Used only for iOS tokens registered without an explicit environment.
                </p>
              </div>
              <select
                id="apns-default-environment"
                aria-label="Default APNs environment"
                value={status.apns.defaultEnvironment}
                disabled={busy !== null}
                onChange={(event) =>
                  void handleEnvironmentChange(event.target.value as ApnsEnvironment)
                }
                className="block rounded-md border bg-background px-3 py-1.5 text-sm"
              >
                <option value="production">Production (App Store &amp; TestFlight)</option>
                <option value="sandbox">Sandbox (Xcode debug builds)</option>
              </select>
            </div>

            {apnsFormVisible && (
              <div className="space-y-3 border-t pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="apns-key-id" className="mb-1 block text-xs font-medium">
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
                    <label htmlFor="apns-team-id" className="mb-1 block text-xs font-medium">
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
                    <label htmlFor="apns-bundle-id" className="mb-1 block text-xs font-medium">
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
                    <label htmlFor="apns-private-key" className="text-xs font-medium">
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
                  <textarea
                    id="apns-private-key"
                    aria-label="APNs private key (.p8)"
                    value={apnsPrivateKey}
                    onChange={(event) => setApnsPrivateKey(event.target.value)}
                    placeholder={"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"}
                    rows={4}
                    spellCheck={false}
                    disabled={busy !== null || encryptionUnavailable}
                    className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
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
    </Card>
  );
}
