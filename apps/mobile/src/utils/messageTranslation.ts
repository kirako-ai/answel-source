// Automatic translation (#69, #310), same behavior as the web inbox (InboxMessageText). A visitor
// message, or an answer of the AI agent, shows its translation, with the original a tap away; a
// team reply shows what the team wrote, with the version sent a tap away.

export interface TranslatableMessage {
  content: string;
  senderType: string;
  translation?: { text: string; sourceLanguage: string; targetLanguage: string } | null;
  translationStatus?: "pending" | "failed";
}

export interface MessageTextView {
  text: string;
  toggleLabel: string | null;
}

function languageTag(code: string): string {
  return code.toUpperCase();
}

/** Worded in the visitor's language: their messages, and the AI agent's answers (#310). */
function isWrittenForVisitor(senderType: string | undefined): boolean {
  return senderType === "visitor" || senderType === "bot";
}

export function getMessageTextView(
  message: TranslatableMessage,
  showAlternate: boolean
): MessageTextView {
  const { translation } = message;
  const isVisitor = isWrittenForVisitor(message.senderType);

  // Visitor or AI answer: translation first. Team reply: own words first.
  const primary = isVisitor && translation ? translation.text : message.content;
  const alternate = translation ? (isVisitor ? message.content : translation.text) : null;
  const text = showAlternate && alternate !== null ? alternate : primary;

  if (!translation) {
    return { text, toggleLabel: null };
  }
  if (isVisitor) {
    return {
      text,
      toggleLabel: showAlternate
        ? "Show translation"
        : `Translated from ${languageTag(translation.sourceLanguage)} · Show original`,
    };
  }
  return {
    text,
    toggleLabel: showAlternate
      ? "Show what you wrote"
      : `Sent in ${languageTag(translation.targetLanguage)} · Show sent version`,
  };
}

/** The preview of a conversation's last message, in the team's language. */
export function getConversationPreviewText(lastMessage: {
  content: string;
  senderType?: string;
  translation?: { text: string } | null;
}): string {
  if (isWrittenForVisitor(lastMessage.senderType) && lastMessage.translation) {
    return lastMessage.translation.text;
  }
  return lastMessage.content;
}
