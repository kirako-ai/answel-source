import type { GenericDatabaseReader } from "convex/server";
import type { DataModel } from "../_generated/dataModel";

export function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const MAX_SLUG_ATTEMPTS = 100;

export async function ensureUniqueSlug(
  db: GenericDatabaseReader<DataModel>,
  table: "articles" | "collections",
  workspaceId: string,
  baseSlug: string,
  excludeId?: string
): Promise<string> {
  let slug = baseSlug;
  for (let counter = 1; counter <= MAX_SLUG_ATTEMPTS; counter++) {
    const existing = await db
      .query(table)
      .withIndex("by_slug", (q: any) => q.eq("workspaceId", workspaceId).eq("slug", slug))
      .first();
    if (!existing || (excludeId && existing._id === excludeId)) return slug;
    slug = `${baseSlug}-${counter}`;
  }
  throw new Error(`Could not generate unique slug after ${MAX_SLUG_ATTEMPTS} attempts`);
}

export function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "...",
  ndash: "-",
  mdash: "-",
  laquo: '"',
  raquo: '"',
  euro: "€",
  copy: "©",
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const value =
        code[1] === "x" || code[1] === "X"
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff
        ? String.fromCodePoint(value)
        : entity;
    }
    return NAMED_HTML_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

/** Readable plain text from an e-mail's HTML body: line breaks kept, tags and entities removed. */
export function htmlToPlainText(html: string): string {
  const text = html
    .replace(/<(head|style|script|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]*\n[ \t]*/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/?(p|div|tr|table|ul|ol|blockquote|h[1-6]|pre|section|article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeHtmlEntities(text)
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The text stored as an inbound e-mail's message: its text part, else its HTML as text. */
export function inboundEmailContent(textBody?: string, htmlBody?: string): string {
  const text = textBody?.replace(/\r\n?/g, "\n").trim();
  if (text) {
    return text;
  }
  return htmlBody ? htmlToPlainText(htmlBody) : "";
}
