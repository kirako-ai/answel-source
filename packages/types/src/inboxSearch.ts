/**
 * Inbox search (#185), shared by the backend (snippets), the web app and the mobile app
 * (highlighting). Terms follow the Convex search index: split on whitespace and punctuation,
 * lowercased, at most 16 terms of 32 characters.
 */

export const INBOX_SEARCH_MAX_TERMS = 16;
const MAX_TERM_LENGTH = 32;
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

/** The distinct lowercase words of a search, as the search index sees them. */
export function tokenizeSearchText(text: string): string[] {
  const terms: string[] = [];
  for (const match of text.toLowerCase().matchAll(WORD_PATTERN)) {
    const term = match[0].slice(0, MAX_TERM_LENGTH);
    if (!terms.includes(term)) {
      terms.push(term);
    }
    if (terms.length === INBOX_SEARCH_MAX_TERMS) {
      break;
    }
  }
  return terms;
}

/** Message content as plain text on one line: tags of an e-mail body removed, spaces collapsed. */
export function toPlainSearchText(content: string): string {
  const withoutTags = /<[a-z!/][^>]*>/i.test(content)
    ? content
        .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
    : content;
  return withoutTags.replace(/\s+/g, " ").trim();
}

function wordMatchesTerms(word: string, terms: readonly string[]): boolean {
  const lowerWord = word.toLowerCase();
  return terms.some((term) => lowerWord.startsWith(term));
}

/**
 * An excerpt of the content around its first word that matches a term, with "…" where text was
 * cut. A word matches when it starts with a term, as the last term of a Convex search does.
 */
export function buildSearchSnippet(
  content: string,
  terms: readonly string[],
  maxLength = 160
): string {
  const text = toPlainSearchText(content);
  if (text.length <= maxLength) {
    return text;
  }
  let matchIndex = -1;
  if (terms.length > 0) {
    for (const match of text.matchAll(WORD_PATTERN)) {
      if (wordMatchesTerms(match[0], terms)) {
        matchIndex = match.index ?? 0;
        break;
      }
    }
  }
  if (matchIndex <= 40) {
    return `${text.slice(0, maxLength).trimEnd()}…`;
  }
  // Start the excerpt a little before the match, at a word boundary
  let start = Math.max(0, matchIndex - 40);
  const spaceBefore = text.lastIndexOf(" ", start);
  if (spaceBefore > 0 && matchIndex - spaceBefore < 60) {
    start = spaceBefore + 1;
  }
  const end = Math.min(text.length, start + maxLength);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/** Split a text into plain and highlighted parts: each word that starts with a term is highlighted. */
export function splitHighlightedText(text: string, terms: readonly string[]): HighlightSegment[] {
  if (!text || terms.length === 0) {
    return text ? [{ text, match: false }] : [];
  }
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(WORD_PATTERN)) {
    const word = match[0];
    const index = match.index ?? 0;
    if (!wordMatchesTerms(word, terms)) {
      continue;
    }
    const matchedLength = Math.max(
      ...terms.filter((term) => word.toLowerCase().startsWith(term)).map((term) => term.length)
    );
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), match: false });
    }
    segments.push({ text: text.slice(index, index + matchedLength), match: true });
    cursor = index + matchedLength;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), match: false });
  }
  return segments;
}

/** Date presets of the inbox search, on the date of the last message. */
export type InboxSearchDatePreset = "any" | "1d" | "7d" | "30d" | "90d";

export const INBOX_SEARCH_DATE_PRESETS: ReadonlyArray<{
  value: InboxSearchDatePreset;
  label: string;
}> = [
  { value: "any", label: "Any time" },
  { value: "1d", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

const DAY_MS = 86_400_000;
const PRESET_DAYS: Record<Exclude<InboxSearchDatePreset, "any">, number> = {
  "1d": 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

/** The start of a preset's range, or undefined for "any". */
export function getInboxSearchDateFrom(
  preset: InboxSearchDatePreset,
  now: number
): number | undefined {
  return preset === "any" ? undefined : now - PRESET_DAYS[preset] * DAY_MS;
}
