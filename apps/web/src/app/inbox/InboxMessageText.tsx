"use client";

import { useState } from "react";
import { Languages } from "lucide-react";
import { parseMarkdown } from "@/lib/parseMarkdown";
import type { InboxMessage } from "./inboxRenderTypes";

// Automatic translation (#69). A visitor message, or an answer of the AI agent, shows its
// translation, with the original a click away; a team reply shows what the team wrote, with
// the version sent a click away. The AI writes Markdown: it is shown formatted (#305).

function stripTags(text: string): string {
  return text.replace(/<[^>]*>/g, "");
}

function languageTag(code: string): string {
  return code.toUpperCase();
}

export function InboxMessageText({
  message,
}: {
  // A chat message or a ticket comment (#223)
  message: Pick<InboxMessage, "content" | "senderType" | "translation" | "translationStatus"> & {
    _id: string;
  };
}): React.JSX.Element | null {
  const [showAlternate, setShowAlternate] = useState(false);
  const { translation } = message;
  const isAi = message.senderType === "bot";
  // Worded in the visitor's language: their messages, and the AI's answers
  const isVisitor = message.senderType === "visitor" || isAi;
  const hasText = message.content.trim().length > 0;

  if (!hasText) {
    return null;
  }

  // Visitor: translation first. Team reply: own words first.
  const primary = isVisitor && translation ? translation.text : message.content;
  const alternate = translation ? (isVisitor ? message.content : translation.text) : null;
  const shown = showAlternate && alternate !== null ? alternate : primary;

  let toggleLabel: string | null = null;
  if (translation) {
    if (isVisitor) {
      toggleLabel = showAlternate
        ? "Show translation"
        : `Translated from ${languageTag(translation.sourceLanguage)} · Show original`;
    } else {
      toggleLabel = showAlternate
        ? "Show what you wrote"
        : `Sent in ${languageTag(translation.targetLanguage)} · Show sent version`;
    }
  }

  return (
    <>
      {isAi ? (
        <div
          className="space-y-1.5 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
          data-testid={`message-text-${message._id}`}
          // Sanitized by parseMarkdown (DOMPurify); no images, an AI answer may echo web content
          dangerouslySetInnerHTML={{ __html: parseMarkdown(shown, { allowImages: false }) }}
        />
      ) : (
        <p className="whitespace-pre-wrap" data-testid={`message-text-${message._id}`}>
          {stripTags(shown)}
        </p>
      )}
      {toggleLabel && (
        <button
          type="button"
          onClick={() => setShowAlternate((value) => !value)}
          className="mt-1 inline-flex items-center gap-1 text-xs underline-offset-2 opacity-70 hover:underline hover:opacity-100"
          data-testid={`message-translation-toggle-${message._id}`}
        >
          <Languages className="h-3 w-3" />
          {toggleLabel}
        </button>
      )}
      {message.translationStatus === "pending" && (
        <p
          className="mt-1 inline-flex items-center gap-1 text-xs opacity-70"
          data-testid={`message-translation-pending-${message._id}`}
        >
          <Languages className="h-3 w-3" />
          Translating, not sent yet
        </p>
      )}
      {message.translationStatus === "failed" && (
        <p
          className="mt-1 inline-flex items-center gap-1 text-xs font-medium"
          data-testid={`message-translation-failed-${message._id}`}
        >
          <Languages className="h-3 w-3" />
          Translation failed, sent as written
        </p>
      )}
    </>
  );
}

/** The preview of a conversation's last message, in the team's language. */
export function inboxPreviewText(lastMessage: {
  content: string;
  senderType?: string;
  translation?: { text: string } | null;
}): string {
  if ((lastMessage.senderType === "visitor" || lastMessage.senderType === "bot") && lastMessage.translation) {
    return lastMessage.translation.text;
  }
  return lastMessage.content;
}
