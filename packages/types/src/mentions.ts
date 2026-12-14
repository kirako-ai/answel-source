/**
 * Mentions of teammates in internal notes (#187), shared by the web app and the mobile app.
 * A note keeps a readable "@Name" in its text; the server stores the mentioned member ids next to
 * it. These helpers find the "@query" being typed, filter members, insert a mention and split a
 * note into text and mention chips.
 */

export interface MentionCandidate<UserId extends string = string> {
  userId: UserId;
  /** The name written after "@", as the member appears in the workspace */
  name: string;
  email?: string;
}

export interface NoteMentionRef<UserId extends string = string> {
  userId: UserId;
  name: string;
}

export interface ActiveMentionQuery {
  /** Index of the "@" */
  start: number;
  /** Index right after the typed query (the caret) */
  end: number;
  query: string;
}

export type MentionSegment<UserId extends string = string> =
  | { type: "text"; text: string }
  | { type: "mention"; text: string; userId: UserId };

const MAX_QUERY_LENGTH = 40;

/** The name a member is mentioned by: their name, else their e-mail. */
export function getMentionName(member: { name?: string | null; email?: string | null }): string {
  return member.name?.trim() || member.email?.trim() || "";
}

function isBoundaryBefore(char: string | undefined): boolean {
  return char === undefined || /[\s([{"']/.test(char);
}

function isBoundaryAfter(char: string | undefined): boolean {
  return char === undefined || !/[\p{L}\p{N}_@-]/u.test(char);
}

/**
 * The "@query" right before the caret, if the caret is in one: the "@" starts the text or follows
 * a space, and the query has no space in it.
 */
export function findActiveMentionQuery(text: string, caret: number): ActiveMentionQuery | null {
  const end = Math.max(0, Math.min(caret, text.length));
  for (let index = end - 1; index >= 0 && end - index <= MAX_QUERY_LENGTH + 1; index -= 1) {
    const char = text[index];
    if (char === "@") {
      if (!isBoundaryBefore(text[index - 1])) {
        return null;
      }
      return { start: index, end, query: text.slice(index + 1, end) };
    }
    if (/\s/.test(char)) {
      return null;
    }
  }
  return null;
}

/** Members whose name (any word) or e-mail starts with the query, closest matches first. */
export function filterMentionCandidates<Candidate extends MentionCandidate>(
  candidates: readonly Candidate[],
  query: string,
  limit = 8
): Candidate[] {
  const normalizedQuery = query.trim().toLowerCase();
  const scored: Array<{ candidate: Candidate; score: number }> = [];
  for (const candidate of candidates) {
    if (!candidate.name) {
      continue;
    }
    const name = candidate.name.toLowerCase();
    const email = candidate.email?.toLowerCase() ?? "";
    let score: number | null = null;
    if (!normalizedQuery) {
      score = 0;
    } else if (name.startsWith(normalizedQuery)) {
      score = 0;
    } else if (name.split(/\s+/).some((word) => word.startsWith(normalizedQuery))) {
      score = 1;
    } else if (email.startsWith(normalizedQuery)) {
      score = 2;
    } else if (name.includes(normalizedQuery)) {
      score = 3;
    }
    if (score !== null) {
      scored.push({ candidate, score });
    }
  }
  return scored
    .sort((a, b) => a.score - b.score || a.candidate.name.localeCompare(b.candidate.name))
    .slice(0, limit)
    .map((entry) => entry.candidate);
}

/** Replace the "@query" with "@Name " and give the caret position after it. */
export function insertMention(
  text: string,
  active: Pick<ActiveMentionQuery, "start" | "end">,
  name: string
): { text: string; caret: number } {
  const before = text.slice(0, active.start);
  const after = text.slice(active.end);
  const mention = `@${name}`;
  const separator = after.startsWith(" ") ? "" : " ";
  return {
    text: `${before}${mention}${separator}${after}`,
    caret: before.length + mention.length + 1,
  };
}

function containsMention(text: string, name: string): boolean {
  const token = `@${name}`;
  let index = text.indexOf(token);
  while (index !== -1) {
    if (isBoundaryBefore(text[index - 1]) && isBoundaryAfter(text[index + token.length])) {
      return true;
    }
    index = text.indexOf(token, index + 1);
  }
  return false;
}

/** The picked members still mentioned in the text, once each: a deleted "@Name" drops its member. */
export function collectMentionedUserIds<UserId extends string>(
  text: string,
  picked: readonly NoteMentionRef<UserId>[]
): UserId[] {
  const ids: UserId[] = [];
  for (const mention of picked) {
    if (!ids.includes(mention.userId) && mention.name && containsMention(text, mention.name)) {
      ids.push(mention.userId);
    }
  }
  return ids;
}

/** Split a note into plain text and the "@Name" of its mentioned members. */
export function splitMentionSegments<UserId extends string>(
  text: string,
  mentions: readonly NoteMentionRef<UserId>[] | undefined
): MentionSegment<UserId>[] {
  const named = (mentions ?? [])
    .filter((mention) => mention.name)
    .sort((a, b) => b.name.length - a.name.length);
  if (named.length === 0) {
    return text ? [{ type: "text", text }] : [];
  }

  const segments: MentionSegment<UserId>[] = [];
  let buffer = "";
  let index = 0;
  while (index < text.length) {
    let matched: NoteMentionRef<UserId> | null = null;
    if (text[index] === "@" && isBoundaryBefore(text[index - 1])) {
      matched =
        named.find((mention) => {
          const token = `@${mention.name}`;
          return text.startsWith(token, index) && isBoundaryAfter(text[index + token.length]);
        }) ?? null;
    }
    if (matched) {
      if (buffer) {
        segments.push({ type: "text", text: buffer });
        buffer = "";
      }
      const token = `@${matched.name}`;
      segments.push({ type: "mention", text: token, userId: matched.userId });
      index += token.length;
    } else {
      buffer += text[index];
      index += 1;
    }
  }
  if (buffer) {
    segments.push({ type: "text", text: buffer });
  }
  return segments;
}
