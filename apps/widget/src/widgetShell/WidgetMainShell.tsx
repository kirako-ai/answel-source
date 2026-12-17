import type { ReactNode } from "react";
import { MessageSquare, Plus, HelpCircle, Map, CheckSquare, Ticket, Home } from "../icons";
import { Header, IconButton, TabBar, type TabBarItem } from "../components/ui";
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

  return (
    <div className="answel-chat">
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
