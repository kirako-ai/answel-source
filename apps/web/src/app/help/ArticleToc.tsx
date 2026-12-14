"use client";

import { useEffect, useState, type RefObject } from "react";
import { cn } from "@answel/ui";

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

/**
 * Reads the h2/h3 headings of the rendered article, gives each a stable id when it has
 * none, and tracks which one is currently at the top of the viewport.
 */
export function useArticleHeadings(
  contentRef: RefObject<HTMLElement | null>,
  html: string
): { headings: TocHeading[]; activeId: string | null } {
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) {
      setHeadings([]);
      return;
    }
    const used = new Set<string>();
    const found: TocHeading[] = [];
    root.querySelectorAll<HTMLHeadingElement>("h2, h3").forEach((element) => {
      const text = element.textContent?.trim() ?? "";
      if (!text) return;
      let id = element.id;
      if (!id) {
        const base = slugify(text);
        id = base;
        for (let n = 2; used.has(id) || document.getElementById(id); n += 1) id = `${base}-${n}`;
        element.id = id;
      }
      used.add(id);
      element.classList.add("scroll-mt-24");
      found.push({ id, text, level: element.tagName === "H2" ? 2 : 3 });
    });
    setHeadings(found);
    setActiveId(found[0]?.id ?? null);
  }, [contentRef, html]);

  useEffect(() => {
    if (headings.length < 2 || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = headings.find((heading) => visible.has(heading.id));
        if (first) setActiveId(first.id);
      },
      { rootMargin: "-80px 0px -65% 0px" }
    );
    headings.forEach((heading) => {
      const element = document.getElementById(heading.id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [headings]);

  return { headings, activeId };
}

export function ArticleToc({
  headings,
  activeId,
  onSelect,
}: {
  headings: TocHeading[];
  activeId: string | null;
  onSelect: (id: string) => void;
}): React.JSX.Element {
  return (
    <nav aria-label="On this page" data-testid="article-toc" className="sticky top-24">
      <p className="mb-3 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
        On this page
      </p>
      <ul className="space-y-1 border-l border-border">
        {headings.map((heading) => {
          const active = heading.id === activeId;
          return (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                aria-current={active ? "location" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onSelect(heading.id);
                }}
                className={cn(
                  "-ml-px block border-l py-1 text-sm leading-snug transition-colors",
                  heading.level === 3 ? "pl-6" : "pl-3",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {heading.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
