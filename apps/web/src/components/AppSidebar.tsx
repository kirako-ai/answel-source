"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Inbox,
  FileText,
  MessageSquareText,
  Settings,
  LogOut,
  Route,
  Info,
  Ticket,
  ClipboardList,
  BarChart3,
  Send,
  Megaphone,
  Sparkles,
  ListChecks,
  Users,
  Eye,
  UserRound,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  INBOX_CUE_PREFERENCES_UPDATED_EVENT,
  buildUnreadSnapshot,
  getUnreadIncreases,
  loadInboxCuePreferences,
} from "@/lib/inboxNotificationCues";
import { playInboxBingSound } from "@/lib/playInboxBingSound";
import { useAppSidebarConvex } from "@/components/hooks/useAppSidebarConvex";
import { WorkspaceSelector } from "./WorkspaceSelector";
import { AnswelLogo } from "./AnswelLogo";
import { ThemeToggle } from "./ThemeToggle";
import { sourceCodeUrl } from "@/lib/sourceLink";

type SidebarNavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

const ONBOARDING_NAV_ITEM: SidebarNavItem = {
  href: "/onboarding",
  label: "Onboarding",
  icon: Sparkles,
};

const SETTINGS_NAV_ITEM: SidebarNavItem = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
};

const CORE_NAV_ITEMS: SidebarNavItem[] = [
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/tickets", label: "Tickets", icon: Ticket },
  { href: "/contacts", label: "Contacts", icon: UserRound },
  { href: "/segments", label: "Segments", icon: Users },
  { href: "/outbound", label: "Outbound", icon: Send },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/tours", label: "Tours", icon: Route },
  { href: "/tooltips", label: "Tooltips", icon: Info },
  { href: "/checklists", label: "Checklists", icon: ListChecks },
  { href: "/surveys", label: "Surveys", icon: ClipboardList },
  { href: "/articles", label: "Articles", icon: FileText },
  { href: "/snippets", label: "Snippets", icon: MessageSquareText },
  { href: "/widget-preview", label: "Widget Preview", icon: Eye },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/audit-logs", label: "Audit Logs", icon: Shield },
];

interface AppSidebarProps {
  className?: string;
  onNavigate?: () => void;
  onClose?: () => void;
  showCloseButton?: boolean;
}

export function AppSidebar({
  className,
  onNavigate,
  onClose,
  showCloseButton = false,
}: AppSidebarProps): React.JSX.Element {
  const pathname = usePathname();
  const { activeWorkspace, logout, user } = useAuth();
  const isAdmin = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";
  const { integrationSignals, sidebarConversations } = useAppSidebarConvex(
    activeWorkspace?._id,
    isAdmin
  );
  const inboxCuePreferencesRef = useRef<{
    browserNotifications: boolean;
    sound: boolean;
  }>({
    browserNotifications: false,
    sound: true,
  });
  const unreadSnapshotRef = useRef<Record<string, number> | null>(null);
  const hasActiveWidgetOrSdk = (integrationSignals?.integrations ?? []).some(
    (signal) => signal.isActiveNow
  );
  const navItems: SidebarNavItem[] = hasActiveWidgetOrSdk
    ? [...CORE_NAV_ITEMS, ONBOARDING_NAV_ITEM, SETTINGS_NAV_ITEM]
    : [ONBOARDING_NAV_ITEM, ...CORE_NAV_ITEMS, SETTINGS_NAV_ITEM];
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

  const mainNavItems = navItems.filter((item) => item.href !== SETTINGS_NAV_ITEM.href);
  const isSettingsActive =
    pathname === SETTINGS_NAV_ITEM.href || pathname.startsWith(SETTINGS_NAV_ITEM.href + "/");
  const userLabel = user?.name || user?.email || "User";

  const renderNavLink = (item: SidebarNavItem, isActive: boolean) => {
    const Icon = item.icon;
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-sm transition-colors ${
          isActive
            ? "bg-surface-2 text-foreground"
            : "text-muted-foreground hover:bg-surface-2/60 hover:text-foreground"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate">{item.label}</span>
        {item.href === "/inbox" && showInboxUnreadBadge && (
          <span
            className="font-mono text-[11px] leading-none text-muted-foreground"
            data-testid="sidebar-inbox-unread-badge"
          >
            {inboxUnreadBadgeLabel}
          </span>
        )}
      </Link>
    );
  };

  return (
    <aside
      className={`flex h-full w-60 flex-col border-r bg-background ${className ?? ""}`}
      aria-label="Main"
    >
      {/* Logo and workspace */}
      <div className="flex flex-col gap-3 px-2.5 pb-3 pt-4">
        <div className="flex items-center justify-between px-1.5">
          <Link href="/inbox" onClick={onNavigate} className="inline-flex items-center rounded">
            <AnswelLogo className="h-[18px] w-auto text-foreground" />
          </Link>
          {showCloseButton && (
            <button
              type="button"
              onClick={onClose ?? onNavigate}
              className="rounded-lg p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              aria-label="Close navigation"
              data-testid="app-mobile-nav-close"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <WorkspaceSelector />
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5" aria-label="Sections">
        <ul className="space-y-0.5">
          {mainNavItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            return <li key={item.href}>{renderNavLink(item, isActive)}</li>;
          })}
        </ul>
      </nav>

      {/* Settings, user and theme */}
      <div className="mt-2 flex flex-col gap-1 border-t px-2.5 pb-3 pt-2.5">
        {renderNavLink(SETTINGS_NAV_ITEM, isSettingsActive)}
        <div className="flex items-center gap-2.5 px-2.5 py-1.5">
          <span
            className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-border text-[10px] font-semibold uppercase"
            aria-hidden="true"
          >
            {userLabel.slice(0, 2)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userLabel}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <button
            onClick={() => {
              onNavigate?.();
              void logout();
            }}
            className="rounded-lg p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 px-2.5">
          <a
            href={sourceCodeUrl(process.env.NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground hover:text-foreground"
            data-testid="sidebar-source-link"
          >
            Source code
          </a>
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
