import type { Metadata } from "next";
import { Markdown } from "fumadocs-core/content/md";
import { remarkGfm } from "fumadocs-core/mdx-plugins";
import { legalDocs, loadLegalDoc, type LegalSlug } from "@/lib/legal";
import { siteUrl } from "@/lib/shared";
import "@/app/docs/docs.css";

export function legalMetadata(slug: LegalSlug): Metadata {
  const doc = legalDocs[slug];
  return {
    title: doc.title,
    description: doc.description,
    alternates: { canonical: `/${doc.slug}` },
  };
}

// A legal text from docs/juridique/, rendered as it was validated (lib/legal.ts).
export async function LegalPage({ slug }: { slug: LegalSlug }) {
  const doc = legalDocs[slug];
  const markdown = await loadLegalDoc(slug);
  return (
    <article className="site-container py-16 md:py-20">
      <div className="mx-auto max-w-[800px]">
        <p className="answel-label">Legal</p>
        <h1 className="mt-4 mb-10 text-[40px] leading-[1.05] font-medium tracking-[-0.04em]">
          {doc.title}
        </h1>
        {markdown ? (
          <div className="prose max-w-none [&_table]:block [&_table]:overflow-x-auto">
            <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
          </div>
        ) : (
          <p className="text-a-muted">
            This text is not part of the source code. Read it at{" "}
            <a
              className="text-a-accent underline underline-offset-2"
              href={`${siteUrl}/${doc.slug}`}
            >
              {`${siteUrl}/${doc.slug}`}
            </a>
            .
          </p>
        )}
      </div>
    </article>
  );
}
