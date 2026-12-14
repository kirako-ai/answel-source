import { useRef, type KeyboardEvent } from "react";
import type { Id } from "@answel/convex/dataModel";
import { SUPPORT_ATTACHMENT_ACCEPT, type StagedSupportAttachment } from "@answel/web-shared";
import { Book, Paperclip, Send, X } from "../../icons";
import { CsatPrompt } from "../../CsatPrompt";
import { useT, useTn, useWidgetLanguage } from "../../i18n";
import { formatAttachmentSize } from "../../utils/visitorFeedback";
import { formatExpectedReplyTime, getDisplayedOfflineMessage } from "../../utils/officeHours";
import type { ArticleSuggestion, ConversationViewProps, CsatEligibility } from "./types";

interface ConversationFooterProps {
  conversationId: ConversationViewProps["conversationId"];
  visitorId: ConversationViewProps["visitorId"];
  sessionToken: string | undefined;
  csatPromptVisible: boolean;
  shouldEvaluateCsat: boolean;
  onDismissCsatPrompt: () => void;
  onCsatSubmitted: () => void;
  isConversationResolved: boolean;
  automationSettings: ConversationViewProps["automationSettings"];
  csatEligibility: CsatEligibility | undefined;
  showEmailCapture: boolean;
  emailInput: string;
  onEmailInputChange: (value: string) => void;
  onEmailSubmit: () => void | Promise<void>;
  onEmailDismiss: () => void;
  officeHoursStatus: ConversationViewProps["officeHoursStatus"];
  expectedReplyTimeMinutes: number | undefined;
  commonIssueButtons: ConversationViewProps["commonIssueButtons"];
  hasMessages: boolean;
  onSelectArticle: (id: Id<"articles">) => void;
  onApplyConversationStarter: (starter: string) => void;
  showArticleSuggestions: boolean;
  articleSuggestions: ArticleSuggestion[];
  onSelectSuggestionArticle: (id: string) => void;
  inputValue: string;
  composerError?: string | null;
  pendingAttachments: StagedSupportAttachment<Id<"supportAttachments">>[];
  isUploadingAttachments: boolean;
  onInputChange: (value: string) => void;
  onInputKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  onSendMessage: () => void | Promise<void>;
  onUploadAttachments: (files: File[]) => void | Promise<void>;
  onRemovePendingAttachment: (attachmentId: Id<"supportAttachments">) => void;
}

