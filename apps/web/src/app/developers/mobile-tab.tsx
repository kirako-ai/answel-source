"use client";

import { useState } from "react";
import { Alert, AlertDescription, AlertTitle, Badge, Input } from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { MobileDevicesSection } from "@/app/settings/MobileDevicesSection";
import { PushCredentialsSection } from "@/app/settings/PushCredentialsSection";
import { usePushCredentialsConvex } from "@/app/settings/hooks/usePushCredentialsConvex";

interface MobileTabProps {
  workspaceId: Id<"workspaces">;
  isAdmin: boolean;
}

type PlatformKey = "ios" | "android";
type PlatformStatus = "configured" | "not-configured" | "unknown";

const PLATFORMS: Array<{
  key: PlatformKey;
  badge: string;
  title: string;
  subtitle: string;
  steps: string[];
}> = [
  {
    key: "ios",
    badge: "iOS Push",
    title: "Apple APNs",
    subtitle: "Notifications for your iOS app",
    steps: [
      "In Apple Developer, open Certificates, Identifiers & Profiles, then Keys.",
      "Create a key with Apple Push Notifications service (APNs) enabled and download the .p8 file once.",
      "Copy the Key ID and your Team ID, then paste them below with the .p8 contents and your app Bundle ID.",
    ],
  },
  {
    key: "android",
    badge: "Android Push",
    title: "Firebase FCM",
    subtitle: "Notifications for your Android app",
    steps: [
      "In the Firebase Console, open Project settings, then Service accounts.",
      "Click Generate new private key to download the service account JSON.",
      "Paste the full JSON below. It is encrypted on the server and never shown again.",
    ],
  },
];

function PlatformLogo({ platform }: { platform: PlatformKey }): React.JSX.Element {
  if (platform === "android") {
    return <img src="/logos/mobile/firebase.svg" alt="" className="h-5 w-5 object-contain" />;
  }
  return (
    <>
      <img
        src="/logos/mobile/apple-on-light.svg"
        alt=""
        className="h-5 w-5 object-contain dark:hidden"
      />
      <img
        src="/logos/mobile/apple-on-dark.svg"
        alt=""
        className="hidden h-5 w-5 object-contain dark:block"
      />
    </>
  );
}

function StatusBadge({ status }: { status: PlatformStatus }): React.JSX.Element {
  if (status === "configured") {
    return (
      <Badge variant="status" dotColor="open">
        Connected
      </Badge>
    );
  }
  if (status === "not-configured") {
    return (
      <Badge variant="status" dotColor="snoozed">
        Not configured
      </Badge>
    );
  }
  return (
    <Badge variant="status" dotColor="neutral">
      Admin only
    </Badge>
  );
}

function PlatformCards({
  statuses,
}: {
  statuses: Record<PlatformKey, PlatformStatus>;
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7 lg:self-start">
      {PLATFORMS.map((platform) => (
        <section
          key={platform.key}
          className="terminal-card space-y-3 rounded-2xl p-5"
          data-testid={`push-platform-${platform.key}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/60">
                <PlatformLogo platform={platform.key} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{platform.title}</p>
                <p className="truncate text-[13px] text-muted-foreground">{platform.subtitle}</p>
              </div>
            </div>
            <StatusBadge status={statuses[platform.key]} />
          </div>
          <p className="label-mono text-muted-foreground/80">{platform.badge}</p>
          <details className="group rounded-lg border border-border bg-surface-2/40 px-3 py-2">
            <summary className="cursor-pointer select-none text-[13px] font-medium text-foreground">
              Setup in 3 steps
            </summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[13px] text-muted-foreground">
              {platform.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        </section>
      ))}
    </div>
  );
}

function AdminPlatformCards({ workspaceId }: { workspaceId: Id<"workspaces"> }): React.JSX.Element {
  const { status } = usePushCredentialsConvex(workspaceId);
  const toStatus = (configured: boolean | undefined): PlatformStatus =>
    configured === undefined ? "unknown" : configured ? "configured" : "not-configured";
  return (
    <PlatformCards
      statuses={{
        ios: toStatus(status?.apns.configured),
        android: toStatus(status?.fcm.configured),
      }}
    />
  );
}

function LockScreenPreview(): React.JSX.Element {
  const [platform, setPlatform] = useState<PlatformKey>("ios");
  const [title, setTitle] = useState("Maya from Acme");
  const [body, setBody] = useState("Thanks, the export works now. One last question about billing.");

  return (
    <section
      className="terminal-card space-y-4 rounded-2xl p-5 lg:col-span-5"
      data-testid="push-lock-screen-preview"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="label-mono text-muted-foreground/80">Lock screen preview</p>
        <div
          role="group"
          aria-label="Preview platform"
          className="inline-flex rounded-lg border border-border bg-surface-2/60 p-0.5"
        >
          {(["ios", "android"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={platform === key}
              onClick={() => setPlatform(key)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                platform === key
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {key === "ios" ? "iOS" : "Android"}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[260px] rounded-[2rem] border border-border bg-gradient-to-b from-zinc-800 to-zinc-950 p-3 shadow-lg">
        <div className="space-y-3 rounded-[1.5rem] bg-gradient-to-b from-indigo-950 via-zinc-900 to-black px-3 pb-6 pt-5">
          <div className="text-center text-white">
            <p className="text-[11px] font-medium opacity-70">Monday, 14 December</p>
            <p className="text-5xl font-light tracking-tight">9:41</p>
          </div>
          {platform === "ios" ? (
            <div className="rounded-2xl bg-white/15 p-3 text-white backdrop-blur">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide opacity-80">
                <span className="flex h-4 w-4 items-center justify-center rounded bg-white text-[9px] font-bold text-black">
                  a
                </span>
                <span>answel</span>
                <span className="ml-auto normal-case">now</span>
              </div>
              <p className="mt-1.5 truncate text-[13px] font-semibold">{title || "Title"}</p>
              <p className="line-clamp-2 text-[12px] opacity-90">{body || "Message"}</p>
            </div>
          ) : (
            <div className="rounded-3xl bg-zinc-100 p-3 text-zinc-900">
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-600">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900 text-[9px] font-bold text-white">
                  a
                </span>
                <span>answel</span>
                <span aria-hidden="true">·</span>
                <span>now</span>
              </div>
              <p className="mt-1.5 truncate text-[13px] font-semibold">{title || "Title"}</p>
              <p className="line-clamp-2 text-[12px] text-zinc-700">{body || "Message"}</p>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label="Sample notification title"
          placeholder="Notification title"
          maxLength={60}
        />
        <Input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-label="Sample notification body"
          placeholder="Notification body"
          maxLength={140}
        />
      </div>
    </section>
  );
}

export function MobileTab({ workspaceId, isAdmin }: MobileTabProps): React.JSX.Element {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {isAdmin ? (
          <AdminPlatformCards workspaceId={workspaceId} />
        ) : (
          <PlatformCards statuses={{ ios: "unknown", android: "unknown" }} />
        )}
        <LockScreenPreview />
      </div>
      {isAdmin ? (
        <PushCredentialsSection workspaceId={workspaceId} />
      ) : (
        <Alert>
          <AlertTitle>Owner or admin</AlertTitle>
          <AlertDescription>
            Only the workspace owner and admins can save Firebase and Apple push credentials.
            Secrets stay on the server and are never sent back to the browser.
          </AlertDescription>
        </Alert>
      )}
      <MobileDevicesSection workspaceId={workspaceId} />
    </div>
  );
}
