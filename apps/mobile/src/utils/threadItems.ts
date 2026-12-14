import { splitMentionSegments, type MentionSegment, type NoteMentionRef } from "@answel/types";

/** Messages and internal notes of a conversation in one thread, oldest first (#187). */
export type ThreadItem<Message, Note> =
  | { kind: "message"; key: string; createdAt: number; message: Message }
  | { kind: "note"; key: string; createdAt: number; note: Note };

export function buildThreadItems<
  Message extends { _id: string; createdAt: number },
  Note extends { _id: string; createdAt: number },
>(
  messages: readonly Message[] | undefined,
  notes: readonly Note[] | undefined
): ThreadItem<Message, Note>[] {
  return [
    ...(messages ?? []).map((message) => ({
      kind: "message" as const,
      key: `message-${message._id}`,
      createdAt: message.createdAt,
      message,
    })),
    ...(notes ?? []).map((note) => ({
      kind: "note" as const,
      key: `note-${note._id}`,
      createdAt: note.createdAt,
      note,
    })),
  ].sort((a, b) => a.createdAt - b.createdAt);
}

/** A note split into text and the "@Name" chips of its mentioned teammates. */
export function getNoteSegments(note: {
  content: string;
  mentions?: readonly NoteMentionRef[];
}): MentionSegment[] {
  return splitMentionSegments(note.content, note.mentions);
}
