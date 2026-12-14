import type { ReactNode } from "react";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Wraps the matched search terms in <mark>. Pure JSX splitting, no raw HTML. */
export function HighlightedText({ text, query }: { text: string; query: string }): ReactNode {
  const terms = Array.from(
    new Set(
      query
        .trim()
        .split(/\s+/)
        .filter((term) => term.length >= 2)
    )
  );
  if (terms.length === 0) return text;

  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  const lowerTerms = terms.map((term) => term.toLowerCase());
  return text.split(pattern).map((part, index) =>
    lowerTerms.includes(part.toLowerCase()) ? (
      <mark key={index} className="rounded-sm bg-primary/20 px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

/** A short excerpt of the content centred on the first match, so the highlight is visible. */
export function getSearchSnippet(content: string, query: string, length = 160): string {
  const flat = content.replace(/\s+/g, " ").trim();
  if (flat.length <= length) return flat;
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length >= 2);
  const lower = flat.toLowerCase();
  const hit = terms.map((term) => lower.indexOf(term)).find((index) => index >= 0);
  if (hit === undefined) return `${flat.slice(0, length)}...`;
  const start = Math.max(0, hit - Math.floor(length / 3));
  const end = Math.min(flat.length, start + length);
  return `${start > 0 ? "..." : ""}${flat.slice(start, end)}${end < flat.length ? "..." : ""}`;
}
