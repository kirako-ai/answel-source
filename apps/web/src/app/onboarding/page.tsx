"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  PageHeader,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
} from "@answel/ui";
import { ArrowRight, Bot, Inbox, Plug, type LucideIcon } from "lucide-react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { WidgetInstallGuide } from "@/components/WidgetInstallGuide";
import { PlatformInstallSnippets } from "@/app/developers/platform-snippets";
import { useAuth } from "@/contexts/AuthContext";
import { useBackend } from "@/contexts/BackendContext";
import { formatMediumDateTime } from "@/lib/formatDate";
import { useOnboardingConvex } from "./hooks/useOnboardingConvex";

type VerificationStatus = "idle" | "checking" | "success" | "error";
type OnboardingStepId = "install" | "verify" | "launch";
type OnboardingStepState = "complete" | "active" | "upcoming";

const VERIFY_TIMEOUT_MS = 15000;

const ONBOARDING_STEPS: Array<{ id: OnboardingStepId; index: number; label: string }> = [
  { id: "install", index: 1, label: "Add the widget" },
  { id: "verify", index: 2, label: "Check it loads" },
  { id: "launch", index: 3, label: "Next" },
];

const NEXT_STEPS: Array<{
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  wellClassName: string;
}> = [
  {
    href: "/ai-agent",
    title: "Configure AI Agent",
    description: "Turn on replies, set the sources the agent may use, and try a conversation.",
    icon: Bot,
    wellClassName:
      "border-status-ai/35 bg-status-ai/[0.08] text-status-ai shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]",
  },
  {
    href: "/developers?tab=mcp",
    title: "Connect MCP & Apps",
    description: "Give Claude, Cursor, or ChatGPT this workspace through the MCP server.",
    icon: Plug,
    wellClassName:
      "border-primary/35 bg-primary/[0.08] text-primary shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-primary-sm)]",
  },
  {
    href: "/inbox",
    title: "Open Inbox",
    description: "Read the first conversation once the widget or SDK is live.",
    icon: Inbox,
    wellClassName:
      "border-status-open/35 bg-status-open/[0.08] text-status-open shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-open)]",
  },
];

