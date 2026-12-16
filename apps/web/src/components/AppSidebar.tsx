"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  ChevronRight,
  Code2,
  FileCode2,
  Inbox,
  LogOut,
  Megaphone,
  Plug,
  SunMoon,
  Settings,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger, cn } from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import { getPersonInitials } from "@/lib/personIdentity";
import {
  INBOX_CUE_PREFERENCES_UPDATED_EVENT,
  buildUnreadSnapshot,
  getUnreadIncreases,
  loadInboxCuePreferences,
} from "@/lib/inboxNotificationCues";
import { playInboxBingSound } from "@/lib/playInboxBingSound";
import { useAppSidebarConvex } from "@/components/hooks/useAppSidebarConvex";
import { usePlatformAdminAccess } from "@/components/hooks/usePlatformAdminAccessConvex";
import { WorkspaceSelector } from "./WorkspaceSelector";
import { AnswelLogo } from "./AnswelLogo";
import { ThemeToggle, toggleLightDarkTheme } from "./ThemeToggle";
import { sourceCodeUrl } from "@/lib/sourceLink";

type SidebarPillar = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Other routes that light this pillar up. */
  matches?: string[];
};

const SETUP_DISMISSED_KEY = "answel.sidebar.setup.dismissed";

const SETUP_STEPS = [
  {
    title: "Install widget & SDK",
    subtitle: "Not installed yet",
    href: "/developers?tab=install",
  },
  {
    title: "Enable AI Agent",
    subtitle: "Not enabled yet",
    href: "/ai-agent",
  },
  {
    title: "Connect MCP or API",
    subtitle: "Not connected yet",
    href: "/developers?tab=mcp",
  },
] as const;

type SetupStep = (typeof SETUP_STEPS)[number];

function hasLiveCredential(
  records: Array<{ revokedAt: number | null }> | null | undefined
): boolean {
  return (records ?? []).some((record) => record.revokedAt == null);
}

const INBOX_PILLAR: SidebarPillar = {
  href: "/inbox",
  label: "Inbox",
  icon: Inbox,
  matches: ["/tickets"],
};
const AI_AGENT_PILLAR: SidebarPillar = { href: "/ai-agent", label: "AI Agent", icon: Bot };

const DAILY_PILLARS: SidebarPillar[] = [
  {
    href: "/knowledge",
    label: "Knowledge",
    icon: BookOpen,
    matches: ["/articles", "/snippets"],
  },
  {
    href: "/engage",
    label: "Engage",
    icon: Megaphone,
    matches: ["/outbound", "/campaigns", "/tours", "/tooltips", "/checklists", "/surveys"],
  },
  { href: "/contacts", label: "Contacts", icon: UserRound, matches: ["/segments"] },
  { href: "/analytics", label: "Analytics", icon: BarChart3, matches: ["/reports"] },
];

const MCP_PILLAR: SidebarPillar = {
  href: "/developers?tab=mcp",
  label: "MCP & Apps",
  icon: Plug,
};

const DEVELOPERS_PILLAR: SidebarPillar = {
  href: "/developers",
  label: "Developers",
  icon: Code2,
  matches: ["/onboarding"],
};

const SETTINGS_PILLAR: SidebarPillar = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
  matches: ["/audit-logs", "/widget-preview"],
};

// Kirako platform admins only (#416): shown when the server says so, checked again by every
// platform function.
const KIRAKO_ADMIN_PILLAR: SidebarPillar = {
  href: "/platform",
  label: "Kirako admin",
  icon: ShieldCheck,
};

const PLATFORM_PILLARS: SidebarPillar[] = [DEVELOPERS_PILLAR, SETTINGS_PILLAR, KIRAKO_ADMIN_PILLAR];

const ALL_PILLARS: SidebarPillar[] = [
  INBOX_PILLAR,
  AI_AGENT_PILLAR,
  ...DAILY_PILLARS,
  ...PLATFORM_PILLARS,
];

const INBOX_VIEWS: Array<{ view: string | null; label: string; href: string }> = [
  { view: "mine", label: "Mine", href: "/inbox?view=mine" },
  { view: "unassigned", label: "Unassigned", href: "/inbox?view=unassigned" },
  { view: null, label: "All", href: "/inbox" },
  { view: "tickets", label: "Tickets", href: "/inbox?view=tickets" },
  { view: "mentions", label: "Mentions", href: "/inbox?view=mentions" },
];

function matchesRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(route + "/");
}

function isPillarActive(pathname: string, pillar: SidebarPillar): boolean {
  return [pillar.href, ...(pillar.matches ?? [])].some((route) => matchesRoute(pathname, route));
}

/** The pillar the current route belongs to (top bar breadcrumb). */
export function getActiveSection(pathname: string): { label: string; href: string } | null {
  const pillar = ALL_PILLARS.find((entry) => isPillarActive(pathname, entry));
  return pillar ? { label: pillar.label, href: pillar.href } : null;
}

const ROW_BASE =
  "group relative flex h-8 items-center rounded-lg border text-[13px] transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring motion-reduce:transition-none";

const ROW_ACTIVE =
  "border-border/80 bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]";
const ROW_IDLE =
  "border-transparent text-muted-foreground hover:bg-surface-2/60 hover:text-foreground";

function rowState(isActive: boolean): string {
  return isActive ? ROW_ACTIVE : ROW_IDLE;
}

function ActiveIndicator(): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-primary shadow-[var(--glow-tab)]"
    />
  );
}

function RailTooltip({
  enabled,
  label,
  children,
}: {
  enabled: boolean;
  label: React.ReactNode;
  children: React.ReactElement;
}): React.JSX.Element {
  if (!enabled) {
    return children;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function InboxSubViews({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}): React.JSX.Element {
  const searchParams = useSearchParams();
  const onTicketsRoute = matchesRoute(pathname, "/tickets");
  const onInbox = matchesRoute(pathname, "/inbox");
  const currentView = onTicketsRoute ? "tickets" : onInbox ? searchParams.get("view") : undefined;

  return (
    <ul className="ml-[17px] space-y-0.5 border-l border-border/70 py-0.5 pl-2">
      {INBOX_VIEWS.map((item) => {
        const isActive = currentView !== undefined && currentView === item.view;
        return (
          <li key={item.label}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-7 items-center rounded-md px-2.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                isActive
                  ? "bg-surface-2/80 text-foreground"
                  : "text-muted-foreground hover:bg-surface-2/50 hover:text-foreground"
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function PlatformNavList({
  pathname,
  rail,
  onNavigate,
  isMcpActive,
  isPlatformAdmin = false,
}: {
  pathname: string;
  rail: boolean;
  onNavigate?: () => void;
  isMcpActive: boolean;
  isPlatformAdmin?: boolean;
}): React.JSX.Element {
  const entries: Array<{ pillar: SidebarPillar; isActive: boolean; testId?: string }> = [
    { pillar: MCP_PILLAR, isActive: isMcpActive, testId: "sidebar-mcp-shortcut" },
    {
      pillar: DEVELOPERS_PILLAR,
      isActive: isPillarActive(pathname, DEVELOPERS_PILLAR) && !isMcpActive,
    },
    { pillar: SETTINGS_PILLAR, isActive: isPillarActive(pathname, SETTINGS_PILLAR) },
  ];
  if (isPlatformAdmin) {
    entries.push({
      pillar: KIRAKO_ADMIN_PILLAR,
      isActive: isPillarActive(pathname, KIRAKO_ADMIN_PILLAR),
      testId: "sidebar-platform-admin",
    });
  }

  return (
    <ul className="space-y-0.5">
      {entries.map(({ pillar, isActive, testId }) => {
        const Icon = pillar.icon;
        return (
          <li key={pillar.href}>
            <RailTooltip enabled={rail} label={pillar.label}>
              <Link
                href={pillar.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                aria-label={rail ? pillar.label : undefined}
                data-testid={testId}
                className={cn(
                  ROW_BASE,
                  rail ? "mx-auto w-10 justify-center" : "gap-2.5 px-2.5",
                  rowState(isActive)
                )}
              >
                {isActive && <ActiveIndicator />}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    isActive
                      ? "text-foreground"
                      : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                {!rail && <span className="flex-1 truncate">{pillar.label}</span>}
              </Link>
            </RailTooltip>
          </li>
        );
      })}
    </ul>
  );
}

function SetupCard({
  rail,
  completedSteps,
  nextStep,
  onNavigate,
  onDismiss,
}: {
  rail: boolean;
  completedSteps: number;
  nextStep: SetupStep;
  onNavigate?: () => void;
  onDismiss: () => void;
}): React.JSX.Element {
  if (rail) {
    return (
      <RailTooltip enabled label={nextStep.title}>
        <Link
          href={nextStep.href}
          onClick={onNavigate}
          aria-label={nextStep.title}
          className="terminal-card terminal-card-interactive relative mx-auto flex h-9 w-10 items-center justify-center overflow-hidden rounded-lg"
          data-testid="sidebar-setup-card"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -top-3 h-8 w-8 rounded-full bg-primary/25 blur-xl"
          />
          <span className="glow-dot-ai" aria-hidden="true" />
        </Link>
      </RailTooltip>
    );
  }

  const progress = (completedSteps / SETUP_STEPS.length) * 100;

  return (
    <div className="relative">
      <Link
        href={nextStep.href}
        onClick={onNavigate}
        className="terminal-card terminal-card-interactive group relative block overflow-hidden rounded-xl p-3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        data-testid="sidebar-setup-card"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-24 w-24 rounded-full bg-primary/15 blur-2xl"
        />
        <span className="relative flex items-center gap-2">
          <span className="glow-dot-ai" aria-hidden="true" />
          <span className="label-mono text-muted-foreground">Setup</span>
          <span className="ml-auto mr-5 font-mono text-[10px] text-muted-foreground">
            {completedSteps}/{SETUP_STEPS.length}
          </span>
        </span>
        <span className="relative mt-2 block text-[13px] font-medium text-foreground">
          {nextStep.title}
        </span>
        <span
          className="relative mt-2.5 block h-1 overflow-hidden rounded-full bg-surface-2"
          aria-hidden="true"
        >
          <span
            className="block h-full rounded-full bg-primary shadow-[var(--glow-tab)] transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${progress}%` }}
          />
        </span>
        <span className="relative mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
          {nextStep.subtitle}
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" />
        </span>
      </Link>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss setup card"
        data-testid="sidebar-setup-dismiss"
        className="absolute right-1.5 top-1.5 z-10 rounded-md p-1 text-muted-foreground/70 transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}

function PlatformNav({
  pathname,
  rail,
  onNavigate,
  isPlatformAdmin,
}: {
  pathname: string;
  rail: boolean;
  onNavigate?: () => void;
  isPlatformAdmin: boolean;
}): React.JSX.Element {
  const searchParams = useSearchParams();
  const isMcpActive = matchesRoute(pathname, "/developers") && searchParams.get("tab") === "mcp";
  return (
    <PlatformNavList
      pathname={pathname}
      rail={rail}
      onNavigate={onNavigate}
      isMcpActive={isMcpActive}
      isPlatformAdmin={isPlatformAdmin}
    />
  );
}

interface AppSidebarProps {
  className?: string;
  onNavigate?: () => void;
  onClose?: () => void;
  onOpenProfile?: () => void;
  showCloseButton?: boolean;
  /** Desktop icon rail (64px) instead of the full 240px column. */
  collapsed?: boolean;
}

export function AppSidebar({
  className,
  onNavigate,
  onClose,
  onOpenProfile,
  showCloseButton = false,
  collapsed = false,
}: AppSidebarProps): React.JSX.Element {
  const pathname = usePathname();
  const { activeWorkspace, logout, user } = useAuth();
  const isAdmin = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";
  const {
    integrationSignals,
    sidebarConversations,
    aiSettings,
    aiUsage,
    connectedApps,
    apiKeys,
    myPermissions,
  } = useAppSidebarConvex(activeWorkspace?._id, isAdmin);
  const isPlatformAdmin = usePlatformAdminAccess(Boolean(user)) === true;
  // The mobile drawer always shows the full column.
  const rail = collapsed && !showCloseButton;
  const inboxCuePreferencesRef = useRef<{
    browserNotifications: boolean;
    sound: boolean;
  }>({
    browserNotifications: false,
    sound: true,
  });
  const unreadSnapshotRef = useRef<Record<string, number> | null>(null);
  // Hidden until the signals load, so the setup card does not flash for set-up workspaces.
  const [setupDismissed, setSetupDismissed] = useState(false);
  useEffect(() => {
    try {
      setSetupDismissed(window.localStorage.getItem(SETUP_DISMISSED_KEY) === "1");
    } catch {
      // Storage can be blocked; the card then stays visible.
    }
  }, []);
  const dismissSetup = () => {
    setSetupDismissed(true);
    try {
      window.localStorage.setItem(SETUP_DISMISSED_KEY, "1");
    } catch {
      // Dismissal only lasts for this session when storage is blocked.
    }
  };
  const canManageSetup =
    isAdmin && (myPermissions?.includes("settings.workspace") ?? false);
  const widgetInstalled = (integrationSignals?.integrations ?? []).some(
    (signal) => signal.isActiveNow
  );
  const aiStepDone = aiSettings?.enabled === true;
  const connectionStepDone =
    canManageSetup && (hasLiveCredential(connectedApps) || hasLiveCredential(apiKeys));
  const setupStepDone = [widgetInstalled, aiStepDone, connectionStepDone];
  const completedSteps = setupStepDone.filter(Boolean).length;
  const nextStepIndex = setupStepDone.findIndex((done) => !done);
  const nextStep = SETUP_STEPS[nextStepIndex] ?? SETUP_STEPS[0];
  const setupReady =
    canManageSetup &&
    integrationSignals !== undefined &&
    aiSettings !== undefined &&
    connectedApps !== undefined &&
    apiKeys !== undefined;
  const showSetupCard = setupReady && !setupDismissed && completedSteps < SETUP_STEPS.length;
  const inboxUnreadCount = useMemo(
    () =>
      sidebarConversations?.reduce(
        (sum, conversation) => sum + (conversation.unreadByAgent ?? 0),
        0
      ) ?? 0,
    [sidebarConversations]
  );
  const showInboxUnreadBadge = isAdmin && inboxUnreadCount > 0;
  const inboxUnreadBadgeLabel = inboxUnreadCount > 99 ? "99+" : String(inboxUnreadCount);

  const isInboxActive = isPillarActive(pathname, INBOX_PILLAR);
  const [inboxExpanded, setInboxExpanded] = useState(isInboxActive);
  useEffect(() => {
    if (isInboxActive) {
      setInboxExpanded(true);
    }
  }, [isInboxActive]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const refreshCuePreferences = () => {
      inboxCuePreferencesRef.current = loadInboxCuePreferences(window.localStorage);
    };
    refreshCuePreferences();
    window.addEventListener("storage", refreshCuePreferences);
    window.addEventListener(INBOX_CUE_PREFERENCES_UPDATED_EVENT, refreshCuePreferences);
    return () => {
      window.removeEventListener("storage", refreshCuePreferences);
      window.removeEventListener(INBOX_CUE_PREFERENCES_UPDATED_EVENT, refreshCuePreferences);
    };
  }, []);

  useEffect(() => {
    unreadSnapshotRef.current = null;
  }, [activeWorkspace?._id, isAdmin]);

  useEffect(() => {
    if (!isAdmin || !sidebarConversations || typeof window === "undefined") {
      return;
    }

    const previousSnapshot = unreadSnapshotRef.current;
    const currentSnapshot = buildUnreadSnapshot(
      sidebarConversations.map((conversation) => ({
        _id: conversation._id,
        unreadByAgent: conversation.unreadByAgent,
      }))
    );
    unreadSnapshotRef.current = currentSnapshot;

    if (!previousSnapshot || pathname === "/inbox" || pathname.startsWith("/inbox/")) {
      return;
    }

    const increasedConversationIds = getUnreadIncreases({
      previous: previousSnapshot,
      conversations: sidebarConversations.map((conversation) => ({
        _id: conversation._id,
        unreadByAgent: conversation.unreadByAgent,
      })),
    });
    if (increasedConversationIds.length === 0) {
      return;
    }

    if (inboxCuePreferencesRef.current.sound) {
      playInboxBingSound();
    }
  }, [isAdmin, pathname, sidebarConversations]);

  const userLabel = user?.name || user?.email || "User";
  const userInitials = getPersonInitials(user);
  const userAvatarUrl = user?.avatarUrl ?? user?.image;
  const aiEnabled = aiSettings?.enabled === true;
  const sourceHref = sourceCodeUrl(process.env.NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT);

  const renderPillar = (
    pillar: SidebarPillar,
    options: { trailing?: React.ReactNode; railBadge?: React.ReactNode } = {}
  ) => {
    const Icon = pillar.icon;
    const isActive = isPillarActive(pathname, pillar);
    return (
      <RailTooltip enabled={rail} label={pillar.label}>
        <Link
          href={pillar.href}
          onClick={onNavigate}
          aria-current={isActive ? "page" : undefined}
          aria-label={rail ? pillar.label : undefined}
          className={cn(
            ROW_BASE,
            rail ? "mx-auto w-10 justify-center" : "gap-2.5 px-2.5",
            rowState(isActive)
          )}
        >
          {isActive && <ActiveIndicator />}
          <Icon
            className={cn(
              "h-4 w-4 shrink-0 transition-colors",
              isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
            )}
          />
          {!rail && <span className="flex-1 truncate">{pillar.label}</span>}
          {!rail && options.trailing}
          {rail && options.railBadge}
        </Link>
      </RailTooltip>
    );
  };

  const aiStatus =
    aiSettings === undefined ? null : aiEnabled ? (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-status-ai/25 bg-status-ai/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-status-ai"
        data-testid="sidebar-ai-status"
        title="AI replies used this period"
      >
        <span className="glow-dot-ai" aria-hidden="true" />
        {aiUsage ? `${aiUsage.responses}/${aiUsage.included}` : "ON"}
      </span>
    ) : (
      <span
        className="rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground"
        data-testid="sidebar-ai-status"
      >
        OFF
      </span>
    );

  const inboxLabel = showInboxUnreadBadge
    ? `${INBOX_PILLAR.label}, ${inboxUnreadBadgeLabel} unread`
    : INBOX_PILLAR.label;

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col bg-background transition-[width] duration-200 ease-out motion-reduce:transition-none",
        showCloseButton ? "w-full border-r border-border" : rail ? "w-[64px]" : "w-[240px]",
        className
      )}
      aria-label="Main"
      data-collapsed={rail ? "true" : undefined}
    >
      {/* Logo, workspace and setup */}
      <div className="flex flex-col gap-3 px-3 pb-3 pt-3.5">
        <div
          className={cn(
            "flex h-7 items-center",
            rail ? "justify-center" : "justify-between px-1.5"
          )}
        >
          <Link
            href="/inbox"
            onClick={onNavigate}
            aria-label="answel home"
            className="inline-flex items-center rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {rail ? (
              <AnswelLogo markOnly className="h-5 w-5" />
            ) : (
              <AnswelLogo className="h-[18px] w-auto text-foreground" />
            )}
          </Link>
          {showCloseButton && (
            <button
              type="button"
              onClick={onClose ?? onNavigate}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              aria-label="Close navigation"
              data-testid="app-mobile-nav-close"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <WorkspaceSelector collapsed={rail} />
        {showSetupCard && (
          <SetupCard
            rail={rail}
            completedSteps={completedSteps}
            nextStep={nextStep}
            onNavigate={onNavigate}
            onDismiss={dismissSetup}
          />
        )}
      </div>

      {/* The 8 pillars */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3" aria-label="Sections">
        <ul className="space-y-0.5">
          <li>
            {rail ? (
              <RailTooltip enabled label={inboxLabel}>
                <Link
                  href={INBOX_PILLAR.href}
                  onClick={onNavigate}
                  aria-current={isInboxActive ? "page" : undefined}
                  aria-label={inboxLabel}
                  className={cn(ROW_BASE, "mx-auto w-10 justify-center", rowState(isInboxActive))}
                >
                  {isInboxActive && <ActiveIndicator />}
                  <Inbox
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isInboxActive
                        ? "text-foreground"
                        : "text-muted-foreground group-hover:text-foreground"
                    )}
                  />
                  {showInboxUnreadBadge && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary shadow-[var(--glow-tab)]"
                    />
                  )}
                </Link>
              </RailTooltip>
            ) : (
              <>
                <div className={cn(ROW_BASE, "pr-1", rowState(isInboxActive))}>
                  {isInboxActive && <ActiveIndicator />}
                  <Link
                    href={INBOX_PILLAR.href}
                    onClick={onNavigate}
                    aria-current={isInboxActive ? "page" : undefined}
                    className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-2.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <Inbox
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isInboxActive
                          ? "text-foreground"
                          : "text-muted-foreground group-hover:text-foreground"
                      )}
                    />
                    <span className="flex-1 truncate">{INBOX_PILLAR.label}</span>
                    {showInboxUnreadBadge && (
                      <span
                        className="rounded-full border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] leading-none text-foreground"
                        data-testid="sidebar-inbox-unread-badge"
                      >
                        {inboxUnreadBadgeLabel}
                      </span>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setInboxExpanded((expanded) => !expanded)}
                    aria-expanded={inboxExpanded}
                    aria-controls="sidebar-inbox-views"
                    aria-label={inboxExpanded ? "Collapse inbox views" : "Expand inbox views"}
                    className="ml-1 rounded-md p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <ChevronRight
                      className={cn(
                        "h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none",
                        inboxExpanded && "rotate-90"
                      )}
                    />
                  </button>
                </div>
                <div
                  id="sidebar-inbox-views"
                  inert={!inboxExpanded}
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
                    inboxExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <Suspense fallback={null}>
                      <InboxSubViews pathname={pathname} onNavigate={onNavigate} />
                    </Suspense>
                  </div>
                </div>
              </>
            )}
          </li>
          <li>
            {renderPillar(AI_AGENT_PILLAR, {
              trailing: aiStatus,
              railBadge: aiEnabled ? (
                <span className="glow-dot-ai absolute right-1.5 top-1.5" aria-hidden="true" />
              ) : null,
            })}
          </li>
          {DAILY_PILLARS.map((pillar) => (
            <li key={pillar.href}>{renderPillar(pillar)}</li>
          ))}
        </ul>

        <hr className="terminal-hairline my-3" />
        {!rail && <p className="label-mono px-2.5 pb-1.5 text-muted-foreground">Platform</p>}
        <Suspense
          fallback={
            <PlatformNavList
              pathname={pathname}
              rail={rail}
              onNavigate={onNavigate}
              isMcpActive={false}
              isPlatformAdmin={isPlatformAdmin}
            />
          }
        >
          <PlatformNav
            pathname={pathname}
            rail={rail}
            onNavigate={onNavigate}
            isPlatformAdmin={isPlatformAdmin}
          />
        </Suspense>
      </nav>

      {/* Source & theme (plus user account row on mobile drawer where desktop TopBar is hidden) */}
      {rail ? (
        <div className="mt-2 flex flex-col items-center gap-1 border-t border-border/70 px-3 pb-3 pt-2.5">
          <RailTooltip enabled label="Source code">
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Source code"
              className="flex h-8 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              data-testid="sidebar-source-link"
            >
              <FileCode2 className="h-4 w-4" />
            </a>
          </RailTooltip>
          <RailTooltip enabled label="Toggle theme">
            <button
              type="button"
              onClick={toggleLightDarkTheme}
              aria-label="Toggle light and dark theme"
              className="flex h-8 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              data-testid="sidebar-theme-cycle"
            >
              <SunMoon className="h-4 w-4" />
            </button>
          </RailTooltip>
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-2 border-t border-border/70 px-3 pb-3 pt-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
              data-testid="sidebar-source-link"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              Source code
            </a>
            <ThemeToggle />
          </div>
          {showCloseButton && (
            <div className="flex items-center gap-2.5 rounded-lg px-1 py-1">
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left hover:bg-surface-2/60"
              >
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={userLabel}
                    className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-border-strong"
                  />
                ) : (
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[10px] font-semibold uppercase text-primary ring-1 ring-primary/30"
                    aria-hidden="true"
                  >
                    {userInitials}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium leading-tight">{userLabel}</p>
                  <p className="truncate text-[11px] leading-tight text-muted-foreground">
                    {user?.email}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate?.();
                  void logout();
                }}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
