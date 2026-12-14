import type { ReactNode } from "react";
import { MessageCircle, X, Plus, Search, Map, CheckSquare, Ticket, Home } from "../icons";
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
  return (
    <div className="answel-chat">
      <div className="answel-header">
        <span>{title}</span>
        <div className="answel-header-actions">
          {showNewConversationAction && (
            <button
              onClick={() => {
                void onNewConversation();
              }}
              className="answel-new-conv"
              title={t("header.newConversation")}
              aria-label={t("header.newConversation")}
            >
              <Plus />
            </button>
          )}
          <button onClick={onCloseWidget} className="answel-close" aria-label={t("header.close")}>
            <X />
          </button>
        </div>
      </div>

      <div className="answel-tab-content">{children}</div>

      <a
        className="answel-source-link"
        href={sourceCodeUrl(import.meta.env.VITE_ANSWEL_SOURCE_COMMIT)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("shell.sourceCode")}
      </a>

      <div className="answel-bottom-nav">
        {isTabVisible("home") && (
          <button
            onClick={() => onTabChange("home")}
            className={`answel-nav-item ${resolvedActiveTab === "home" ? "answel-nav-item-active" : ""}`}
            title={t("tab.home.title")}
          >
            <Home />
            <span>{t("tab.home.label")}</span>
          </button>
        )}

        {isTabVisible("messages") && (
          <button
            onClick={() => onTabChange("messages")}
            className={`answel-nav-item ${resolvedActiveTab === "messages" ? "answel-nav-item-active" : ""}`}
            title={t("tab.messages.title")}
          >
            <MessageCircle />
            <span>{t("tab.messages.label")}</span>
            {normalizedUnreadCount > 0 && (
              <span className="answel-nav-badge answel-nav-badge-alert">
                {normalizedUnreadCount > 99 ? "99+" : normalizedUnreadCount}
              </span>
            )}
          </button>
        )}

        {isTabVisible("help") && (
          <button
            onClick={() => onTabChange("help")}
            className={`answel-nav-item ${resolvedActiveTab === "help" ? "answel-nav-item-active" : ""}`}
            title={t("tab.help.title")}
          >
            <Search />
            <span>{t("tab.help.label")}</span>
          </button>
        )}

        {isTabVisible("tours") && (
          <button
            onClick={() => onTabChange("tours")}
            className={`answel-nav-item ${resolvedActiveTab === "tours" ? "answel-nav-item-active" : ""}`}
            title={t("tab.tours.title")}
          >
            <Map />
            <span>{t("tab.tours.label")}</span>
            {availableTourCount > 0 && (
              <span className="answel-nav-badge">{availableTourCount}</span>
            )}
          </button>
        )}

        {isTabVisible("tasks") && (
          <button
            onClick={() => onTabChange("tasks")}
            className={`answel-nav-item ${resolvedActiveTab === "tasks" ? "answel-nav-item-active" : ""}`}
            title={t("tab.tasks.title")}
          >
            <CheckSquare />
            <span>{t("tab.tasks.label")}</span>
          </button>
        )}

        {isTabVisible("tickets") && (
          <button
            onClick={() => onTabChange("tickets")}
            className={`answel-nav-item ${resolvedActiveTab === "tickets" ? "answel-nav-item-active" : ""}`}
            title={t("tab.tickets.title")}
          >
            <Ticket />
            <span>{t("tab.tickets.label")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
