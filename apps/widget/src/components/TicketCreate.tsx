import { useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  type ErrorFeedbackMessage,
  type StagedSupportAttachment,
} from "@answel/web-shared";
import { ChevronLeft, Paperclip, X } from "../icons";
import { ErrorFeedbackBanner } from "./ErrorFeedbackBanner";
import { formatAttachmentSize } from "../utils/visitorFeedback";
import { useT, useWidgetLanguage, type Translate } from "../i18n";

type FormField = {
  id: string;
  type: "text" | "textarea" | "select" | "multi-select" | "number" | "date";
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
};

interface TicketForm {
  _id: string;
  description?: string;
  fields: FormField[];
}

interface TicketCreateProps {
  ticketForm: TicketForm | undefined;
  onBack: () => void;
  onClose: () => void;
  onSubmit: (formData: Record<string, unknown>) => Promise<void>;
  isSubmitting: boolean;
  isUploadingAttachments: boolean;
  pendingAttachments: StagedSupportAttachment<Id<"supportAttachments">>[];
  onUploadAttachments: (files: File[]) => Promise<void> | void;
  onRemoveAttachment: (attachmentId: Id<"supportAttachments">) => void;
  errorFeedback: ErrorFeedbackMessage | null;
}

function getFallbackFields(t: Translate): FormField[] {
  return [
    {
      id: "subject",
      type: "text",
      label: t("ticketCreate.subjectLabel"),
      placeholder: t("ticketCreate.subjectPlaceholder"),
      required: true,
    },
    {
      id: "description",
      type: "textarea",
      label: t("ticketCreate.descriptionLabel"),
      placeholder: t("ticketCreate.descriptionPlaceholder"),
      required: false,
    },
  ];
}

export function TicketCreate({
  ticketForm,
  onBack,
  onClose,
  onSubmit,
  isSubmitting,
  isUploadingAttachments,
  pendingAttachments,
  onUploadAttachments,
  onRemoveAttachment,
  errorFeedback,
}: TicketCreateProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const formFields = ((ticketForm?.fields?.length ? ticketForm.fields : getFallbackFields(t)) ||
    []) as FormField[];

  const handleSubmit = () => {
    onSubmit(formData);
  };

  return (
    <div className="answel-chat">
      <div className="answel-header">
        <button onClick={onBack} className="answel-back">
          <ChevronLeft />
        </button>
        <span>{t("ticketCreate.header")}</span>
        <div className="answel-header-actions">
          <button onClick={onClose} className="answel-close" aria-label={t("header.close")}>
            <X />
          </button>
        </div>
      </div>
      <div className="answel-ticket-form">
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
        {errorFeedback && <ErrorFeedbackBanner feedback={errorFeedback} />}
        {ticketForm?.description && (
          <p className="answel-ticket-form-description">{ticketForm.description}</p>
        )}
        <div className="answel-ticket-form-fields">
          {formFields.map((field) => (
            <div key={field.id} className="answel-ticket-form-field">
              <label className="answel-ticket-form-label">
                {field.label}
                {field.required && <span className="answel-required">*</span>}
              </label>
              {field.type === "text" && (
                <input
                  type="text"
                  value={(formData[field.id] as string) || ""}
                  onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
                  placeholder={field.placeholder}
                  className="answel-ticket-form-input"
                />
              )}
              {field.type === "textarea" && (
                <textarea
                  value={(formData[field.id] as string) || ""}
                  onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
                  placeholder={field.placeholder}
                  className="answel-ticket-form-textarea"
                  rows={4}
                />
              )}
              {field.type === "select" && (
                <select
                  value={(formData[field.id] as string) || ""}
                  onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
                  className="answel-ticket-form-select"
                >
                  <option value="">
                    {field.placeholder || t("ticketCreate.selectPlaceholder")}
                  </option>
                  {field.options?.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              )}
              {field.type === "multi-select" && (
                <div className="answel-ticket-form-multiselect">
                  {field.options?.map((opt) => {
                    const selected = ((formData[field.id] as string[]) || []).includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        className={`answel-ticket-form-option ${selected ? "selected" : ""}`}
                        onClick={() => {
                          const current = (formData[field.id] as string[]) || [];
                          const updated = selected
                            ? current.filter((v) => v !== opt)
                            : [...current, opt];
                          setFormData({ ...formData, [field.id]: updated });
                        }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}
              {field.type === "number" && (
                <input
                  type="number"
                  value={(formData[field.id] as number) || ""}
                  onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
                  placeholder={field.placeholder}
                  className="answel-ticket-form-input"
                />
              )}
              {field.type === "date" && (
                <input
                  type="date"
                  value={(formData[field.id] as string) || ""}
                  onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
                  className="answel-ticket-form-input"
                />
              )}
            </div>
          ))}
        </div>
        <div className="answel-ticket-attachments">
          <button
            type="button"
            className="answel-ticket-attach-btn"
            onClick={() => attachmentInputRef.current?.click()}
            disabled={isUploadingAttachments}
          >
            <Paperclip />
            <span>
              {isUploadingAttachments
                ? t("attachments.uploading")
                : t("ticketCreate.addAttachments")}
            </span>
          </button>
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
        </div>
        <button
          onClick={handleSubmit}
          disabled={isSubmitting || isUploadingAttachments}
          className="answel-ticket-submit-btn"
        >
          {isSubmitting ? t("ticketCreate.submitting") : t("ticketCreate.submit")}
        </button>
      </div>
    </div>
  );
}
