import { useMemo, useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  type ErrorFeedbackMessage,
  type StagedSupportAttachment,
  type SupportAttachmentDescriptor,
} from "@answel/web-shared";
import { ArrowUp, Paperclip, X } from "../icons";
import { Badge, Card, Header, IconButton, Textarea } from "./ui";
import { formatTime } from "../utils/format";
import { getTicketStatusLabel, getTicketStatusVariant } from "../utils/ticketStatus";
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

  const canReply = ticket !== undefined && ticket.status !== "resolved";
  const authorLabel = (authorType: string) =>
    authorType === "visitor"
      ? t("ticket.author.you")
      : authorType === "system"
        ? t("ticket.author.system")
        : t("ticket.author.support");

  return (
    <div className="answel-chat">
      <Header title={t("ticket.header")} onBack={onBack} onClose={onClose} />
      {ticket ? (
        <>
          <div className="answel-ticket-detail">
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
            <div className="answel-ticket-detail-header">
              <Badge
                variant={getTicketStatusVariant(ticket.status)}
                dot
                className="answel-ticket-status"
              >
                {getTicketStatusLabel(ticket.status, t)}
              </Badge>
              <h3 className="answel-ticket-detail-subject">
                {ticket.defaultSubject ? ticketT("ticket.defaultSubject") : ticket.subject}
              </h3>
            </div>

            {ticket.description && (
              <Card padded className="answel-ticket-description">
                {ticket.description}
              </Card>
            )}

            {ticket.attachments && ticket.attachments.length > 0 && (
              <div className="answel-ticket-attachments">
                <span className="answel-label">{t("attachments.label")}</span>
                <div className="answel-message-attachments">
                  {ticket.attachments.map((attachment) =>
                    renderAttachmentRow(attachment, language)
                  )}
                </div>
              </div>
            )}

            <div className="answel-ticket-timeline">
              {ticket.comments
                ?.filter((c) => !c.isInternal)
                .map((comment) => {
                  const isVisitor = comment.authorType === "visitor";
                  return (
                    <div
                      key={comment._id}
                      className={`answel-ticket-comment ${isVisitor ? "answel-ticket-comment-visitor" : "answel-ticket-comment-agent"}`}
                    >
                      <span className="answel-label answel-ticket-comment-meta">
                        {isVisitor
                          ? formatTime(comment.createdAt, language)
                          : `${authorLabel(comment.authorType)} · ${formatTime(comment.createdAt, language)}`}
                      </span>
                      <div className="answel-ticket-comment-bubble">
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
                      </div>
                    </div>
                  );
                })}
            </div>

            {ticket.status === "resolved" && ticket.resolutionSummary && (
              <Card padded className="answel-ticket-resolution">
                <strong>{ticketT("ticket.resolution")}</strong> {ticket.resolutionSummary}
              </Card>
            )}
          </div>

          {canReply && (
            <div className="answel-ticket-reply">
              {errorFeedback && (
                <div className="answel-ticket-error" role="alert" aria-live="polite">
                  {errorFeedback.message}
                </div>
              )}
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
              <div className="answel-ticket-composer">
                <Textarea
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmitComment();
                    }
                  }}
                  placeholder={t("ticket.replyPlaceholder")}
                  aria-label={t("ticket.replyPlaceholder")}
                  className="answel-ticket-reply-input"
                  disabled={isUploadingAttachments}
                  maxRows={5}
                />
                <div className="answel-ticket-composer-actions">
                  <IconButton
                    className="answel-ticket-attach-btn"
                    label={
                      isUploadingAttachments ? t("attachments.uploading") : t("attachments.attach")
                    }
                    icon={<Paperclip size={16} />}
                    onClick={() => attachmentInputRef.current?.click()}
                    disabled={isUploadingAttachments}
                  />
                  <IconButton
                    className="answel-ticket-reply-send"
                    label={t("ticket.send")}
                    icon={<ArrowUp size={16} />}
                    onClick={() => void handleSubmitComment()}
                    disabled={
                      isUploadingAttachments ||
                      (!commentInput.trim() && pendingAttachments.length === 0)
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="answel-ticket-loading" role="status" aria-live="polite">
          {t("ticket.loading")}
        </div>
      )}
    </div>
  );
}
