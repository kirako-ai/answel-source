// Sources of an AI answer that a visitor may see (#288). Internal articles and snippets can feed
// an answer when the workspace chose them, but their title and link belong to the team only.
const VISITOR_SOURCE_TYPES = new Set(["article", "webPage"]);

export const isVisitorVisibleSource = (source: { type: string }): boolean =>
  VISITOR_SOURCE_TYPES.has(source.type);

export const filterVisitorSources = <T extends { type: string }>(
  sources: readonly T[] | undefined
): T[] => (sources ?? []).filter(isVisitorVisibleSource);

// Sources an answer really used (#305). The knowledge search returns the closest articles
// whether or not the answer needs them, so the model says which ones it used, on a last line
// the visitor never sees.
export const USED_SOURCES_INSTRUCTION = `LAST LINE: after your answer, on a new line, write [[used_sources: 1, 3]] with the numbers of the sources ("[Source N: ...]") your answer is really based on. Write [[used_sources: none]] if you used none, or if you could not answer. Write nothing after it.`;

const USED_SOURCES_MARKER = /\[\[\s*used_sources\s*:([^\]]*)\]\]/gi;

/** The answer without its last line of used sources, and the source numbers it listed (null when it listed none). */
export const splitUsedSources = (
  rawText: string
): { text: string; usedNumbers: number[] | null } => {
  let usedNumbers: number[] | null = null;
  for (const match of rawText.matchAll(USED_SOURCES_MARKER)) {
    usedNumbers = [...(usedNumbers ?? []), ...(match[1].match(/\d+/g) ?? []).map(Number)];
  }
  return { text: rawText.replace(USED_SOURCES_MARKER, "").trim(), usedNumbers };
};

// Inline parenthetical/bracketed citations like "(Source : Guide)" or "[Source: Reset]"
const INLINE_PAREN_SOURCE_CITATION =
  /[ \t]*(?:\*\*|\*|_)?\(\s*(?:sources?|fuentes?|quellen?)\s*:\s*[^)\n]+\)(?:\*\*|\*|_)?/gi;
const INLINE_BRACKET_SOURCE_CITATION =
  /[ \t]*(?:\*\*|\*|_)?\[\s*(?:sources?|fuentes?|quellen?)\s*:\s*[^\]\n]+\](?:\*\*|\*|_)?/gi;
// Standalone line such as "Source : Guide" or "*Source: Guide*"
const STANDALONE_SOURCE_LINE =
  /^[ \t]*(?:[-*—–•][ \t]*)?(?:\*\*|\*|_)?(?:sources?|fuentes?|quellen?)\s*:\s*[^\n]*$/gim;

/**
 * Removes inline "(Source : <title>)" / "Source: <title>" citations from the AI answer text,
 * since the widget already renders the structured Sources list below the message (#400).
 */
export const stripInlineSourceCitations = (text: string): string => {
  const cleaned = text
    .replace(INLINE_PAREN_SOURCE_CITATION, "")
    .replace(INLINE_BRACKET_SOURCE_CITATION, "")
    .replace(STANDALONE_SOURCE_LINE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.length > 0 ? cleaned : text.trim();
};

/**
 * The sources an answer used: the ones the model listed, or when it did not list any (it forgot
 * the last line), the ones whose title the answer mentions. None when the answer says it does
 * not know.
 */
export const selectUsedSources = <T extends { title: string }>(
  sources: readonly T[],
  usedNumbers: readonly number[] | null,
  answer: string,
  answerIsUncertain: boolean
): T[] => {
  if (answerIsUncertain) {
    return [];
  }
  if (usedNumbers) {
    return sources.filter((_, index) => usedNumbers.includes(index + 1));
  }
  const text = answer.toLowerCase();
  return sources.filter((source) => {
    const title = source.title.trim().toLowerCase();
    return title.length > 0 && text.includes(title);
  });
};
