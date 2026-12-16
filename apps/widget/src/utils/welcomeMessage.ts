import { getDefaultPublicMessengerSettings } from "@answel/types";
import type { Translate } from "../i18n";

const DEFAULT_WELCOME_MESSAGE = getDefaultPublicMessengerSettings().welcomeMessage;
const ORPHAN_PUNCTUATION_PATTERN = /(\S)[ \t]+([?!;:»])/g;

/**
 * Replaces breaking spaces before closing punctuation with a non-breaking space so `?`
 * and similar marks never wrap alone onto a new line (#449).
 */
export function preventOrphanPunctuation(text: string): string {
  return text.replace(ORPHAN_PUNCTUATION_PATTERN, "$1\u00A0$2");
}

/**
 * The welcome message is the customer's own text and is shown as written. The untouched
 * default is answel's text, so it follows the visitor's language like the rest of the widget.
 */
export function getDisplayedWelcomeMessage(welcomeMessage: string, t: Translate): string {
  const displayed =
    welcomeMessage.trim() === DEFAULT_WELCOME_MESSAGE
      ? t("home.defaultWelcome")
      : welcomeMessage;
  return preventOrphanPunctuation(displayed);
}

/** Greeting the server writes at the start of each conversation (conversations.ts), in English. */
const SERVER_CONVERSATION_GREETING = "Hi! How can we help you today?";

/** Message the server writes when a prospect leaves their details (visitorAgent.ts, #252). */
const LEAD_MESSAGE_SENDER_ID = "visitor-agent:lead";

/**
 * Shows the server's automatic greeting, and the confirmation of a lead left with the visitor
 * agent, in the visitor's language; any other message as written.
 */
export function getDisplayedMessageContent(
  message: { content: string; senderType: string; senderId?: string },
  t: Translate
): string {
  if (message.senderType === "bot" && message.senderId === LEAD_MESSAGE_SENDER_ID) {
    return t("visitorAgent.leadReceived");
  }
  return message.senderType === "bot" && message.content.trim() === SERVER_CONVERSATION_GREETING
    ? t("messages.greeting")
    : message.content;
}
