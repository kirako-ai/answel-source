import { readFile } from "node:fs/promises";
import path from "node:path";

/*
 * Legal pages of answel.com, read at build time from the texts validated by Kirako's lawyer
 * (docs/juridique/, decision of 2026-12-09). They stay the single source: this file only removes
 * the internal header of each text and points its links to the site's pages.
 *
 * docs/juridique/ is left out of the public source mirror (decision of 2026-12-10). Built from
 * the mirror, a page links to its published version instead of failing the build.
 */

export interface LegalDoc {
  slug: string;
  file: string;
  title: string;
  description: string;
  /** ISO date (YYYY-MM-DD) of the latest substantive update to the legal text. */
  lastUpdated: string;
}

export interface LoadedLegalDoc {
  markdown: string;
  lastUpdatedIso: string;
  lastUpdatedLabel: string;
}

export const legalDocs = {
  terms: {
    slug: "terms",
    file: "conditions-generales.md",
    title: "Terms of Service",
    description: "The terms that govern the use of answel and the purchase of subscriptions.",
    lastUpdated: "2026-12-14",
  },
  privacy: {
    slug: "privacy",
    file: "politique-de-confidentialite.md",
    title: "Privacy Policy",
    description: "How Kirako processes personal data in connection with answel.",
    lastUpdated: "2026-12-16",
  },
  dpa: {
    slug: "dpa",
    file: "dpa.md",
    title: "Data Processing Agreement",
    description:
      "The data processing agreement (GDPR, article 28) between Kirako and answel customers.",
    lastUpdated: "2026-12-14",
  },
  subprocessors: {
    slug: "subprocessors",
    file: "sous-traitants.md",
    title: "Sub-processors",
    description: "The providers that process data for answel, where, and under which safeguards.",
    lastUpdated: "2026-12-16",
  },
  legal: {
    slug: "legal",
    file: "mentions-legales.md",
    title: "Legal notice",
    description: "Publisher, hosting and contact details for answel.com.",
    lastUpdated: "2026-12-13",
  },
} satisfies Record<string, LegalDoc>;

export type LegalSlug = keyof typeof legalDocs;

const legalDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function formatLegalDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? isoDate : legalDateFormatter.format(parsed);
}

const LAST_UPDATED_LINE = /^Last updated:\s*(.+?)\.?\s*$/i;

function extractLastUpdated(
  markdown: string,
  fallbackIso: string
): { markdown: string; lastUpdatedIso: string; lastUpdatedLabel: string } {
  const lines = markdown.split("\n");
  let extractedLabel: string | null = null;
  const kept: string[] = [];

  for (const line of lines) {
    const match = LAST_UPDATED_LINE.exec(line.trim());
    if (match) {
      extractedLabel = match[1].trim();
      continue;
    }
    kept.push(line);
  }

  const cleaned = kept.join("\n").trimEnd();
  if (!extractedLabel) {
    return {
      markdown: cleaned,
      lastUpdatedIso: fallbackIso,
      lastUpdatedLabel: formatLegalDate(fallbackIso),
    };
  }

  const parsedMs = Date.parse(`${extractedLabel} UTC`);
  const lastUpdatedIso = Number.isNaN(parsedMs)
    ? fallbackIso
    : new Date(parsedMs).toISOString().slice(0, 10);

  return {
    markdown: cleaned,
    lastUpdatedIso,
    lastUpdatedLabel: extractedLabel,
  };
}

const legalDir = path.join(process.cwd(), "../../docs/juridique");

// Links between the texts are written as file names: they become the site's paths.
const linkTargets: Record<string, string> = Object.fromEntries(
  Object.values(legalDocs).map((doc) => [doc.file, `/${doc.slug}`])
);

function rewriteLinks(markdown: string): string {
  return markdown.replace(/\]\(([a-z-]+\.md)\)/g, (match, file: string) =>
    linkTargets[file] ? `](${linkTargets[file]})` : match
  );
}

// Drops the title and the internal header (version, notes): everything up to the first "---".
function stripHeader(markdown: string): string {
  const lines = markdown.split("\n");
  const rule = lines.findIndex((line) => line.trim() === "---");
  return rule === -1 ? lines.slice(1).join("\n") : lines.slice(rule + 1).join("\n");
}

/*
 * The sub-processors file mixes the public lists with internal sources and notes. Its public
 * page shows each part's introduction and summary table, and the names of the part B providers
 * (as the file itself plans: "The public page will only show the columns useful to customers").
 */
function publicSubprocessors(markdown: string): string {
  const out: string[] = [];
  let keep = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("## ")) {
      keep = true;
      out.push(line);
      continue;
    }
    const provider = /^### B\.\d+\.\s+(.*)$/.exec(line);
    if (provider) {
      keep = false;
      out.push(`- ${provider[1]}`);
      continue;
    }
    if (line.startsWith("### ") || line.trim() === "---") {
      keep = false;
      continue;
    }
    if (keep) out.push(line);
  }
  return out.join("\n");
}

export async function loadLegalDoc(slug: LegalSlug): Promise<LoadedLegalDoc | null> {
  const doc: LegalDoc = legalDocs[slug];
  let raw: string;
  try {
    raw = await readFile(path.join(legalDir, doc.file), "utf8");
  } catch {
    return null;
  }
  const body = stripHeader(raw);
  const publicBody = rewriteLinks(slug === "subprocessors" ? publicSubprocessors(body) : body);
  return extractLastUpdated(publicBody, doc.lastUpdated);
}
