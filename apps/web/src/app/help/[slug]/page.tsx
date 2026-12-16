"use client";

import { useParams } from "next/navigation";
import { useAuthOptional } from "@/contexts/AuthContext";
import { Button } from "@answel/ui";
import { getUncategorizedCollectionLabel } from "@answel/types";
import { ArrowLeft, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { parseMarkdown } from "@/lib/parseMarkdown";
import { useHelpArticlePageConvex } from "../hooks/useHelpCenterConvex";
import { HelpPreviewSignInNotice } from "../HelpPreviewSignInNotice";
import { ArticleFeedbackCard } from "../ArticleFeedbackCard";
import { ArticleToc, useArticleHeadings } from "../ArticleToc";

const ARTICLE_CONTENT_CLASS = [
  "max-w-none text-base leading-7 text-foreground",
  "[&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:text-lg [&_h3]:font-semibold",
  "[&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]",
  "[&_pre]:my-4 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border [&_pre]:bg-surface-2 [&_pre]:p-4",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_img]:my-4 [&_img]:max-w-full [&_img]:rounded-lg [&_img]:border [&_img]:border-border",
  "[&_hr]:my-8 [&_hr]:border-border",
].join(" ");

export default function ArticlePage() {
  const params = useParams();
  const auth = useAuthOptional();
  const slug = params.slug as string;
  const [localVote, setLocalVote] = useState<boolean | null>(null);
  const [renderedContent, setRenderedContent] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const isLoading = auth?.isLoading ?? false;
  // Admin preview of an article: members only. The public article is served at the help
  // center's own address (app/hc, #188).
  const workspaceId = isAuthenticated ? auth?.activeWorkspace?._id : undefined;
  const shouldFetchArticle = Boolean(workspaceId);
  const { article, collection, feedbackStats, submitFeedback } = useHelpArticlePageConvex(
    slug,
    shouldFetchArticle && workspaceId ? workspaceId : undefined
  );
  const publicArticleId =
    article && article.visibility !== "internal" ? article._id : null;
  const { headings, activeId } = useArticleHeadings(contentRef, renderedContent);
  const hasToc = headings.length >= 2;

  // One vote per reader and article, which they can change (#192)
  const currentVote = localVote ?? feedbackStats?.myVote ?? null;

  const handleFeedback = async (helpful: boolean) => {
    if (!publicArticleId || currentVote === helpful) return;
    setLocalVote(helpful);
    await submitFeedback({ articleId: publicArticleId, helpful });
  };

  const scrollToHeading = (id: string) => {
    const element = document.getElementById(id);
    if (!element) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", `#${id}`);
  };

  useEffect(() => {
    if (!article || article.status !== "published") {
      setRenderedContent("");
      return;
    }
    setRenderedContent(parseMarkdown(article.renderedContent ?? article.content));
  }, [article]);

  if (isLoading || (shouldFetchArticle && article === undefined)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated || !workspaceId) {
    return <HelpPreviewSignInNotice />;
  }

  if (!article || article.status !== "published") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="mb-2 text-2xl font-bold text-foreground">Article not found</h1>
          <p className="mb-4 text-muted-foreground">
            This article may have been unpublished or removed.
          </p>
          <Link href="/help">
            <Button>Back to Help Center</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-background">
        <div className="container mx-auto px-4 py-4">
          <nav className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link href="/help" className="hover:text-foreground">
              Help Center
            </Link>
            {collection ? (
              <>
                <span>/</span>
                <Link
                  href={`/help?collection=${collection.slug}`}
                  className="hover:text-foreground"
                >
                  {collection.name}
                </Link>
              </>
            ) : (
              <>
                <span>/</span>
                <span>{getUncategorizedCollectionLabel()}</span>
              </>
            )}
            <span>/</span>
            <span className="text-foreground">{article.title}</span>
          </nav>
        </div>
      </header>

      <main
        className={`container mx-auto px-4 py-8 ${hasToc ? "max-w-3xl xl:max-w-5xl" : "max-w-3xl"}`}
      >
        <div className={hasToc ? "xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10" : ""}>
          <div className="min-w-0">
            <Link
              href="/help"
              className="mb-6 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Help Center
            </Link>

            <article className="terminal-card rounded-lg p-8">
              <h1 className="mb-6 text-3xl font-bold tracking-tight text-foreground">
                {article.title}
              </h1>

              <div
                ref={contentRef}
                className={ARTICLE_CONTENT_CLASS}
                dangerouslySetInnerHTML={{ __html: renderedContent }}
              />

              <ArticleFeedbackCard
                currentVote={currentVote}
                onVote={handleFeedback}
                stats={feedbackStats}
              />
            </article>

            <div className="terminal-card mt-8 rounded-lg p-6 text-center">
              <MessageCircle className="mx-auto mb-3 h-8 w-8 text-primary" />
              <h3 className="mb-2 font-semibold text-foreground">Still need help?</h3>
              <p className="mb-4 text-muted-foreground">Our support team is here to assist you</p>
              <Link href="/">
                <Button>Start a Conversation</Button>
              </Link>
            </div>
          </div>

          {hasToc && (
            <aside className="hidden xl:block">
              <div className="pt-10">
                <ArticleToc headings={headings} activeId={activeId} onSelect={scrollToHeading} />
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
