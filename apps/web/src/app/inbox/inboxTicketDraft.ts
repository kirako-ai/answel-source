import type { InboxConversation, InboxMessage } from "./inboxRenderTypes";

const MAX_DRAFT_SUBJECT_CHARS = 80;
const MAX_DRAFT_CONTEXT_MESSAGES = 20;
const MAX_DRAFT_CONTEXT_CHARS = 4000;

function formatSenderLabel(senderType: InboxMessage["senderType"]): string {
  switch (senderType) {
    case "visitor":
      return "Customer";
    case "agent":
      return "Agent";
    case "bot":
      return "Assistant";
  }
}

function truncateWithEllipsis(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 3).trimEnd()}...`;
}

/**
 * Prefills the "Create Ticket" dialog from a conversation and its messages (#448).
 * Never reads internal notes: ticket descriptions are visible to the customer.
 */
export function buildTicketDraftFromConversation(
  conversation: Pick<InboxConversation, "subject"> | null | undefined,
  messages: ReadonlyArray<Pick<InboxMessage, "senderType" | "content" | "translationStatus">> | undefined
): { subject: string; description: string } {
  const usableMessages = (messages ?? [])
    .filter((message) => message.translationStatus !== "pending" && message.content.trim().length > 0)
    .slice(-MAX_DRAFT_CONTEXT_MESSAGES);

  const explicitSubject = conversation?.subject?.trim();
  let subject = explicitSubject ?? "";

  if (!subject) {
    const candidate =
      usableMessages.find((message) => message.senderType === "visitor") ?? usableMessages[0];
    if (candidate) {
      const firstLine = candidate.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      if (firstLine) {
        subject = truncateWithEllipsis(firstLine.replace(/\s+/g, " "), MAX_DRAFT_SUBJECT_CHARS);
      }
    }
  }

  const descriptionLines = usableMessages.map(
    (message) => `${formatSenderLabel(message.senderType)}: ${message.content.trim()}`
  );
  const description =
    descriptionLines.length > 0
      ? truncateWithEllipsis(descriptionLines.join("\n\n"), MAX_DRAFT_CONTEXT_CHARS)
      : "";

  return { subject, description };
}
