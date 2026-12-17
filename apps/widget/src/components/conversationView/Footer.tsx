import { useRef, type KeyboardEvent } from "react";
import type { Id } from "@answel/convex/dataModel";
import { SUPPORT_ATTACHMENT_ACCEPT, type StagedSupportAttachment } from "@answel/web-shared";
import { ArrowUp, FileText, Paperclip, X } from "../../icons";
import { Button, Card, IconButton, Row, Textarea, TextField } from "../ui";
import { useT, useWidgetLanguage } from "../../i18n";
import { formatAttachmentSize } from "../../utils/visitorFeedback";
import { getDisplayedOfflineMessage } from "../../utils/officeHours";
import type { ArticleSuggestion, ConversationViewProps } from "./types";

interface ConversationFooterProps {
  isConversationResolved: boolean;
  automationSettings: ConversationViewProps["automationSettings"];
  showEmailCapture: boolean;
  emailInput: string;
  onEmailInputChange: (value: string) => void;
  onEmailSubmit: () => void | Promise<void>;
  onEmailDismiss: () => void;
  officeHoursStatus: ConversationViewProps["officeHoursStatus"];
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
  onInputKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSendMessage: () => void | Promise<void>;
  onUploadAttachments: (files: File[]) => void | Promise<void>;
  onRemovePendingAttachment: (attachmentId: Id<"supportAttachments">) => void;
  /** Shows a "New conversation" button under a resolved conversation. */
  onNewConversation?: () => void | Promise<void>;
}

export function ConversationFooter({
  isConversationResolved,
  automationSettings,
  showEmailCapture,
  emailInput,
  onEmailInputChange,
  onEmailSubmit,
  // onEmailDismiss,
  officeHoursStatus,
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
  onNewConversation,
}: ConversationFooterProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const canSendMessage = inputValue.trim().length > 0 || pendingAttachments.length > 0;

  // The status and the rating sit at the end of the thread (ConversationResolvedStatus)
  if (isConversationResolved) {
    return onNewConversation ? (
      <div
        className="answel-conversation-footer answel-conversation-footer-resolved"
        data-testid="widget-conversation-footer"
      >
        <Button
          variant="outline"
          block
          className="answel-conversation-new"
          onClick={() => {
            void onNewConversation();
          }}
        >
          {t("header.newConversation")}
        </Button>
      </div>
    ) : null;
  }

  const isOffline = Boolean(
    automationSettings?.showReplyTimeEnabled && officeHoursStatus && !officeHoursStatus.isOpen
  );

  return (
    <div className="answel-conversation-footer" data-testid="widget-conversation-footer">
      <div className="answel-conversation-footer-extras">
        {showEmailCapture && (
          <div className="answel-email-capture">
            <p className="answel-email-capture-prompt">{t("emailCapture.prompt")}</p>
            <div className="answel-email-input-row">
              <TextField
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
                aria-label={t("emailCapture.placeholder")}
                autoComplete="email"
                fieldClassName="answel-email-field"
                className="answel-email-input"
              />
              <Button
                className="answel-email-submit"
                onClick={() => {
                  void onEmailSubmit();
                }}
              >
                {t("emailCapture.save")}
              </Button>
            </div>
          </div>
        )}

        {/* The offline notice, which the customer writes and can be long, only here: not in the header */}
        {isOffline && officeHoursStatus && (
          <div className="answel-reply-time" role="status" aria-live="polite">
            <span className="answel-status-dot answel-status-dot-offline" aria-hidden="true" />
            <span>{getDisplayedOfflineMessage(officeHoursStatus.offlineMessage, t)}</span>
          </div>
        )}

        {commonIssueButtons && commonIssueButtons.length > 0 && !hasMessages && (
          <div className="answel-common-issues">
            <p className="answel-common-issues-label answel-label">
              {t("conversation.commonQuestions")}
            </p>
            <div className="answel-common-issues-grid">
              {commonIssueButtons.map((button) => (
                <Button
                  key={button._id}
                  variant="outline"
                  size="sm"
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
                >
                  {button.label}
                </Button>
              ))}
            </div>
          </div>
        )}

        {showArticleSuggestions && articleSuggestions.length > 0 && (
          <div className="answel-article-suggestions">
            <p className="answel-suggestions-label answel-label">
              {t("conversation.suggestedArticles")}
            </p>
            <Card className="answel-suggestions-list">
              {articleSuggestions.map((suggestion) => (
                <Row
                  key={suggestion.id}
                  className="answel-suggestion-item"
                  leading={<FileText size={16} className="answel-suggestion-icon" />}
                  title={suggestion.title}
                  chevron
                  onClick={() => {
                    onSelectSuggestionArticle(suggestion.id);
                  }}
                />
              ))}
            </Card>
          </div>
        )}
      </div>

      <div className="answel-input-container" data-testid="widget-chat-controls">
        {composerError && (
          <div className="answel-ticket-error" role="alert" aria-live="polite">
            {composerError}
          </div>
        )}
        <input
          ref={attachmentInputRef}
          type="file"
          multiple
          accept={SUPPORT_ATTACHMENT_ACCEPT}
          className="answel-visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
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
                  <Paperclip size={14} />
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
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="answel-composer-row">
          <Textarea
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={t("composer.placeholder")}
            aria-label={t("composer.placeholder")}
            className="answel-input"
            data-testid="widget-message-input"
            disabled={isUploadingAttachments}
            maxRows={5}
          />
          <div className="answel-composer-actions">
            <IconButton
              className="answel-attach"
              label={t("attachments.attach")}
              icon={<Paperclip />}
              onClick={() => attachmentInputRef.current?.click()}
              disabled={isUploadingAttachments}
            />
            <button
              onClick={() => {
                void onSendMessage();
              }}
              className="answel-send"
              data-testid="widget-send-button"
              aria-label={t("composer.send")}
              title={t("composer.send")}
              type="button"
              disabled={!canSendMessage || isUploadingAttachments}
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