function OnboardingStepper({
  states,
}: {
  states: Record<OnboardingStepId, OnboardingStepState>;
}): React.JSX.Element {
  return (
    <nav aria-label="Setup progress">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {ONBOARDING_STEPS.map((step, index) => {
          const state = states[step.id];
          return (
            <li key={step.id} className="flex items-center gap-2">
              {index > 0 ? (
                <span aria-hidden="true" className="text-sm text-muted-foreground">
                  →
                </span>
              ) : null}
              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                  state === "active" &&
                    "border-status-ai/40 bg-status-ai/[0.06] text-foreground shadow-[var(--glow-ai)]",
                  state === "complete" &&
                    "border-status-open/35 bg-status-open/[0.06] text-foreground shadow-[var(--glow-open)]",
                  state === "upcoming" && "border-border/70 text-muted-foreground"
                )}
                aria-current={state === "active" ? "step" : undefined}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    state === "active" && "glow-dot-ai",
                    state === "complete" && "glow-dot-open",
                    state === "upcoming" &&
                      "inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                  )}
                />
                <span className="font-mono text-xs tabular-nums">{step.index}.</span>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function formatTimestamp(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "unknown";
  }
  return formatMediumDateTime(value);
}

function formatClientType(clientType: string): string {
  if (clientType === "web_widget") {
    return "Web widget";
  }
  if (clientType === "mobile_sdk") {
    return "Mobile SDK";
  }
  return clientType.replace(/_/g, " ");
}

function OnboardingContent(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const { activeBackend } = useBackend();
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>("idle");
  const [verificationMessage, setVerificationMessage] = useState<string>("");
  const [localOnboardingVerificationToken, setLocalOnboardingVerificationToken] = useState<
    string | null
  >(null);
  const [tokenModeEnabled, setTokenModeEnabled] = useState(false);
  const startRequestedRef = useRef(false);
  const verifyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    completeWidgetStep,
    integrationSignals,
    issueVerificationToken,
    onboardingState,
    startHostedOnboarding,
  } = useOnboardingConvex(activeWorkspace?._id);

  useEffect(() => {
    if (!onboardingState?.verificationToken) {
      return;
    }

    setLocalOnboardingVerificationToken(onboardingState.verificationToken);
    setTokenModeEnabled(true);
  }, [onboardingState?.verificationToken]);

  useEffect(() => {
    if (
      !activeWorkspace?._id ||
      !onboardingState ||
      onboardingState.status !== "not_started" ||
      startRequestedRef.current
    ) {
      return;
    }

    startRequestedRef.current = true;
    void startHostedOnboarding({ workspaceId: activeWorkspace._id }).finally(() => {
      startRequestedRef.current = false;
    });
  }, [activeWorkspace?._id, onboardingState, startHostedOnboarding]);

  useEffect(() => {
    if (
      verificationStatus !== "checking" ||
      !activeWorkspace?._id ||
      !onboardingState?.isWidgetVerified
    ) {
      return;
    }

    let cancelled = false;
    void completeWidgetStep({
      workspaceId: activeWorkspace._id,
      token: onboardingState.verificationToken ?? undefined,
    }).then((result) => {
      if (cancelled) {
        return;
      }

      if (result.success) {
        setVerificationStatus("success");
        setVerificationMessage("Widget detected and onboarding step completed.");
      } else {
        setVerificationStatus("error");
        setVerificationMessage("Widget was detected, but completion failed. Please retry.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    verificationStatus,
    onboardingState?.isWidgetVerified,
    onboardingState?.verificationToken,
    activeWorkspace?._id,
    completeWidgetStep,
  ]);

  useEffect(() => {
    if (verificationStatus !== "checking") {
      return;
    }

    verifyTimeoutRef.current = setTimeout(() => {
      setVerificationStatus("error");
      setVerificationMessage(
        "No widget detected yet. Deploy the snippet, open your site, then check again."
      );
    }, VERIFY_TIMEOUT_MS);

    return () => {
      if (verifyTimeoutRef.current) {
        clearTimeout(verifyTimeoutRef.current);
        verifyTimeoutRef.current = null;
      }
    };
  }, [verificationStatus]);

  const handleVerify = async () => {
    if (!activeWorkspace?._id) {
      return;
    }

    if (onboardingState?.isWidgetVerified) {
      const completion = await completeWidgetStep({
        workspaceId: activeWorkspace._id,
        token: onboardingState.verificationToken ?? localOnboardingVerificationToken ?? undefined,
      });

      if (completion.success) {
        setVerificationStatus("success");
        setVerificationMessage("Widget already detected and this step is complete.");
      } else {
        setVerificationStatus("error");
        setVerificationMessage("Widget is detected, but completion failed. Please retry.");
      }
      return;
    }

    setVerificationStatus("checking");
    setVerificationMessage("Checking for active web or mobile widget sessions...");
  };

  const handleEnableTokenMode = async () => {
    if (!activeWorkspace?._id) {
      return;
    }

    if (!onboardingState?.verificationToken && !localOnboardingVerificationToken) {
      const issued = await issueVerificationToken({ workspaceId: activeWorkspace._id });
      setLocalOnboardingVerificationToken(issued.token);
      setVerificationMessage(
        "Token verification enabled. Update the snippet with the token and check again."
      );
      setVerificationStatus("idle");
    }

    setTokenModeEnabled(true);
  };

  const handleRegenerateToken = async () => {
    if (!activeWorkspace?._id) {
      return;
    }

    const issued = await issueVerificationToken({ workspaceId: activeWorkspace._id });
    setLocalOnboardingVerificationToken(issued.token);
    setTokenModeEnabled(true);
    setVerificationStatus("idle");
    setVerificationMessage(
      "Generated a new onboarding verification token. Update the snippet and check again."
    );
  };

  const widgetStepCompleted = onboardingState?.status === "completed";
  const onboardingVerificationToken =
    onboardingState?.verificationToken ?? localOnboardingVerificationToken;
  const detectedIntegrations = integrationSignals?.integrations ?? [];
  const ready = Boolean(activeBackend?.convexUrl && activeWorkspace?._id);
  const signalConfirmed =
    Boolean(onboardingState?.isWidgetVerified) || verificationStatus === "success";
  const stepStates: Record<OnboardingStepId, OnboardingStepState> = widgetStepCompleted
    ? { install: "complete", verify: "complete", launch: "complete" }
    : signalConfirmed
      ? { install: "complete", verify: "complete", launch: "active" }
      : verificationStatus === "checking" || detectedIntegrations.length > 0
        ? { install: "complete", verify: "active", launch: "upcoming" }
        : { install: "active", verify: "upcoming", launch: "upcoming" };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <PageHeader
        eyebrow="SETUP"
        title="Connect answel to your product"
        description="Add the snippet to your site or app. This page updates when the widget loads."
        badge={
          <Badge variant="status" dotColor={widgetStepCompleted ? "open" : "snoozed"}>
            {widgetStepCompleted ? "SETUP COMPLETE" : "SETUP IN PROGRESS"}
          </Badge>
        }
      />

      {ready && activeBackend?.convexUrl && activeWorkspace?._id ? (
        <>
          <OnboardingStepper states={stepStates} />

          <section className="space-y-3">
            <p className="label-mono text-muted-foreground">1. Add the widget</p>
            <Card>
              <CardHeader>
                <CardTitle>Install the widget or a mobile SDK</CardTitle>
                <CardDescription>Copy the snippet for your platform.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <PlatformInstallSnippets
                  workspaceId={activeWorkspace._id}
                  convexUrl={activeBackend.convexUrl}
                  onboardingVerificationToken={
                    tokenModeEnabled ? onboardingVerificationToken : null
                  }
                />
                <WidgetInstallGuide
                  convexUrl={activeBackend.convexUrl}
                  workspaceId={activeWorkspace._id}
                  onboardingVerificationToken={
                    tokenModeEnabled ? onboardingVerificationToken : null
                  }
                  title="Advanced: options and user identification"
                  description="Framework variants, configuration options, and identifying signed-in users."
                />
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <p className="label-mono text-muted-foreground">2. Check it loads</p>
            <Card>
              <CardHeader>
                <CardTitle>Check that the widget loads</CardTitle>
                <CardDescription>
                  Detection uses widget sessions from the last 30 days.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {verificationStatus === "checking" && !signalConfirmed ? (
                  <div
                    role="status"
                    className="flex items-center gap-3 rounded-2xl border border-status-ai/35 bg-status-ai/[0.06] px-4 py-3 shadow-[var(--glow-ai)]"
                  >
                    <span
                      className="relative flex h-8 w-8 items-center justify-center"
                      aria-hidden="true"
                    >
                      <span className="absolute h-8 w-8 animate-ping rounded-full bg-status-ai/30 motion-reduce:animate-none" />
                      <span className="absolute h-5 w-5 rounded-full bg-status-ai/20" />
                      <span className="glow-dot-ai relative" />
                    </span>
                    <p className="text-sm text-foreground">
                      Waiting for the widget to load on your site…
                    </p>
                  </div>
                ) : null}
                {signalConfirmed ? (
                  <div className="terminal-card flex items-center gap-3 rounded-2xl border-status-open/35 px-4 py-3 shadow-[var(--glow-open)]">
                    <span aria-hidden="true" className="glow-dot-open" />
                    <p className="text-sm font-medium text-foreground">Widget detected</p>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-medium">Detected integrations</h3>
                  <Badge variant="secondary">{detectedIntegrations.length}</Badge>
                </div>

                {detectedIntegrations.length > 0 ? (
                  <div className="space-y-2">
                    {detectedIntegrations.map((signal) => {
                      const recognized =
                        signal.isActiveNow && signal.matchesCurrentVerificationWindow;
                      const statusLabel = recognized
                        ? "Recognized"
                        : signal.isActiveNow
                          ? "Active"
                          : "Inactive";

                      return (
                        <div key={signal.id} className="rounded-lg border border-border px-3 py-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium">
                              {formatClientType(signal.clientType)}
                              {signal.clientVersion ? ` v${signal.clientVersion}` : ""}
                            </p>
                            <Badge
                              variant="status"
                              dotColor={recognized ? "open" : signal.isActiveNow ? "ai" : "neutral"}
                            >
                              {statusLabel}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {signal.origin ??
                              signal.currentUrl ??
                              signal.clientIdentifier ??
                              "Unknown source"}
                            {" · "}
                            Last seen {formatTimestamp(signal.lastSeenAt)}
                            {" · "}
                            Active sessions {signal.activeSessionCount}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No integrations detected yet. Once the widget boots on your site or app, it will
                    appear here.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Button
                    onClick={() => void handleVerify()}
                    disabled={verificationStatus === "checking"}
                  >
                    {verificationStatus === "checking" ? "Checking..." : "Check again"}
                  </Button>

                  <div className="flex flex-wrap items-center gap-2">
                    {!tokenModeEnabled ? (
                      <Button variant="outline" onClick={() => void handleEnableTokenMode()}>
                        Enable token verification (advanced)
                      </Button>
                    ) : (
                      <Button variant="outline" onClick={() => void handleRegenerateToken()}>
                        Regenerate token
                      </Button>
                    )}
                    <span className="text-xs text-muted-foreground">
                      Optional. Only needed if you want installs to require a token.
                    </span>
                  </div>

                  <Link
                    href="/inbox"
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    I&apos;ll finish this later
                  </Link>
                </div>

                {verificationMessage ? (
                  <p
                    className={cn(
                      "text-sm",
                      verificationStatus === "error"
                        ? "text-status-error"
                        : verificationStatus === "success"
                          ? "text-status-open"
                          : "text-muted-foreground"
                    )}
                  >
                    {verificationMessage}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <p className="label-mono text-muted-foreground">3. Next</p>
            <div className="grid gap-3 md:grid-cols-3">
              {NEXT_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <Link
                    key={step.href}
                    href={step.href}
                    className="terminal-card terminal-card-interactive group flex h-full flex-col rounded-2xl p-5 hover:border-primary/40 hover:shadow-[inset_0_1px_0_var(--card-sheen),0_0_32px_-14px_rgb(var(--primary)/0.65)]"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-lg border bg-surface-2/80",
                        step.wellClassName
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <h3 className="mt-4 text-base font-medium text-foreground">{step.title}</h3>
                    <p className="mt-1 flex-1 text-sm text-muted-foreground">{step.description}</p>
                    <ArrowRight
                      aria-hidden="true"
                      className="mt-4 h-4 w-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-1 group-hover:text-primary"
                    />
                  </Link>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <>
          <Alert>
            <AlertDescription>
              A backend and active workspace are required before onboarding can continue.
            </AlertDescription>
          </Alert>
          <Link href="/inbox" className="text-sm text-muted-foreground hover:text-foreground">
            I&apos;ll finish this later
          </Link>
        </>
      )}
    </div>
  );
}

export default function OnboardingPage(): React.JSX.Element {
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto" data-testid="onboarding-responsive-shell">
        <PermissionGate permission="settings.workspace" feature="workspace setup">
          <OnboardingContent />
        </PermissionGate>
      </AppPageShell>
    </AppLayout>
  );
}
