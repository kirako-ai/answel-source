import {
  MAX_SUPPORT_ATTACHMENTS_PER_PARENT,
  MAX_SUPPORT_ATTACHMENT_BYTES,
  getErrorCode,
  getSupportAttachmentMimeType,
  normalizeUnknownError,
  type ErrorFeedbackMessage,
} from "@answel/web-shared";
import type { WidgetLanguage } from "@answel/types";
import type { MessageKey, Translate } from "../i18n";

/**
 * The error to show a visitor. Server messages are written in English: they are shown as
 * they are to English-speaking visitors, other visitors get the translated generic message.
 */
export function getVisitorErrorFeedback(
  error: unknown,
  options: { fallbackKey: MessageKey; nextActionKey?: MessageKey },
  t: Translate,
  language: WidgetLanguage
): ErrorFeedbackMessage {
  const nextAction = options.nextActionKey ? t(options.nextActionKey) : undefined;
  if (getErrorCode(error) === "RATE_LIMITED") {
    return { message: t("error.rateLimited"), nextAction };
  }
  if (language === "en") {
    return normalizeUnknownError(error, { fallbackMessage: t(options.fallbackKey), nextAction });
  }
  return { message: t(options.fallbackKey), nextAction };
}

/** Checks files before upload, with the visitor's language (same limits as the upload helper). */
export function validateVisitorAttachments(
  files: readonly File[],
  currentCount: number,
  t: Translate
): ErrorFeedbackMessage | null {
  if (files.length === 0) return null;

  if (currentCount + files.length > MAX_SUPPORT_ATTACHMENTS_PER_PARENT) {
    return {
      message: t("attachments.tooMany", { max: MAX_SUPPORT_ATTACHMENTS_PER_PARENT }),
      nextAction: t("attachments.tooManyNextAction"),
    };
  }

  for (const file of files) {
    if (!getSupportAttachmentMimeType(file)) {
      return {
        message: t("attachments.unsupportedType", { fileName: file.name }),
        nextAction: t("attachments.unsupportedTypeNextAction"),
      };
    }
    if (file.size > MAX_SUPPORT_ATTACHMENT_BYTES) {
      return {
        message: t("attachments.tooLarge", { fileName: file.name }),
        nextAction: t("attachments.tooLargeNextAction"),
      };
    }
  }

  return null;
}

/** File size in the visitor's language ("1.2 MB", "1,2 Mo"), same thresholds as the shared helper. */
export function formatAttachmentSize(size: number, language: WidgetLanguage): string {
  const format = (value: number, unit: "megabyte" | "kilobyte" | "byte", digits: number) =>
    new Intl.NumberFormat(language, {
      style: "unit",
      unit,
      unitDisplay: "short",
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    }).format(value);

  if (size >= 1024 * 1024) {
    return format(size / (1024 * 1024), "megabyte", size >= 10 * 1024 * 1024 ? 0 : 1);
  }
  if (size >= 1024) {
    return format(Math.max(1, Math.round(size / 1024)), "kilobyte", 0);
  }
  return format(size, "byte", 0);
}
