import type { RefObject } from "react";
import type { Id } from "@answel/convex/dataModel";
import { resolveArticleSourceId } from "@answel/web-shared";
import type { WidgetLanguage } from "@answel/types";
import { getDateLocale, useT, useWidgetLanguage } from "../../i18n";
import { formatAttachmentSize } from "../../utils/visitorFeedback";
import { Bot, Paperclip, ThumbsUp, ThumbsDown, User } from "../../icons";
import { formatTime } from "../../utils/format";
import { resolveHumanAgentName } from "./helpers";
import type { AiFeedback, AiResponseData, ConversationMessage } from "./types";

interface ConversationMessageListProps {
  messages: ConversationMessage[] | undefined;
  aiSettingsEnabled: boolean;
  isAiMessage: (message: ConversationMessage) => boolean;
  getAiResponseData: (messageId: string) => AiResponseData | undefined;
  aiResponseFeedback: Record<string, AiFeedback>;
  onAiFeedback: (responseId: string, feedback: AiFeedback) => void | Promise<void>;
  onSelectArticle: (id: Id<"articles">) => void;
  showWaitingForHumanSupport: boolean;
  isAiTyping: boolean;
  renderedMessages: Map<string, string>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
}

function renderAttachmentRow(
  attachment: NonNullable<ConversationMessage["attachments"]>[number],
  language: WidgetLanguage
) {
  const content = (
    <>
      <span className="answel-message-attachment-name">
        <Paperclip />
        {attachment.fileName}
      </span>
      <span className="answel-message-attachment-size">
        {formatAttachmentSize(attachment.size, language)}
      </span>
    </>
  );

  if (attachment.url) {
    return (
      <a
        key={attachment._id}
        href={attachment.url}
        target="_blank"
        rel="noreferrer"
        className="answel-message-attachment"
      >
        {content}
      </a>
    );
  }

  return (
    <div
      key={attachment._id}
      aria-disabled="true"
      className="answel-message-attachment answel-message-attachment-disabled"
    >
      {content}
    </div>
  );
}

