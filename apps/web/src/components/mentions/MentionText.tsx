"use client";

import { splitMentionSegments, type NoteMentionRef } from "@answel/types";

/** A note's text with its mentioned teammates shown as highlighted chips (#187). */
export function MentionText({
  content,
  mentions,
  currentUserId = null,
}: {
  content: string;
  mentions?: readonly NoteMentionRef[] | undefined;
  currentUserId?: string | null;
}): React.JSX.Element {
  const segments = splitMentionSegments(content, mentions);
  return (
    <>
      {segments.map((segment, index) =>
        segment.type === "mention" ? (
          <span
            key={index}
            data-testid="mention-chip"
            data-user-id={segment.userId}
            className={`rounded px-1 font-medium ${
              segment.userId === currentUserId
                ? "bg-amber-300 text-amber-950"
                : "bg-amber-200/70 text-amber-950"
            }`}
          >
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        )
      )}
    </>
  );
}
