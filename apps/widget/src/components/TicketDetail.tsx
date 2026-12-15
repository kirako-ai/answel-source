import { useMemo, useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  type ErrorFeedbackMessage,
  type StagedSupportAttachment,
  type SupportAttachmentDescriptor,
} from "@answel/web-shared";
import { ChevronLeft, Paperclip, X, Send } from "../icons";
import { formatTime } from "../utils/format";
import { getTicketStatusLabel } from "../utils/ticketStatus";
import { formatAttachmentSize } from "../utils/visitorFeedback";
import { createTranslator, useT, useWidgetLanguage } from "../i18n";
import { toWidgetLanguage, type WidgetLanguage } from "@answel/types";

interface Comment {
  _id: string;
  authorType: string;
  content: string;
  createdAt: number;
  isInternal: boolean;
  systemEvent?: "resolved";
  attachments?: SupportAttachmentDescriptor[];
}

interface TicketData {
  subject: string;
  defaultSubject?: boolean;
  visitorLanguage?: string;
  status: string;
  description?: string;
  resolutionSummary?: string;
  attachments?: SupportAttachmentDescriptor[];
  comments?: Comment[];
}

interface TicketDetailProps {
  ticket: TicketData | undefined;
  onBack: () => void;
  onClose: () => void;
  onAddComment: (content: string) => Promise<void>;
  onUploadAttachments: (files: File[]) => Promise<void> | void;
  onRemoveAttachment: (attachmentId: Id<"supportAttachments">) => void;
  pendingAttachments: StagedSupportAttachment<Id<"supportAttachments">>[];
  isUploadingAttachments: boolean;
  errorFeedback: ErrorFeedbackMessage | null;
}

function getTicketStatusClass(status: string): string {
  switch (status) {
    case "submitted":
      return "answel-ticket-status-submitted";
    case "in_progress":
      return "answel-ticket-status-progress";
    case "waiting_on_customer":
      return "answel-ticket-status-waiting";
    case "resolved":
      return "answel-ticket-status-resolved";
    default:
      return "";
  }
}

function renderAttachmentRow(attachment: SupportAttachmentDescriptor, language: WidgetLanguage) {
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

export function TicketDetail({
  ticket,
  onBack,
  onClose,
  onAddComment,
  onUploadAttachments,
  onRemoveAttachment,
  pendingAttachments,
  isUploadingAttachments,
  errorFeedback,
}: TicketDetailProps) {
  const t = useT();
  const language = useWidgetLanguage();
  // Prefer the language detected from the visitor's messages over the browser language (#386)
  const copyLanguage = toWidgetLanguage(ticket?.visitorLanguage) ?? language;
  const ticketT = useMemo(() => createTranslator(copyLanguage), [copyLanguage]);
  const [commentInput, setCommentInput] = useState("");
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmitComment = async () => {
    if (!commentInput.trim() && pendingAttachments.length === 0) return;
    try {
      await onAddComment(commentInput.trim());
      setCommentInput("");
    } catch {
      // Error feedback is rendered by the parent flow.
    }
  };

  return (
    <div className="answel-chat">
      <div className="answel-header">
        <button onClick={onBack} className="answel-back">
          <ChevronLeft />
        </button>
        <span>{t("ticket.header")}</span>
        <div className="answel-header-actions">
          <button onClick={onClose} className="answel-close" aria-label={t("header.close")}>
            <X />
          </button>
        </div>
      </div>
      {ticket ? (
        <div className="answel-ticket-detail">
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
          <div className="answel-ticket-detail-header">
            <h3 className="answel-ticket-detail-subject">
              {ticket.defaultSubject ? ticketT("ticket.defaultSubject") : ticket.subject}
            </h3>
            <span className={`answel-ticket-status ${getTicketStatusClass(ticket.status)}`}>
              {getTicketStatusLabel(ticket.status, t)}
            </span>
          </div>

          {ticket.description && (
            <div className="answel-ticket-description">{ticket.description}</div>
          )}

          {ticket.attachments && ticket.attachments.length > 0 && (
            <div className="answel-ticket-attachments">
              <span className="answel-ticket-form-label">{t("attachments.label")}</span>
              <div className="answel-message-attachments">
                {ticket.attachments.map((attachment) => renderAttachmentRow(attachment, language))}
              </div>
            </div>
          )}

          <div className="answel-ticket-timeline">
            {ticket.comments
              ?.filter((c) => !c.isInternal)
              .map((comment) => (
                <div
                  key={comment._id}
                  className={`answel-ticket-comment ${comment.authorType === "visitor" ? "answel-ticket-comment-visitor" : "answel-ticket-comment-agent"}`}
                >
                  <div className="answel-ticket-comment-author">
                    {comment.authorType === "visitor"
                      ? t("ticket.author.you")
                      : comment.authorType === "system"
                        ? t("ticket.author.system")
                        : t("ticket.author.support")}
                  </div>
                  {comment.content.trim().length > 0 && (
                    <div className="answel-ticket-comment-content">
                      {comment.systemEvent === "resolved"
                        ? ticketT("ticket.resolvedComment", { summary: comment.content })
                        : comment.content}
                    </div>
                  )}
                  {comment.attachments && comment.attachments.length > 0 && (
                    <div className="answel-message-attachments">
                      {comment.attachments.map((attachment) =>
                        renderAttachmentRow(attachment, language)
                      )}
                    </div>
                  )}
                  <div className="answel-ticket-comment-time">
                    {formatTime(comment.createdAt, language)}
                  </div>
                </div>
              ))}
          </div>

          {ticket.status !== "resolved" && (
            <div className="answel-ticket-reply">
              {errorFeedback && <div className="answel-ticket-error">{errorFeedback.message}</div>}
              <div className="answel-ticket-reply-actions">
                <button
                  type="button"
                  className="answel-ticket-attach-btn"
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={isUploadingAttachments}
                >
                  <Paperclip />
                  <span>
                    {isUploadingAttachments ? t("attachments.uploading") : t("attachments.attach")}
                  </span>
                </button>
              </div>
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
                        onClick={() => onRemoveAttachment(attachment.attachmentId)}
                        aria-label={t("attachments.remove", { fileName: attachment.fileName })}
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitComment();
                  }
                }}
                placeholder={t("ticket.replyPlaceholder")}
                className="answel-ticket-reply-input"
                disabled={isUploadingAttachments}
              />
              <button
                onClick={handleSubmitComment}
                className="answel-ticket-reply-send"
                aria-label={t("ticket.send")}
                disabled={
                  isUploadingAttachments ||
                  (!commentInput.trim() && pendingAttachments.length === 0)
                }
              >
                <Send />
              </button>
            </div>
          )}

          {ticket.status === "resolved" && ticket.resolutionSummary && (
            <div className="answel-ticket-resolution">
              <strong>{ticketT("ticket.resolution")}</strong> {ticket.resolutionSummary}
            </div>
          )}
        </div>
      ) : (
        <div className="answel-ticket-loading">{t("ticket.loading")}</div>
      )}
    </div>
  );
}
