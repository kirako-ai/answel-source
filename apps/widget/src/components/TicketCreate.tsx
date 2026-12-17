import { useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  SUPPORT_ATTACHMENT_ACCEPT,
  type ErrorFeedbackMessage,
  type StagedSupportAttachment,
} from "@answel/web-shared";
import { ChevronDown, Paperclip, X } from "../icons";
import { Button, Header, TextField, Textarea } from "./ui";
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
      <Header title={t("ticketCreate.header")} onBack={onBack} onClose={onClose} />
      <div className="answel-ticket-form">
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
        {errorFeedback && <ErrorFeedbackBanner feedback={errorFeedback} />}
        {ticketForm?.description && (
          <p className="answel-ticket-form-description">{ticketForm.description}</p>
        )}
        <div className="answel-ticket-form-fields">
          {formFields.map((field) => {
            const inputId = `answel-ticket-field-${field.id}`;
            const textValue = (formData[field.id] as string | number | undefined) ?? "";
            const setValue = (value: unknown) => setFormData({ ...formData, [field.id]: value });
            return (
              <div key={field.id} className="answel-ticket-form-field">
                <label
                  className="answel-ticket-form-label"
                  htmlFor={field.type === "multi-select" ? undefined : inputId}
                >
                  {field.label}
                  {field.required && (
                    <span className="answel-required" aria-hidden="true">
                      *
                    </span>
                  )}
                </label>
                {(field.type === "text" || field.type === "number" || field.type === "date") && (
                  <TextField
                    id={inputId}
                    type={field.type}
                    value={textValue}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={field.type === "date" ? undefined : field.placeholder}
                    required={field.required}
                    className="answel-ticket-form-input"
                  />
                )}
                {field.type === "textarea" && (
                  <Textarea
                    id={inputId}
                    value={(formData[field.id] as string) || ""}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={field.placeholder}
                    required={field.required}
                    className="answel-ticket-form-textarea"
                    rows={4}
                    maxRows={10}
                  />
                )}
                {field.type === "select" && (
                  <div className="answel-field answel-ticket-form-select-field">
                    <select
                      id={inputId}
                      value={(formData[field.id] as string) || ""}
                      onChange={(e) => setValue(e.target.value)}
                      required={field.required}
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
                    <ChevronDown size={16} />
                  </div>
                )}
                {field.type === "multi-select" && (
                  <div
                    className="answel-ticket-form-multiselect"
                    role="group"
                    aria-label={field.label}
                  >
                    {field.options?.map((opt) => {
                      const current = (formData[field.id] as string[]) || [];
                      const selected = current.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={selected}
                          className={`answel-ticket-form-option ${selected ? "selected" : ""}`}
                          onClick={() =>
                            setValue(
                              selected ? current.filter((v) => v !== opt) : [...current, opt]
                            )
                          }
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="answel-ticket-attachments">
          <Button
            variant="outline"
            size="sm"
            className="answel-ticket-attach-btn"
            icon={<Paperclip size={16} />}
            onClick={() => attachmentInputRef.current?.click()}
            disabled={isUploadingAttachments}
          >
            {isUploadingAttachments ? t("attachments.uploading") : t("ticketCreate.addAttachments")}
          </Button>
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
        <Button
          block
          onClick={handleSubmit}
          disabled={isSubmitting || isUploadingAttachments}
          className="answel-ticket-submit-btn"
        >
          {isSubmitting ? t("ticketCreate.submitting") : t("ticketCreate.submit")}
        </Button>
      </div>
    </div>
  );
}
