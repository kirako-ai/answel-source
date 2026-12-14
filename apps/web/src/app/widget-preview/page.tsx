"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Script from "next/script";
import { Badge, Button, Input, PageHeader, Skeleton, toast } from "@answel/ui";
import { ArrowUpRight, MonitorSmartphone, RotateCcw, UserRound } from "lucide-react";
import { useAuthOptional } from "@/contexts/AuthContext";
import { AppLayout, AppPageShell } from "@/components/AppLayout";

type Viewport = "desktop" | "mobile";
type Backdrop = "dark" | "light";
type Identity = "anonymous" | "signed-in";

interface VisitorFields {
  name: string;
  email: string;
  plan: string;
}

function SegmentedToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}): React.JSX.Element {
  return (
    <div className="space-y-1.5">
      <p className="label-mono text-muted-foreground/80">{label}</p>
      <div
        role="group"
        aria-label={label}
        className="inline-flex rounded-lg border border-border bg-surface-2/60 p-0.5"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              value === option.value
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SimulatedSite({ backdrop }: { backdrop: Backdrop }): React.JSX.Element {
  const dark = backdrop === "dark";
  return (
    <div
      data-testid="widget-preview-site"
      className={`h-full min-h-[360px] space-y-4 p-5 ${
        dark ? "bg-zinc-950 text-zinc-100" : "bg-white text-zinc-900"
      }`}
    >
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold">Acme</span>
        <span className={dark ? "text-zinc-400" : "text-zinc-500"}>Pricing · Docs · Sign in</span>
      </div>
      <h2 className="text-2xl font-semibold tracking-tight">Ship faster with Acme</h2>
      <p className={`text-sm ${dark ? "text-zinc-400" : "text-zinc-600"}`}>
        A sample customer page to check how the widget looks on your own site.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {["Fast setup", "Team inbox"].map((title) => (
          <div
            key={title}
            className={`rounded-xl border p-4 text-sm ${
              dark ? "border-zinc-800 bg-zinc-900" : "border-zinc-200 bg-zinc-50"
            }`}
          >
            <p className="font-medium">{title}</p>
            <p className={dark ? "text-zinc-400" : "text-zinc-500"}>
              Short description of the feature.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function WidgetPreviewContent(): React.JSX.Element {
  const [widgetLoaded, setWidgetLoaded] = useState(
    () => typeof window !== "undefined" && !!window.AnswelWidget
  );
  const searchParams = useSearchParams();
  const auth = useAuthOptional();
  const activeWorkspace = auth?.activeWorkspace;

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL || "";
  const workspaceId = searchParams.get("workspaceId") || activeWorkspace?._id;
  const defaultUser = useMemo<VisitorFields>(
    () => ({
      email: auth?.user?.email || "preview-user@example.com",
      name: auth?.user?.name || "Widget Preview User",
      plan: "pro",
    }),
    [auth?.user?.email, auth?.user?.name]
  );

  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [backdrop, setBackdrop] = useState<Backdrop>("dark");
  const [identity, setIdentity] = useState<Identity>("signed-in");
  const [draft, setDraft] = useState<VisitorFields | null>(null);
  const [applied, setApplied] = useState<VisitorFields | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const draftFields = draft ?? defaultUser;
  const previewUser = applied ?? defaultUser;

  const visitorPayload = useMemo(
    () =>
      identity === "anonymous"
        ? null
        : {
            email: previewUser.email,
            name: previewUser.name,
            customAttributes: {
              plan: previewUser.plan,
              previewMode: "dashboard-widget-preview",
            },
          },
    [identity, previewUser.email, previewUser.name, previewUser.plan]
  );
  const visitorPayloadKey = JSON.stringify(visitorPayload);

  useEffect(() => {
    if (!widgetLoaded || !window.AnswelWidget || !workspaceId || !convexUrl) return;

    const user = visitorPayloadKey === "null" ? undefined : JSON.parse(visitorPayloadKey);
    window.AnswelWidget.init({
      convexUrl,
      workspaceId,
      trackPageViews: true,
      ...(user ? { user } : {}),
    });

    return () => {
      window.AnswelWidget?.destroy();
    };
  }, [convexUrl, visitorPayloadKey, widgetLoaded, workspaceId, resetKey]);

  const updateDraft = (patch: Partial<VisitorFields>) => setDraft({ ...draftFields, ...patch });
  const applyDraft = () => {
    setApplied(draftFields);
    toast.info("Visitor updated");
  };
  const resetSession = () => {
    setResetKey((key) => key + 1);
    toast.info("Preview session reset");
  };

  const missingConfig = !workspaceId || !convexUrl;
  const status = !workspaceId
    ? "No active workspace. Select a workspace to preview."
    : !convexUrl
      ? "Widget backend URL is not configured."
      : widgetLoaded
        ? "Loaded"
        : "Loading...";

  const statusBadge = missingConfig ? (
    <Badge variant="status" dotColor="error" data-testid="widget-preview-status">
      MISSING CONFIG
    </Badge>
  ) : widgetLoaded ? (
    <Badge variant="status" dotColor="open" data-testid="widget-preview-status">
      CONNECTED
    </Badge>
  ) : (
    <Badge variant="status" dotColor="snoozed" data-testid="widget-preview-status">
      LOADING
    </Badge>
  );

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <Script
        src={process.env.NEXT_PUBLIC_WIDGET_URL || "/answel-widget.iife.js"}
        strategy="afterInteractive"
        onLoad={() => setWidgetLoaded(true)}
      />

      <PageHeader
        ambient
        eyebrow="WIDGET PREVIEW"
        title="Widget preview"
        badge={statusBadge}
        icon={<MonitorSmartphone />}
        description="Preview the live widget using your current workspace settings: colors, home cards, tours and outbound content."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/developers">Install guide</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/settings#messenger">
                Messenger settings
                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </>
        }
      />

      <section
        className="terminal-card mt-6 space-y-4 rounded-2xl p-5"
        data-testid="widget-preview-studio"
      >
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <SegmentedToggle
            label="Viewport"
            value={viewport}
            onChange={setViewport}
            options={[
              { value: "desktop", label: "Desktop" },
              { value: "mobile", label: "Mobile" },
            ]}
          />
          <SegmentedToggle
            label="Site backdrop"
            value={backdrop}
            onChange={setBackdrop}
            options={[
              { value: "dark", label: "Dark site" },
              { value: "light", label: "Light site" },
            ]}
          />
          <SegmentedToggle
            label="Visitor"
            value={identity}
            onChange={setIdentity}
            options={[
              { value: "anonymous", label: "Anonymous visitor" },
              { value: "signed-in", label: "Signed-in user" },
            ]}
          />
          <Button variant="outline" size="sm" onClick={resetSession} className="ml-auto">
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset session
          </Button>
        </div>

        {identity === "signed-in" && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              value={draftFields.name}
              onChange={(event) => updateDraft({ name: event.target.value })}
              aria-label="Visitor name"
              placeholder="Name"
            />
            <Input
              value={draftFields.email}
              onChange={(event) => updateDraft({ email: event.target.value })}
              aria-label="Visitor email"
              placeholder="Email"
            />
            <Input
              value={draftFields.plan}
              onChange={(event) => updateDraft({ plan: event.target.value })}
              aria-label="Visitor plan"
              placeholder="Plan"
            />
            <Button variant="outline" size="sm" onClick={applyDraft} className="sm:self-center">
              Apply visitor
            </Button>
          </div>
        )}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <section className="terminal-card space-y-3 rounded-2xl p-5 lg:col-span-3">
          <p className="label-mono text-muted-foreground/80">Simulated customer page</p>
          {viewport === "mobile" ? (
            <div
              data-testid="widget-preview-mobile-frame"
              className="mx-auto w-full max-w-[340px] rounded-[2.5rem] border border-border bg-zinc-900 p-2.5 shadow-lg"
            >
              <div className="overflow-hidden rounded-[2rem]">
                <SimulatedSite backdrop={backdrop} />
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border">
              <SimulatedSite backdrop={backdrop} />
            </div>
          )}
          <p className="text-[13px] text-muted-foreground">
            The live widget launcher appears in the lower corner of this window once loaded.
          </p>
        </section>

        <div className="space-y-4 lg:col-span-2">
          <section className="terminal-card space-y-4 rounded-2xl p-5">
            <p className="label-mono text-muted-foreground/80">Preview</p>
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-muted-foreground">Status</dt>
                <dd className="text-right text-foreground">
                  {!missingConfig && !widgetLoaded ? (
                    <Skeleton className="ml-auto h-4 w-20" />
                  ) : (
                    status
                  )}
                </dd>
              </div>
              {workspaceId && (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Workspace</dt>
                  <dd className="min-w-0 break-all text-right">
                    <code className="font-mono text-xs text-foreground">{workspaceId}</code>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="terminal-card space-y-3 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <p className="label-mono text-muted-foreground/80">Visitor payload</p>
            </div>
            <pre
              className="overflow-x-auto rounded-lg border border-border bg-surface-2/60 p-3 font-mono text-xs leading-5 text-foreground"
              data-testid="widget-preview-payload"
            >
              {visitorPayload
                ? JSON.stringify(visitorPayload, null, 2)
                : "// Anonymous visitor: no identify call"}
            </pre>
          </section>
        </div>
      </div>
    </AppPageShell>
  );
}

export default function WidgetPreviewPage(): React.JSX.Element {
  return (
    <AppLayout>
      <WidgetPreviewContent />
    </AppLayout>
  );
}
