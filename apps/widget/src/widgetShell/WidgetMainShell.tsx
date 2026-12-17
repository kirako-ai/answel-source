import type { ReactNode } from "react";
import { MessageSquare, Plus, HelpCircle, Map, CheckSquare, Ticket, Home, X } from "../icons";
import {
  AvatarStack,
  ClientLogo,
  Header,
  IconButton,
  TabBar,
  type AvatarStackProps,
  type TabBarItem,
} from "../components/ui";
import type { MainTab } from "../hooks/useWidgetTabVisibility";
import { sourceCodeUrl } from "../lib/sourceLink";
import { useT } from "../i18n";

interface WidgetMainShellProps {
  title: string;
  showNewConversationAction: boolean;
  resolvedActiveTab: MainTab;
  isTabVisible: (tab: MainTab) => boolean;
  onNewConversation: () => void | Promise<void>;
  onCloseWidget: () => void;
  onTabChange: (tab: MainTab) => void;
  normalizedUnreadCount: number;
  availableTourCount: number;
  /** Client logo (messenger settings) and workspace name, for the home's top row. */
  logo?: { url?: string | null; name?: string | null };
  /** `showTeammateAvatars` of the messenger settings: shows the team on the home's top row. */
  showTeammateAvatars?: boolean;
  /** Teammates shown on the home's top row when `showTeammateAvatars` is on. */
  teammates?: AvatarStackProps["people"];
  children: ReactNode;
}

export function WidgetMainShell({
  title,
  showNewConversationAction,
  resolvedActiveTab,
  isTabVisible,
  onNewConversation,
  onCloseWidget,
  onTabChange,
  normalizedUnreadCount,
  availableTourCount,
  logo,
  showTeammateAvatars = false,
  teammates = [],
  children,
}: WidgetMainShellProps) {
  const t = useT();
  const tabs: Array<TabBarItem<MainTab>> = [
    { id: "home", label: t("tab.home.label"), title: t("tab.home.title"), icon: <Home /> },
    {
      id: "messages",
      label: t("tab.messages.label"),
      title: t("tab.messages.title"),
      icon: <MessageSquare />,
      count: normalizedUnreadCount,
    },
    { id: "help", label: t("tab.help.label"), title: t("tab.help.title"), icon: <HelpCircle /> },
    {
      id: "tours",
      label: t("tab.tours.label"),
      title: t("tab.tours.title"),
      icon: <Map />,
      count: availableTourCount,
    },
    {
      id: "tasks",
      label: t("tab.tasks.label"),
      title: t("tab.tasks.title"),
      icon: <CheckSquare />,
    },
    {
      id: "tickets",
      label: t("tab.tickets.label"),
      title: t("tab.tickets.title"),
      icon: <Ticket />,
    },
  ];

  const isHome = resolvedActiveTab === "home";

  return (
    <div className="answel-chat">
      {isHome ? (
        // The home has no title bar: client logo on the left, the team and close on the right
        <div className="answel-home-top">
          <ClientLogo logoUrl={logo?.url} name={logo?.name} />
          <div className="answel-home-top-actions">
            {showTeammateAvatars && <AvatarStack people={teammates} />}
            <IconButton
              className="answel-close"
              label={t("header.close")}
              icon={<X />}
              onClick={onCloseWidget}
            />
          </div>
        </div>
      ) : (
        <Header
          title={title}
          onClose={onCloseWidget}
          actions={
            showNewConversationAction && (
              <IconButton
                className="answel-new-conv"
                label={t("header.newConversation")}
                icon={<Plus />}
                onClick={() => {
                  void onNewConversation();
                }}
              />
            )
          }
        />
      )}

      <div className="answel-tab-content">{children}</div>

      <a
        className="answel-source-link"
        href={sourceCodeUrl(import.meta.env.VITE_ANSWEL_SOURCE_COMMIT)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("shell.sourceCode")}
      </a>

      <TabBar
        items={tabs.filter((tab) => isTabVisible(tab.id))}
        activeId={resolvedActiveTab}
        onChange={onTabChange}
      />
    </div>
  );
}
