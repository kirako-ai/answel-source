import { useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  getDefaultHomeConfig,
  type HomeCard,
  type NormalizedHomeConfig,
  type PublicMessengerSettings,
} from "@answel/types";
import { Search, MessageCircle, ChevronRight, FileText, Bell, Send } from "../icons";
import { useWidgetQuery, widgetQueryRef } from "../lib/convex/hooks";
import { useT, useWidgetLanguage } from "../i18n";
import { useRecordArticleSearch } from "../hooks/convex/useArticleStatsConvex";
import { getDisplayedMessageContent, getDisplayedWelcomeMessage } from "../utils/welcomeMessage";
import { readableTextOnColor } from "../utils/themeColors";

interface Conversation {
  _id: Id<"conversations">;
  updatedAt: number;
  lastMessageAt?: number;
  unreadByVisitor?: number;
  lastMessage?: {
    content: string;
    senderType: string;
  } | null;
}

interface Article {
  _id: Id<"articles">;
  title: string;
  slug: string;
}

const publicHomeConfigQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces">; isIdentified: boolean },
  NormalizedHomeConfig
>("messengerSettings:getPublicHomeConfig");

// Articles come in the widget's language when translated (#189)
type VisitorArticlesArgs = {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors">;
  sessionToken: string;
  language: string;
};

const visitorArticlesListQueryRef = widgetQueryRef<VisitorArticlesArgs, Article[]>(
  "articles:listForVisitor"
);

const visitorArticlesSearchQueryRef = widgetQueryRef<
  VisitorArticlesArgs & { query: string },
  Article[]
>("articles:searchForVisitor");

// Shown when no card is visible to this visitor, so the home is never empty
// and the visitor can always write (#89).
const DEFAULT_SEND_MESSAGE_CARD: HomeCard = {
  id: "default-send-message",
  type: "startConversation",
  visibleTo: "all",
};

interface HomeProps {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors"> | null;
  sessionToken: string | null;
  isIdentified: boolean;
  settings: Pick<
    PublicMessengerSettings,
    "primaryColor" | "backgroundColor" | "logo" | "welcomeMessage" | "teamIntroduction"
  >;
  conversations: Conversation[] | undefined;
  onStartConversation: () => void;
  onSelectConversation: (id: Id<"conversations">) => void;
  onSelectArticle: (id: Id<"articles">) => void;
  onSearch: (query: string) => void;
}