export function ConversationMessageList({
  messages,
  aiSettingsEnabled,
  isAiMessage,
  getAiResponseData,
  aiResponseFeedback,
  onAiFeedback,
  onSelectArticle,
  showWaitingForHumanSupport,
  isAiTyping,
  renderedMessages,
  messagesEndRef,
}: ConversationMessageListProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const handleMessageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!target) {
      return;
    }
    const element = target instanceof Element ? target : (target as Text).parentElement;
    if (!element) {
      return;
    }
    const articleLink = element.closest("[data-article-id]");
    if (articleLink) {
      event.preventDefault();
      event.stopPropagation();
      const articleId = articleLink.getAttribute("data-article-id");
      if (articleId) {
        onSelectArticle(articleId as Id<"articles">);
      }
    }
  };

  return (
    <div className="answel-messages" data-testid="widget-message-list">
      {!messages || messages.length === 0 ? (
        <div className="answel-message answel-message-agent answel-message-animated">
          {aiSettingsEnabled ? (
            <>
              <span className="answel-ai-badge">
                <Bot /> {t("messages.aiBadge")}
              </span>
              {t("messages.aiGreeting")}
            </>
          ) : (
            t("messages.greeting")
          )}
        </div>
      ) : (
        messages.map((msg, index) => {
          const showTimestamp =
            index === 0 ||
            (messages[index - 1] &&
              msg._creationTime - messages[index - 1]._creationTime > 5 * 60 * 1000);
          const isAi = isAiMessage(msg);
          const isHumanAgent = (msg.senderType === "agent" || msg.senderType === "user") && !isAi;
          const humanAgentName = isHumanAgent
            ? resolveHumanAgentName(msg.senderName, t("messages.defaultAgentName"))
            : null;
          const aiData = isAi ? getAiResponseData(msg._id) : null;
          const feedbackGiven = aiData
            ? aiResponseFeedback[aiData._id] || aiData.feedback || null
            : null;

          return (
            <div key={msg._id} className="answel-message-wrapper">
              {showTimestamp && (
                <div className="answel-message-timestamp">
                  {formatTime(msg._creationTime, language)}
                </div>
              )}
              <div
                className={`answel-message answel-message-${
                  msg.senderType === "visitor" ? "user" : "agent"
                } ${isAi ? "answel-message-ai" : ""} answel-message-animated`}
                title={new Date(msg._creationTime).toLocaleString(getDateLocale(language))}
              >
                {isAi && (
                  <span className="answel-ai-badge">
                    <Bot /> {t("messages.aiBadge")}
                  </span>
                )}
                {isHumanAgent && (
                  <span
                    className="answel-human-badge"
                    data-testid={`widget-human-agent-badge-${msg._id}`}
                  >
                    <User /> {humanAgentName}
                  </span>
                )}
                {msg.content.trim().length > 0 && (
                  <div
                    className="answel-message-content"
                    dangerouslySetInnerHTML={{
                      __html: renderedMessages.get(msg._id) ?? "",
                    }}
                    onClick={handleMessageClick}
                  />
                )}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="answel-message-attachments">
                    {msg.attachments.map((attachment) => renderAttachmentRow(attachment, language))}
                  </div>
                )}
                {/* A handoff message is not an answer of the AI: no sources, nothing to rate (#304) */}
                {isAi && aiData && !aiData.handedOff && (
                  <div className="answel-ai-feedback">
                    {aiData.sources && aiData.sources.length > 0 && (
                      <div className="answel-ai-sources">
                        <span>{t("messages.sources")}</span>
                        <ul className="answel-ai-source-list">
                          {aiData.sources.map((source, sourceIndex) => {
                            const articleSourceId = resolveArticleSourceId(source);
                            return (
                              <li
                                key={`${aiData._id}-${source.id}-${sourceIndex}`}
                                className="answel-ai-source-item"
                              >
                                {articleSourceId ? (
                                  <button
                                    type="button"
                                    className="answel-ai-source-link"
                                    data-testid={`widget-ai-source-link-${aiData._id}-${sourceIndex}`}
                                    onClick={() =>
                                      onSelectArticle(articleSourceId as Id<"articles">)
                                    }
                                  >
                                    {source.title}
                                  </button>
                                ) : source.url && /^https:\/\//i.test(source.url) ? (
                                  <a
                                    className="answel-ai-source-link"
                                    href={source.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-testid={`widget-ai-source-url-${aiData._id}-${sourceIndex}`}
                                  >
                                    {source.title}
                                  </a>
                                ) : (
                                  <span
                                    className="answel-ai-source-text"
                                    data-testid={`widget-ai-source-text-${aiData._id}-${sourceIndex}`}
                                  >
                                    {source.title}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {!feedbackGiven ? (
                      <div className="answel-ai-feedback-buttons">
                        <span>{t("messages.wasThisHelpful")}</span>
                        <button
                          onClick={() => {
                            void onAiFeedback(aiData._id, "helpful");
                          }}
                          className="answel-feedback-btn answel-feedback-helpful"
                          title={t("messages.helpful")}
                          aria-label={t("messages.helpful")}
                          type="button"
                        >
                          <ThumbsUp />
                        </button>
                        <button
                          onClick={() => {
                            void onAiFeedback(aiData._id, "not_helpful");
                          }}
                          className="answel-feedback-btn answel-feedback-not-helpful"
                          title={t("messages.notHelpful")}
                          aria-label={t("messages.notHelpful")}
                          type="button"
                        >
                          <ThumbsDown />
                        </button>
                      </div>
                    ) : (
                      <div className="answel-ai-feedback-given">
                        {feedbackGiven === "helpful"
                          ? t("messages.thanksForFeedback")
                          : t("messages.sorryHumanWillFollowUp")}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })
      )}
      {showWaitingForHumanSupport && (
        <div className="answel-status-divider" data-testid="widget-waiting-human-divider">
          {t("messages.waitingForHuman")}
        </div>
      )}
      {isAiTyping && (
        <div className="answel-message answel-message-agent answel-message-ai answel-typing">
          <span className="answel-ai-badge">
            <Bot /> {t("messages.aiBadge")}
          </span>
          <span className="answel-typing-dots">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </div>
      )}
      <div className="answel-typing-indicator-area" />
      <div ref={messagesEndRef} />
    </div>
  );
}
