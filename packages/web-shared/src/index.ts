export {
  parseMarkdown,
  stripMarkdownFrontmatter,
  toPlainTextExcerpt,
  type ParseMarkdownOptions,
} from "./markdown";
export {
  buildUnreadSnapshot,
  getUnreadIncreases,
  loadCuePreferences,
  saveCuePreferences,
  shouldSuppressUnreadAttentionCue,
  type CuePreferenceAdapter,
  type CuePreferences,
} from "./notificationCues";
export {
  getErrorCode,
  getErrorMessage,
  normalizeUnknownError,
  type ErrorFeedbackMessage,
  type NormalizeUnknownErrorOptions,
} from "./errorFeedback";
export {
  MAX_SUPPORT_ATTACHMENTS_PER_PARENT,
  MAX_SUPPORT_ATTACHMENT_BYTES,
  SUPPORT_ATTACHMENT_ACCEPT,
  formatSupportAttachmentSize,
  getSupportAttachmentMimeType,
  uploadSupportAttachments,
  validateSupportAttachmentFiles,
  type RejectedSupportAttachmentUpload,
  type SupportAttachmentFinalizeResult,
  type StagedSupportAttachment,
  type SupportAttachmentDescriptor,
} from "./supportAttachments";
export { resolveArticleSourceId, type AISourceMetadata } from "./aiSourceLinks";
export {
  scoreSelectorQuality,
  type SelectorQualityGrade,
  type SelectorQualityMetadata,
  type SelectorQualitySignals,
} from "./selectorQuality";
export { scrubErrorEvent, scrubText, scrubUrl, type ScrubbableEvent } from "./errorReportScrubbing";
export * from "./analytics";