export function Home({
  workspaceId,
  visitorId,
  sessionToken,
  isIdentified,
  settings,
  conversations,
  onStartConversation,
  onSelectConversation,
  onSelectArticle,
  onSearch,
}: HomeProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const [searchQuery, setSearchQuery] = useState("");

  const homeConfig =
    (useWidgetQuery(publicHomeConfigQueryRef, {
      workspaceId,
      isIdentified,
    }) as NormalizedHomeConfig | undefined) ?? getDefaultHomeConfig();

  const featuredArticles = useWidgetQuery(
    visitorArticlesListQueryRef,
    visitorId && sessionToken ? { workspaceId, visitorId, sessionToken, language } : "skip"
  ) as Article[] | undefined;

  const searchResults = useWidgetQuery(
    visitorArticlesSearchQueryRef,
    visitorId && sessionToken && searchQuery.length >= 2
      ? { workspaceId, visitorId, sessionToken, query: searchQuery, language }
      : "skip"
  ) as Article[] | undefined;
  useRecordArticleSearch(workspaceId, visitorId, sessionToken, searchQuery, searchResults?.length);

  if (!homeConfig.enabled) {
    return null;
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && searchQuery.trim()) {
      onSearch(searchQuery);
    }
  };

  const recentConversations = conversations
    ?.filter((c) => {
      const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
      return (c.lastMessageAt || c.updatedAt) > threeDaysAgo;
    })
    .slice(0, 3);

  const renderCard = (card: HomeCard) => {
    switch (card.type) {
      case "welcome":
        return (
          <div key={card.id} className="answel-home-card answel-home-welcome">
            <div
              className="answel-home-welcome-header"
              style={{
                backgroundColor: settings.backgroundColor,
                color: readableTextOnColor(settings.backgroundColor),
              }}
            >
              {settings.logo && <img src={settings.logo} alt="" className="answel-home-logo" />}
              <div className="answel-home-greeting">
                <p className="answel-home-welcome-text">
                  {getDisplayedWelcomeMessage(settings.welcomeMessage, t)}
                </p>
                {settings.teamIntroduction && (
                  <p className="answel-home-team-intro">{settings.teamIntroduction}</p>
                )}
              </div>
            </div>
          </div>
        );

      case "search":
        return (
          <div key={card.id} className="answel-home-card answel-home-search">
            <div className="answel-home-search-input-wrapper">
              <Search />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={t("search.placeholder")}
                className="answel-home-search-input"
              />
            </div>
            {searchQuery.length >= 2 && searchResults && searchResults.length > 0 && (
              <div className="answel-home-search-results">
                {searchResults.slice(0, 5).map((article) => (
                  <button
                    key={article._id}
                    onClick={() => onSelectArticle(article._id)}
                    className="answel-home-search-result"
                  >
                    <FileText />
                    <span>{article.title}</span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
          </div>
        );

      case "conversations":
        return (
          <div key={card.id} className="answel-home-card answel-home-conversations">
            <h3 className="answel-home-card-title">
              <MessageCircle />
              {t("home.recentConversations")}
            </h3>
            {recentConversations && recentConversations.length > 0 ? (
              <div className="answel-home-conversations-list">
                {recentConversations.map((conv) => {
                  const unreadCount = conv.unreadByVisitor ?? 0;
                  const hasUnread = unreadCount > 0;

                  return (
                    <button
                      key={conv._id}
                      onClick={() => onSelectConversation(conv._id)}
                      className={`answel-home-conversation-item ${hasUnread ? "answel-home-conversation-item-unread" : ""}`}
                    >
                      <div className="answel-home-conversation-preview">
                        <span
                          className={`answel-home-conversation-text ${hasUnread ? "answel-home-conversation-text-unread" : ""}`}
                        >
                          {(conv.lastMessage && getDisplayedMessageContent(conv.lastMessage, t)) ||
                            t("conversations.noMessagesYet")}
                        </span>
                        {hasUnread && (
                          <span className="answel-home-unread-badge">
                            {unreadCount > 99 ? "99+" : unreadCount}
                          </span>
                        )}
                      </div>
                      <ChevronRight />
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="answel-home-empty-text">{t("home.noRecentConversations")}</p>
            )}
          </div>
        );

      case "startConversation":
        return (
          <div key={card.id} className="answel-home-card answel-home-start">
            <button
              onClick={onStartConversation}
              className="answel-home-start-button"
              style={{
                backgroundColor: settings.primaryColor,
                color: readableTextOnColor(settings.primaryColor),
              }}
            >
              <Send />
              <span>{t("home.sendMessage")}</span>
            </button>
          </div>
        );

      case "featuredArticles":
        return (
          <div key={card.id} className="answel-home-card answel-home-articles">
            <h3 className="answel-home-card-title">
              <FileText />
              {t("home.popularArticles")}
            </h3>
            {featuredArticles && featuredArticles.length > 0 ? (
              <div className="answel-home-articles-list">
                {featuredArticles.slice(0, 5).map((article) => (
                  <button
                    key={article._id}
                    onClick={() => onSelectArticle(article._id)}
                    className="answel-home-article-item"
                  >
                    <span>{article.title}</span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            ) : (
              <p className="answel-home-empty-text">{t("home.noArticles")}</p>
            )}
          </div>
        );

      case "announcements":
        return (
          <div key={card.id} className="answel-home-card answel-home-announcements">
            <h3 className="answel-home-card-title">
              <Bell />
              {t("home.announcements")}
            </h3>
            <p className="answel-home-empty-text">{t("home.noAnnouncements")}</p>
          </div>
        );

      default:
        return null;
    }
  };

  const cards = homeConfig.cards.length > 0 ? homeConfig.cards : [DEFAULT_SEND_MESSAGE_CARD];

  return <div className="answel-home">{cards.map(renderCard)}</div>;
}

export function useHomeConfig(workspaceId: Id<"workspaces"> | undefined, isIdentified: boolean) {
  const homeConfig = useWidgetQuery(
    publicHomeConfigQueryRef,
    workspaceId ? { workspaceId, isIdentified } : "skip"
  ) as NormalizedHomeConfig | undefined;

  return homeConfig ?? getDefaultHomeConfig();
}