export function ConversationFooter({
  conversationId,
  visitorId,
  sessionToken,
  csatPromptVisible,
  shouldEvaluateCsat,
  onDismissCsatPrompt,
  onCsatSubmitted,
  isConversationResolved,
  automationSettings,
  csatEligibility,
  showEmailCapture,
  emailInput,
  onEmailInputChange,
  onEmailSubmit,
  // onEmailDismiss,
  officeHoursStatus,
  expectedReplyTimeMinutes,
  commonIssueButtons,
  hasMessages,
  onSelectArticle,
  onApplyConversationStarter,
  showArticleSuggestions,
  articleSuggestions,
  onSelectSuggestionArticle,
  inputValue,
  composerError,
  pendingAttachments,
  isUploadingAttachments,
  onInputChange,
  onInputKeyDown,
  onSendMessage,
  onUploadAttachments,
  onRemovePendingAttachment,
}: ConversationFooterProps) {
  const t = useT();
  const tn = useTn();
  const language = useWidgetLanguage();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const canSendMessage = inputValue.trim().length > 0 || pendingAttachments.length > 0;

  return (
    <div className="answel-conversation-footer" data-testid="widget-conversation-footer">
      {csatPromptVisible && shouldEvaluateCsat && (
        <CsatPrompt
          conversationId={conversationId}
          visitorId={visitorId}
          sessionToken={sessionToken}
          onClose={onDismissCsatPrompt}
          onSubmitted={onCsatSubmitted}
        />
      )}

      {isConversationResolved ? (
        <div className="answel-conversation-status" data-testid="widget-conversation-status">
          <p className="answel-conversation-status-title">{t("conversation.resolved")}</p>
          {automationSettings?.askForRatingEnabled &&
            csatEligibility?.reason === "already_submitted" && (
              <p className="answel-conversation-status-body">
                {t("conversation.ratingAlreadyRecorded")}
              </p>
            )}
          {automationSettings?.askForRatingEnabled &&
            csatEligibility?.reason !== "already_submitted" &&
            !csatPromptVisible && (
              <p className="answel-conversation-status-body">
                {t("conversation.openNewFromMessages")}
              </p>
            )}
        </div>
      ) : (
        <>
          {showEmailCapture && (
            <div className="answel-email-capture">
              <p>{t("emailCapture.prompt")}</p>
              <div className="answel-email-input-row">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => onEmailInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void onEmailSubmit();
                    }
                  }}
                  placeholder={t("emailCapture.placeholder")}
                  className="answel-email-input"
                />
                <button
                  onClick={() => {
                    void onEmailSubmit();
                  }}
                  className="answel-email-submit"
                  type="button"
                >
                  {t("emailCapture.save")}
                </button>
              </div>
              {/* <button onClick={onEmailDismiss} className="answel-email-skip" type="button">
                Skip
              </button> */}
            </div>
          )}

          {automationSettings?.showReplyTimeEnabled && officeHoursStatus && (
            <div className="answel-reply-time">
              {officeHoursStatus.isOpen ? (
                expectedReplyTimeMinutes ? (
                  <span>{formatExpectedReplyTime(expectedReplyTimeMinutes, tn)}</span>
                ) : null
              ) : (
                <span>{getDisplayedOfflineMessage(officeHoursStatus.offlineMessage, t)}</span>
              )}
            </div>
          )}

          {commonIssueButtons && commonIssueButtons.length > 0 && !hasMessages && (
            <div className="answel-common-issues">
              <p className="answel-common-issues-label">{t("conversation.commonQuestions")}</p>
              <div className="answel-common-issues-grid">
                {commonIssueButtons.map((button) => (
                  <button
                    key={button._id}
                    className="answel-common-issue-btn"
                    onClick={() => {
                      if (button.action === "article" && button.articleId) {
                        onSelectArticle(button.articleId);
                      } else if (
                        button.action === "start_conversation" &&
                        button.conversationStarter
                      ) {
                        onApplyConversationStarter(button.conversationStarter);
                      }
                    }}
                    type="button"
                  >
                    {button.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showArticleSuggestions && articleSuggestions.length > 0 && (
            <div className="answel-article-suggestions">
              <p className="answel-suggestions-label">
                <Book /> {t("conversation.suggestedArticles")}
              </p>
              <div className="answel-suggestions-list">
                {articleSuggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    className="answel-suggestion-item"
                    onClick={() => {
                      onSelectSuggestionArticle(suggestion.id);
                    }}
                    type="button"
                  >
                    <span className="answel-suggestion-title">{suggestion.title}</span>
                    {/* <span className="answel-suggestion-snippet">{suggestion.snippet}</span> */}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="answel-input-container" data-testid="widget-chat-controls">
            {composerError && <div className="answel-ticket-error">{composerError}</div>}
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              accept={SUPPORT_ATTACHMENT_ACCEPT}
              className="answel-visually-hidden"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) {
                  void onUploadAttachments(files);
                }
                event.target.value = "";
              }}
            />
            {pendingAttachments.length > 0 && (
              <div className="answel-pending-attachments">
                {pendingAttachments.map((attachment) => (
                  <div key={attachment.attachmentId} className="answel-pending-attachment">
                    <span className="answel-pending-attachment-name">
                      <Paperclip />
                      {attachment.fileName}
                    </span>
                    <span className="answel-pending-attachment-size">
                      {formatAttachmentSize(attachment.size, language)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemovePendingAttachment(attachment.attachmentId)}
                      aria-label={t("attachments.remove", { fileName: attachment.fileName })}
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="answel-composer-row">
              <button
                type="button"
                className="answel-attach"
                onClick={() => attachmentInputRef.current?.click()}
                disabled={isUploadingAttachments}
                aria-label={t("attachments.attach")}
              >
                <Paperclip />
              </button>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => onInputChange(e.target.value)}
                onKeyDown={onInputKeyDown}
                placeholder={t("composer.placeholder")}
                className="answel-input"
                data-testid="widget-message-input"
                disabled={isUploadingAttachments}
              />
              <button
                onClick={() => {
                  void onSendMessage();
                }}
                className="answel-send"
                data-testid="widget-send-button"
                aria-label={t("composer.send")}
                type="button"
                disabled={!canSendMessage || isUploadingAttachments}
              >
                <Send />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
