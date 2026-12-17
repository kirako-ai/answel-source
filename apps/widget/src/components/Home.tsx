import { useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  getDefaultHomeConfig,
  type HomeCard,
  type NormalizedHomeConfig,
  type PublicMessengerSettings,
} from "@answel/types";
import { Search, ArrowRight, FileText, MessageSquare } from "../icons";
import { useWidgetQuery, widgetQueryRef } from "../lib/convex/hooks";
import { useT, useTn, useWidgetLanguage } from "../i18n";
import { useRecordArticleSearch } from "../hooks/convex/useArticleStatsConvex";
import { getDisplayedMessageContent, getDisplayedWelcomeMessage } from "../utils/welcomeMessage";
import { formatTime } from "../utils/format";
import { formatExpectedReplyTime } from "../utils/officeHours";
import { Button, Card, Row, TextField, classNames, type HeaderStatus } from "./ui";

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

const RECENT_CONVERSATION_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

interface HomeProps {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors"> | null;
  sessionToken: string | null;
  isIdentified: boolean;
  settings: Pick<PublicMessengerSettings, "welcomeMessage" | "teamIntroduction">;
  /**
   * Office hours, when the customer shows the reply time: the "send us a message" card says how
   * fast the team replies, or that it is offline.
   */
  replyTime?: { isOpen: boolean; expectedReplyTimeMinutes?: number | null } | null;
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
  replyTime,
  conversations,
  onStartConversation,
  onSelectConversation,
  onSelectArticle,
  onSearch,
}: HomeProps) {
  const t = useT();
  const tn = useTn();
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

  let replyStatus: HeaderStatus | null = null;
  if (replyTime && !replyTime.isOpen) {
    replyStatus = { text: t("officeHours.offline"), tone: "offline" };
  } else if (replyTime?.expectedReplyTimeMinutes) {
    replyStatus = { text: formatExpectedReplyTime(replyTime.expectedReplyTimeMinutes, tn) };
  }

  const recentConversations = conversations
    ?.filter((c) => (c.lastMessageAt || c.updatedAt) > Date.now() - RECENT_CONVERSATION_WINDOW_MS)
    .slice(0, 3);

  const renderArticleRow = (article: Article, className: string) => (
    <Row
      key={article._id}
      className={className}
      leading={<FileText className="answel-home-row-icon" size={16} />}
      title={article.title}
      chevron
      onClick={() => onSelectArticle(article._id)}
    />
  );

  const renderFeaturedRows = () =>
    featuredArticles && featuredArticles.length > 0 ? (
      featuredArticles
        .slice(0, 5)
        .map((article) => renderArticleRow(article, "answel-home-article-item"))
    ) : (
      <p className="answel-home-empty-text">{t("home.noArticles")}</p>
    );

  // The search field, with the popular articles under it when that card comes right after
  const renderSearchCard = (card: HomeCard, withFeatured: boolean) => {
    const isSearching = searchQuery.length >= 2;
    return (
      <Card key={card.id} className="answel-home-search">
        <div className="answel-home-search-field">
          <TextField
            icon={<Search size={16} />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t("search.placeholder")}
            aria-label={t("search.placeholder")}
            className="answel-home-search-input"
          />
        </div>
        {isSearching && searchResults && searchResults.length > 0
          ? searchResults
              .slice(0, 5)
              .map((article) => renderArticleRow(article, "answel-home-search-result"))
          : !isSearching &&
            withFeatured &&
            featuredArticles &&
            featuredArticles.length > 0 &&
            renderFeaturedRows()}
      </Card>
    );
  };

  const renderCard = (card: HomeCard, index: number, cards: HomeCard[]) => {
    switch (card.type) {
      case "welcome":
        return (
          <h2 key={card.id} className="answel-home-greeting">
            <span className="answel-home-welcome-text">
              {getDisplayedWelcomeMessage(settings.welcomeMessage, t)}
            </span>
            {settings.teamIntroduction && (
              <span className="answel-home-team-intro">{settings.teamIntroduction}</span>
            )}
          </h2>
        );

      case "search":
        return renderSearchCard(card, cards[index + 1]?.type === "featuredArticles");

      case "conversations":
        if (!recentConversations || recentConversations.length === 0) {
          return null;
        }
        return (
          <section key={card.id} className="answel-home-section">
            <h3 className="answel-label">{t("home.recentConversations")}</h3>
            <Card className="answel-home-conversations">
              {recentConversations.map((conv) => {
                const unreadCount = conv.unreadByVisitor ?? 0;
                const hasUnread = unreadCount > 0;
                return (
                  <Row
                    key={conv._id}
                    className={classNames(
                      "answel-home-conversation-item",
                      hasUnread && "answel-home-conversation-item-unread"
                    )}
                    leading={<MessageSquare className="answel-home-row-icon" size={16} />}
                    title={
                      (conv.lastMessage && getDisplayedMessageContent(conv.lastMessage, t)) ||
                      t("conversations.noMessagesYet")
                    }
                    trailing={
                      hasUnread ? (
                        <span className="answel-home-unread-badge">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      ) : (
                        <span className="answel-label">
                          {formatTime(conv.lastMessageAt || conv.updatedAt, language)}
                        </span>
                      )
                    }
                    onClick={() => onSelectConversation(conv._id)}
                  />
                );
              })}
            </Card>
          </section>
        );

      case "startConversation":
        return (
          <Card key={card.id} padded className="answel-home-start">
            <p className="answel-home-start-title">{t("home.sendMessage")}</p>
            {replyStatus && (
              <p className="answel-home-reply-time">
                <span
                  className={classNames(
                    "answel-status-dot",
                    replyStatus.tone === "offline" && "answel-status-dot-offline"
                  )}
                  aria-hidden="true"
                />
                {replyStatus.text}
              </p>
            )}
            <Button
              block
              className="answel-home-start-button"
              trailingIcon={<ArrowRight size={16} />}
              onClick={onStartConversation}
            >
              {t("home.newConversation")}
            </Button>
          </Card>
        );

      case "featuredArticles":
        // Already shown inside the search card right before it
        if (cards[index - 1]?.type === "search") {
          return null;
        }
        return (
          <section key={card.id} className="answel-home-section">
            <h3 className="answel-label">{t("home.popularArticles")}</h3>
            <Card className="answel-home-articles">{renderFeaturedRows()}</Card>
          </section>
        );

      // "announcements" has no content behind it yet: nothing to show
      default:
        return null;
    }
  };

  const visibleCards = homeConfig.cards.filter((card) => card.type !== "announcements");
  const cards = visibleCards.length > 0 ? visibleCards : [DEFAULT_SEND_MESSAGE_CARD];

  return <div className="answel-home">{cards.map(renderCard)}</div>;
}

export function useHomeConfig(workspaceId: Id<"workspaces"> | undefined, isIdentified: boolean) {
  const homeConfig = useWidgetQuery(
    publicHomeConfigQueryRef,
    workspaceId ? { workspaceId, isIdentified } : "skip"
  ) as NormalizedHomeConfig | undefined;

  return homeConfig ?? getDefaultHomeConfig();
}
