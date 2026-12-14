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
}

export const legalDocs = {
  terms: {
    slug: "terms",
    file: "conditions-generales.md",
    title: "Terms of Service",
    description: "The terms that govern the use of answel and the purchase of subscriptions.",
  },
  privacy: {
    slug: "privacy",
    file: "politique-de-confidentialite.md",
    title: "Privacy Policy",
    description: "How Kirako processes personal data in connection with answel.",
  },
  dpa: {
    slug: "dpa",
    file: "dpa.md",
    title: "Data Processing Agreement",
    description:
      "The data processing agreement (GDPR, article 28) between Kirako and answel customers.",
  },
  subprocessors: {
    slug: "subprocessors",
    file: "sous-traitants.md",
    title: "Sub-processors",
    description: "The providers that process data for answel, where, and under which safeguards.",
  },
  legal: {
    slug: "legal",
    file: "mentions-legales.md",
    title: "Legal notice",
    description: "Publisher, hosting and contact details for answel.com.",
  },
} satisfies Record<string, LegalDoc>;

export type LegalSlug = keyof typeof legalDocs;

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

export async function loadLegalDoc(slug: LegalSlug): Promise<string | null> {
  const doc: LegalDoc = legalDocs[slug];
  let raw: string;
  try {
    raw = await readFile(path.join(legalDir, doc.file), "utf8");
  } catch {
    return null;
  }
  const body = stripHeader(raw);
  return rewriteLinks(slug === "subprocessors" ? publicSubprocessors(body) : body);
}
