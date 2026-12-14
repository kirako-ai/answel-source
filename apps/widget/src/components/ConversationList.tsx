import type { Id } from "@answel/convex/dataModel";
import { MessageCircle } from "../icons";
import { formatTime } from "../utils/format";
import { getDisplayedMessageContent } from "../utils/welcomeMessage";
import { useT, useWidgetLanguage } from "../i18n";

interface Conversation {
  _id: Id<"conversations">;
  lastMessage?: { content: string; senderType: string } | null;
  unreadByVisitor?: number;
  lastMessageAt?: number;
  createdAt: number;
}

interface ConversationListProps {
  conversations: Conversation[] | undefined;
  onSelectConversation: (id: Id<"conversations">) => void;
  onNewConversation: () => void;
}

export function ConversationList({
  conversations,
  onSelectConversation,
  onNewConversation,
}: ConversationListProps) {
  const t = useT();
  const language = useWidgetLanguage();
  return (
    <div className="answel-conversation-list">
      {conversations?.map((conv) => {
        const unreadCount = conv.unreadByVisitor ?? 0;
        const hasUnread = unreadCount > 0;

        return (
          <button
            key={conv._id}
            className={`answel-conversation-item ${hasUnread ? "answel-conversation-item-unread" : ""}`}
            onClick={() => onSelectConversation(conv._id)}
          >
            <div className="answel-conversation-icon">
              <MessageCircle />
            </div>
            <div className="answel-conversation-preview">
              <span
                className={`answel-conversation-message ${hasUnread ? "answel-conversation-message-unread" : ""}`}
              >
                {(conv.lastMessage && getDisplayedMessageContent(conv.lastMessage, t)) ||
                  t("conversations.noMessagesYet")}
              </span>
              <div className="answel-conversation-meta">
                {hasUnread && (
                  <span className="answel-unread-count">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
                <span className="answel-conversation-time">
                  {formatTime(conv.lastMessageAt ?? conv.createdAt, language)}
                </span>
              </div>
            </div>
          </button>
        );
      })}
      {(!conversations || conversations.length === 0) && (
        <div className="answel-empty-list">
          <div className="answel-empty-icon">
            <MessageCircle />
          </div>
          <h3>{t("conversations.emptyTitle")}</h3>
          <p>{t("conversations.emptyBody")}</p>
          <button onClick={onNewConversation} className="answel-start-conv">
            {t("conversations.start")}
          </button>
        </div>
      )}
    </div>
  );
}
