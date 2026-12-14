import type { Doc } from "../_generated/dataModel";

// Automatic translation of conversations (#69). A visitor message keeps the visitor's words in
// `content` and the team's version in `translation`; a team reply keeps the team's words in
// `content` and the version sent to the visitor in `translation`. A bot message (the AI agent's
// answer, its handoff message) is worded for the visitor like a visitor message: what the
// visitor reads is in `content`, the team's version in `translation`.

type TranslatableMessage = Pick<
  Doc<"messages">,
  "senderType" | "content" | "translation" | "translationStatus"
>;

export type VisitorFacing<T> = Omit<T, "translation" | "translationStatus">;

// Language codes from the model are ISO 639-1 (or 639-3 when there is none); "und" means unknown.
const LANGUAGE_CODE = /^[a-z]{2,3}$/;

export function normalizeLanguageCode(value: string | undefined | null): string | null {
  const code = value?.trim().toLowerCase().split(/[-_]/)[0];
  if (!code || code === "und" || !LANGUAGE_CODE.test(code)) {
    return null;
  }
  return code;
}

/** Messages worded in the visitor's language: theirs, and the AI agent's. */
export function isWrittenForVisitor(senderType: TranslatableMessage["senderType"]): boolean {
  return senderType === "visitor" || senderType === "bot";
}

/** The text the visitor reads: a team reply shows its translation when it has one. */
export function contentForVisitor(message: TranslatableMessage): string {
  if (!isWrittenForVisitor(message.senderType) && message.translation) {
    return message.translation.text;
  }
  return message.content;
}

/** The text the team reads: a visitor or AI message shows its translation when it has one. */
export function contentForTeam(message: TranslatableMessage): string {
  if (isWrittenForVisitor(message.senderType) && message.translation) {
    return message.translation.text;
  }
  return message.content;
}

/** A team reply still being translated has not been sent to the visitor yet. */
export function isHiddenFromVisitor(message: TranslatableMessage): boolean {
  return message.translationStatus === "pending";
}

/**
 * What the visitor sees: replies waiting for their translation are left out, translated replies
 * show the translated text, and translation details stay with the team.
 */
export function toVisitorMessages<T extends TranslatableMessage>(messages: T[]): VisitorFacing<T>[] {
  return messages.filter((message) => !isHiddenFromVisitor(message)).map(toVisitorMessage);
}

export function toVisitorMessage<T extends TranslatableMessage>(message: T): VisitorFacing<T> {
  const visible: Partial<T> = { ...message, content: contentForVisitor(message) };
  delete visible.translation;
  delete visible.translationStatus;
  return visible as VisitorFacing<T>;
}

// Ticket comments (#223) follow the same rules: a team comment reaches the visitor once
// translated, in the version sent; a visitor comment keeps their words.

type TranslatableTicketComment = Pick<
  Doc<"ticketComments">,
  "authorType" | "content" | "translation" | "translationStatus" | "isInternal"
>;

function asMessage(comment: TranslatableTicketComment): TranslatableMessage {
  return {
    senderType: comment.authorType === "visitor" ? "visitor" : "agent",
    content: comment.content,
    translation: comment.translation,
    translationStatus: comment.translationStatus,
  };
}

/** The text of a ticket comment as the visitor reads it. */
export function ticketCommentContentForVisitor(comment: TranslatableTicketComment): string {
  return contentForVisitor(asMessage(comment));
}

/**
 * What the visitor sees of a ticket's comments: no internal notes, no reply still waiting for
 * its translation, translated replies in the version sent, no translation details.
 */
export function toVisitorTicketComments<T extends TranslatableTicketComment>(
  comments: T[]
): VisitorFacing<T>[] {
  return comments
    .filter((comment) => !comment.isInternal && !isHiddenFromVisitor(asMessage(comment)))
    .map((comment) => {
      const visible: Partial<T> = { ...comment, content: ticketCommentContentForVisitor(comment) };
      delete visible.translation;
      delete visible.translationStatus;
      return visible as VisitorFacing<T>;
    });
}

/**
 * The resolution summary as the visitor reads it: the version sent with the resolution
 * comment, nothing while it is being translated, the summary as written otherwise.
 */
export function resolutionSummaryForVisitor(
  ticket: Pick<Doc<"tickets">, "resolutionSummary">,
  resolutionComment:
    | Pick<Doc<"ticketComments">, "authorType" | "content" | "translation" | "translationStatus">
    | null
): string | undefined {
  if (!ticket.resolutionSummary || !resolutionComment) {
    return ticket.resolutionSummary;
  }
  if (resolutionComment.translationStatus === "pending") {
    return undefined;
  }
  return resolutionComment.translation?.text ?? ticket.resolutionSummary;
}

/**
 * The language a team reply is translated into, or null when it goes out as written: the
 * language detected in the visitor's latest message, otherwise the language of their widget.
 */
export function resolveReplyTargetLanguage(args: {
  conversationLanguage?: string;
  visitorLanguage?: string;
  teamLanguage: string;
}): string | null {
  const target =
    normalizeLanguageCode(args.conversationLanguage) ?? normalizeLanguageCode(args.visitorLanguage);
  if (!target || target === normalizeLanguageCode(args.teamLanguage)) {
    return null;
  }
  return target;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  fr: "French",
  es: "Spanish",
  de: "German",
};

/** A language name for the prompt; the model understands codes it has no name for here. */
export function languageLabel(code: string): string {
  return LANGUAGE_NAMES[code] ?? `the language with ISO code "${code}"`;
}
