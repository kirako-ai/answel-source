import type { Id } from "@answel/convex/dataModel";
import { MessageCircle } from "../icons";
import { formatTime } from "../utils/format";
import { getDisplayedMessageContent } from "../utils/welcomeMessage";
import { useT, useWidgetLanguage } from "../i18n";
import { Avatar, Button, Card, ClientLogo, Row, classNames } from "./ui";

interface Conversation {
  _id: Id<"conversations">;
  lastMessage?: { content: string; senderType: string } | null;
  unreadByVisitor?: number;
  lastMessageAt?: number;
  createdAt: number;
}

interface ConversationListProps {
  conversations: Conversation[] | undefined;
  /** Client logo (`logo` of the messenger settings): the team's face on each conversation. */
  logo?: string | null;
  onSelectConversation: (id: Id<"conversations">) => void;
  onNewConversation: () => void;
}

export function ConversationList({
  conversations,
  logo,
  onSelectConversation,
  onNewConversation,
}: ConversationListProps) {
  const t = useT();
  const language = useWidgetLanguage();

  if (!conversations || conversations.length === 0) {
    return (
      <div className="answel-conversation-list">
        <div className="answel-empty-list">
          <div className="answel-empty-icon">
            <MessageCircle />
          </div>
          <h3>{t("conversations.emptyTitle")}</h3>
          <p>{t("conversations.emptyBody")}</p>
          <Button onClick={onNewConversation} className="answel-start-conv">
            {t("conversations.start")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="answel-conversation-list">
      <Card>
        {conversations.map((conv) => {
          const unreadCount = conv.unreadByVisitor ?? 0;
          const hasUnread = unreadCount > 0;
          const text = conv.lastMessage && getDisplayedMessageContent(conv.lastMessage, t);
          const preview = !text
            ? t("conversations.noMessagesYet")
            : conv.lastMessage?.senderType === "visitor"
              ? t("conversations.fromYou", { message: text })
              : text;

          return (
            <Row
              key={conv._id}
              className={classNames(
                "answel-conversation-item",
                hasUnread && "answel-conversation-item-unread"
              )}
              onClick={() => onSelectConversation(conv._id)}
              leading={
                logo ? (
                  <ClientLogo logoUrl={logo} />
                ) : (
                  <Avatar size="lg" className="answel-conversation-avatar" />
                )
              }
              title={<span className="answel-conversation-message">{preview}</span>}
              trailing={
                <span className="answel-conversation-meta">
                  <span className="answel-label answel-conversation-time">
                    {formatTime(conv.lastMessageAt ?? conv.createdAt, language)}
                  </span>
                  {hasUnread && (
                    <span className="answel-unread-count">
                      <span aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>
                      <span className="answel-visually-hidden">
                        {t("conversations.unread", { count: unreadCount })}
                      </span>
                    </span>
                  )}
                </span>
              }
            />
          );
        })}
      </Card>
    </div>
  );
}
