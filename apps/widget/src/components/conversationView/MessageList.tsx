import type { ReactNode, RefObject } from "react";
import type { Id } from "@answel/convex/dataModel";
import { resolveArticleSourceId } from "@answel/web-shared";
import type { WidgetLanguage } from "@answel/types";
import { getDateLocale, useT, useWidgetLanguage } from "../../i18n";
import { formatAttachmentSize } from "../../utils/visitorFeedback";
import { ArrowRight, Paperclip, ThumbsUp, ThumbsDown } from "../../icons";
import { Badge, IconButton, classNames } from "../ui";
import {
  formatClockTime,
  formatDayLabel,
  isSameDay,
  resolveHumanAgentName,
  startsMessageGroup,
} from "./helpers";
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
  /** At the end of the thread: the status and rating of a resolved conversation. */
  children?: ReactNode;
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
  children,
}: ConversationMessageListProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const locale = getDateLocale(language);
  const dayLabels = { today: t("messages.today"), yesterday: t("time.yesterday") };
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

  const aiBadge = (
    <Badge variant="ai" className="answel-ai-badge">
      {t("messages.aiBadge")}
    </Badge>
  );

  return (
    <div
      className="answel-messages"
      data-testid="widget-message-list"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
    >
      {!messages || messages.length === 0 ? (
        <div className="answel-message-group answel-message-group-agent">
          {aiSettingsEnabled && <div className="answel-message-meta">{aiBadge}</div>}
          <div className="answel-message answel-message-agent answel-message-animated">
            {aiSettingsEnabled ? t("messages.aiGreeting") : t("messages.greeting")}
          </div>
        </div>
      ) : (
        messages.map((msg, index) => {
          const isVisitor = msg.senderType === "visitor";
          const showDay =
            index === 0 || !isSameDay(messages[index - 1]._creationTime, msg._creationTime);
          const startsGroup = startsMessageGroup(messages, index);
          const endsGroup =
            index === messages.length - 1 || startsMessageGroup(messages, index + 1);
          const time = formatClockTime(msg._creationTime, locale);
          const isAi = isAiMessage(msg);
          const isHumanAgent = (msg.senderType === "agent" || msg.senderType === "user") && !isAi;
          const humanAgentName = isHumanAgent
            ? resolveHumanAgentName(msg.senderName, t("messages.defaultAgentName"))
            : null;
          const aiData = isAi ? getAiResponseData(msg._id) : null;
          // A handoff message is not an answer of the AI: no sources, nothing to rate (#304)
          const aiAnswer = isAi && aiData && !aiData.handedOff ? aiData : null;
          const feedbackGiven = aiAnswer
            ? aiResponseFeedback[aiAnswer._id] || aiAnswer.feedback || null
            : null;

          return (
            <div key={msg._id} className="answel-message-wrapper">
              {showDay && (
                <div className="answel-day-separator answel-label">
                  {formatDayLabel(msg._creationTime, locale, dayLabels)}
                </div>
              )}
              <div
                className={classNames(
                  "answel-message-group",
                  isVisitor ? "answel-message-group-user" : "answel-message-group-agent"
                )}
              >
                {!isVisitor && startsGroup && (
                  <div className="answel-message-meta">
                    {isAi && aiBadge}
                    {isHumanAgent ? (
                      <span
                        className="answel-label answel-human-badge"
                        data-testid={`widget-human-agent-badge-${msg._id}`}
                      >
                        {humanAgentName} · {time}
                      </span>
                    ) : (
                      <span className="answel-label">{time}</span>
                    )}
                  </div>
                )}
                <div
                  className={classNames(
                    "answel-message",
                    isVisitor ? "answel-message-user" : "answel-message-agent",
                    isAi && "answel-message-ai",
                    "answel-message-animated"
                  )}
                  title={new Date(msg._creationTime).toLocaleString(locale)}
                >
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
                      {msg.attachments.map((attachment) =>
                        renderAttachmentRow(attachment, language)
                      )}
                    </div>
                  )}
                  {aiAnswer?.sources && aiAnswer.sources.length > 0 && (
                    <div className="answel-ai-sources">
                      <span className="answel-label">{t("messages.sources")}</span>
                      <ul className="answel-ai-source-list">
                        {aiAnswer.sources.map((source, sourceIndex) => {
                          const articleSourceId = resolveArticleSourceId(source);
                          return (
                            <li
                              key={`${aiAnswer._id}-${source.id}-${sourceIndex}`}
                              className="answel-ai-source-item"
                            >
                              {articleSourceId ? (
                                <button
                                  type="button"
                                  className="answel-ai-source-link"
                                  data-testid={`widget-ai-source-link-${aiAnswer._id}-${sourceIndex}`}
                                  onClick={() => onSelectArticle(articleSourceId as Id<"articles">)}
                                >
                                  <ArrowRight size={14} />
                                  {source.title}
                                </button>
                              ) : source.url && /^https:\/\//i.test(source.url) ? (
                                <a
                                  className="answel-ai-source-link"
                                  href={source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid={`widget-ai-source-url-${aiAnswer._id}-${sourceIndex}`}
                                >
                                  <ArrowRight size={14} />
                                  {source.title}
                                </a>
                              ) : (
                                <span
                                  className="answel-ai-source-text"
                                  data-testid={`widget-ai-source-text-${aiAnswer._id}-${sourceIndex}`}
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
                </div>
                {aiAnswer &&
                  (!feedbackGiven ? (
                    <div className="answel-ai-feedback answel-ai-feedback-buttons">
                      <span>{t("messages.wasThisHelpful")}</span>
                      <IconButton
                        className="answel-feedback-btn answel-feedback-helpful"
                        label={t("messages.helpful")}
                        icon={<ThumbsUp size={13} />}
                        onClick={() => {
                          void onAiFeedback(aiAnswer._id, "helpful");
                        }}
                      />
                      <IconButton
                        className="answel-feedback-btn answel-feedback-not-helpful"
                        label={t("messages.notHelpful")}
                        icon={<ThumbsDown size={13} />}
                        onClick={() => {
                          void onAiFeedback(aiAnswer._id, "not_helpful");
                        }}
                      />
                    </div>
                  ) : (
                    <div className="answel-ai-feedback answel-ai-feedback-given">
                      {feedbackGiven === "helpful"
                        ? t("messages.thanksForFeedback")
                        : t("messages.sorryHumanWillFollowUp")}
                    </div>
                  ))}
                {isVisitor && endsGroup && (
                  <span className="answel-label answel-message-time">{time}</span>
                )}
              </div>
            </div>
          );
        })
      )}
      {showWaitingForHumanSupport && (
        <div
          className="answel-status-divider answel-label"
          data-testid="widget-waiting-human-divider"
          role="status"
          aria-live="polite"
        >
          {t("messages.waitingForHuman")}
        </div>
      )}
      {isAiTyping && (
        <div className="answel-message-group answel-message-group-agent">
          <div
            className="answel-message answel-message-agent answel-typing"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="answel-visually-hidden">{t("messages.typing")}</span>
            <span className="answel-typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </div>
        </div>
      )}
      {children}
      <div ref={messagesEndRef} />
    </div>
  );
}
