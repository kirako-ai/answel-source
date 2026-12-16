"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Cookie, LifeBuoy, LogOut, Menu, PanelLeft, Search, Settings, UserCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@answel/ui";
import { useAuthOptional } from "@/contexts/AuthContext";
import { useBackend } from "@/contexts/BackendContext";
import { getPersonInitials } from "@/lib/personIdentity";
import { appAnalytics, isAppAnalyticsEnabled } from "@/lib/analytics";
import { AppSidebar, getActiveSection } from "./AppSidebar";
import { CommandPalette } from "./CommandPalette";
import { GlobalShortcutsDialog } from "./GlobalShortcutsDialog";
import { AnswelLogo } from "./AnswelLogo";
import { BackendUnavailable } from "./BackendUnavailable";
import { BillingBanner } from "./BillingBanner";
import { SupportWidget, openSupport } from "./SupportWidget";
import { UserProfileDialog } from "./UserProfileDialog";
import { WorkspaceSelectionModal } from "./WorkspaceSelectionModal";
import {
  ResponsivePageShell,
  type ResponsivePageShellProps,
  useIsCompactViewport,
} from "./ResponsiveLayout";

interface AppLayoutProps {
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = "answel.sidebar.collapsed";

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage blocked: the choice only lasts for this page.
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return target.isContentEditable || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

interface TopBarProps {
  workspaceName: string | undefined;
  userLabel: string;
  userEmail: string | undefined;
  userInitials: string;
  userAvatarUrl: string | undefined;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenCommandPalette: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

function TopBar({
  workspaceName,
  userLabel,
  userEmail,
  userInitials,
  userAvatarUrl,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenCommandPalette,
  onOpenProfile,
  onLogout,
}: TopBarProps): React.JSX.Element {
  const pathname = usePathname();
  const section = getActiveSection(pathname);
  const toggleLabel = sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <header className="relative z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={toggleLabel}
              aria-pressed={sidebarCollapsed}
              className="-ml-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="app-sidebar-toggle"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="flex items-center gap-2">
            {toggleLabel}
            <span className="kbd-chip">⌘B</span>
          </TooltipContent>
        </Tooltip>
        <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex min-w-0 items-center gap-2 text-[13px]">
            {workspaceName && (
              <li className="hidden min-w-0 truncate text-muted-foreground sm:block">
                {workspaceName}
              </li>
            )}
            {workspaceName && section && (
              <li aria-hidden="true" className="hidden font-mono text-border-strong sm:block">
                /
              </li>
            )}
            {section && (
              <li className="min-w-0 truncate">
                <Link
                  href={section.href}
                  aria-current="page"
                  className="font-medium text-foreground hover:underline hover:decoration-border-strong hover:underline-offset-4"
                  data-testid="app-breadcrumb-section"
                >
                  {section.label}
                </Link>
              </li>
            )}
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="group flex h-8 w-56 items-center gap-2 rounded-lg border border-border bg-surface/70 pl-2.5 pr-1.5 text-left text-[13px] text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)] transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring max-lg:w-auto"
          data-testid="app-command-palette-trigger"
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate max-lg:sr-only">Search or jump...</span>
          <span className="kbd-chip" aria-hidden="true">
            ⌘K
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Account: ${userLabel}`}
              className="flex h-8 items-center gap-2 rounded-lg border border-border bg-surface/70 pl-1 pr-2 text-[13px] text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:border-border-strong"
              data-testid="app-user-menu-trigger"
            >
              {userAvatarUrl ? (
                <img
                  src={userAvatarUrl}
                  alt={userLabel}
                  className="h-6 w-6 rounded-full object-cover ring-1 ring-border-strong"
                />
              ) : (
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 font-mono text-[10px] font-semibold uppercase text-primary ring-1 ring-primary/30"
                  aria-hidden="true"
                >
                  {userInitials}
                </span>
              )}
              <span className="max-w-[120px] truncate max-xl:hidden">{userLabel}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium text-foreground">{userLabel}</p>
              {userEmail && <p className="truncate text-xs text-muted-foreground">{userEmail}</p>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenProfile}>
              <UserCircle />
              Edit profile &amp; photo
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={openSupport} data-testid="app-contact-support">
              <LifeBuoy />
              Contact support
            </DropdownMenuItem>
            {isAppAnalyticsEnabled ? (
              <DropdownMenuItem
                onSelect={() => appAnalytics.openSettings()}
                data-testid="app-menu-cookie-settings"
              >
                <Cookie />
                Cookie settings
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLogout}>
              <LogOut />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

export function AppLayout({ children }: AppLayoutProps): React.JSX.Element | null {
  const router = useRouter();
  const { activeBackend, isLoading: backendLoading } = useBackend();
  const auth = useAuthOptional();
  const isCompactViewport = useIsCompactViewport();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((collapsed) => {
      writeSidebarCollapsed(!collapsed);
      return !collapsed;
    });
  }, []);
  const openShortcuts = useCallback(() => {
    setMobileNavOpen(false);
    setShortcutsOpen(true);
  }, []);
  const openCommandPalette = useCallback(() => {
    setMobileNavOpen(false);
    setCommandPaletteOpen(true);
  }, []);
  const hasAuthProvider = auth !== null;
  const user = auth?.user ?? null;
  const authLoading = auth?.isLoading ?? false;
  const needsWorkspaceSelection = auth?.needsWorkspaceSelection ?? false;
  // An invited account has no workspace until it accepts its invitation (#380)
  const hasNoWorkspace = !!user && (auth?.workspaces.length ?? 0) === 0;

  useEffect(() => {
    if (!isCompactViewport && mobileNavOpen) {
      setMobileNavOpen(false);
    }
  }, [isCompactViewport, mobileNavOpen]);

  useEffect(() => {
    setSidebarCollapsed(readSidebarCollapsed());
  }, []);

  // ⌘B / Ctrl+B folds the sidebar, except while typing (bold in editors).
  useEffect(() => {
    if (isCompactViewport) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "b" &&
        !event.defaultPrevented &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCompactViewport, toggleSidebar]);

  // `?` opens the shortcuts help, except while typing and on the inbox (own dialog).
  const onInbox = pathname === "/inbox" || pathname?.startsWith("/inbox/");
  useEffect(() => {
    if (onInbox) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "?" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.defaultPrevented &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault();
        openShortcuts();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onInbox, openShortcuts]);

  useEffect(() => {
    if (!hasAuthProvider) {
      return;
    }

    if (!authLoading && !user) {
      router.push("/login");
    } else if (!authLoading && hasNoWorkspace) {
      router.replace("/invite/accept");
    }
  }, [authLoading, hasAuthProvider, hasNoWorkspace, user, router]);

  if (backendLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  if (!activeBackend) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md">
          <BackendUnavailable />
        </div>
      </div>
    );
  }

  if (!hasAuthProvider) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Connecting...</p>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (hasNoWorkspace) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  const userLabel = user.name || user.email || "User";
  const userInitials = getPersonInitials(user);
  const userAvatarUrl = user.avatarUrl ?? user.image;
  const handleLogout = () => {
    void auth?.logout();
  };
  const openProfileDialog = () => {
    setMobileNavOpen(false);
    setProfileDialogOpen(true);
  };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-screen overflow-hidden bg-background">
        {!isCompactViewport && <AppSidebar collapsed={sidebarCollapsed} />}
        {isCompactViewport ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex h-14 items-center gap-3 border-b border-border bg-background px-4">
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border hover:bg-surface-2"
                aria-label="Open navigation"
                onClick={() => setMobileNavOpen(true)}
                data-testid="app-mobile-nav-toggle"
              >
                <Menu className="h-4 w-4" />
              </button>
              <AnswelLogo className="h-4 w-auto text-foreground" />
              <button
                type="button"
                className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                aria-label="Search and actions"
                onClick={openCommandPalette}
                data-testid="app-mobile-command-palette"
              >
                <Search className="h-4 w-4" />
              </button>
            </header>
            <BillingBanner workspaceId={auth?.activeWorkspace?._id} />
            <main className="min-h-0 flex-1 overflow-auto">{children}</main>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col p-2 pl-0">
            <div className="terminal-inset-shell relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <div
                aria-hidden="true"
                className="terminal-ambient-beam pointer-events-none absolute inset-x-0 top-0 h-32"
              />
              <TopBar
                workspaceName={auth?.activeWorkspace?.name}
                userLabel={userLabel}
                userEmail={user.email}
                userInitials={userInitials}
                userAvatarUrl={userAvatarUrl}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebar={toggleSidebar}
                onOpenCommandPalette={openCommandPalette}
                onOpenProfile={openProfileDialog}
                onLogout={handleLogout}
              />
              <BillingBanner workspaceId={auth?.activeWorkspace?._id} />
              <main className="relative min-h-0 flex-1 overflow-auto">{children}</main>
            </div>
          </div>
        )}
        {isCompactViewport && mobileNavOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/45"
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw]">
              <AppSidebar
                showCloseButton
                onNavigate={() => setMobileNavOpen(false)}
                onClose={() => setMobileNavOpen(false)}
                onOpenProfile={openProfileDialog}
              />
            </div>
          </>
        )}
        {needsWorkspaceSelection && <WorkspaceSelectionModal />}
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          onOpenShortcuts={openShortcuts}
        />
        <GlobalShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        <UserProfileDialog open={profileDialogOpen} onOpenChange={setProfileDialogOpen} />
        <SupportWidget />
      </div>
    </TooltipProvider>
  );
}

export function AppPageShell(props: ResponsivePageShellProps): React.JSX.Element {
  return <ResponsivePageShell {...props} />;
}
