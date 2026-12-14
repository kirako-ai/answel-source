"use client";

import { useParams } from "next/navigation";
import { useAuthOptional } from "@/contexts/AuthContext";
import { Button } from "@answel/ui";
import { ArrowLeft, ThumbsUp, ThumbsDown, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { parseMarkdown } from "@/lib/parseMarkdown";
import { useHelpArticlePageConvex } from "../hooks/useHelpCenterConvex";
import { HelpPreviewSignInNotice } from "../HelpPreviewSignInNotice";

export default function ArticlePage() {
  const params = useParams();
  const auth = useAuthOptional();
  const slug = params.slug as string;
  const [localVote, setLocalVote] = useState<boolean | null>(null);
  const [renderedContent, setRenderedContent] = useState("");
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

  // One vote per reader and article, which they can change (#192)
  const currentVote = localVote ?? feedbackStats?.myVote ?? null;

  const handleFeedback = async (helpful: boolean) => {
    if (!publicArticleId || currentVote === helpful) return;
    setLocalVote(helpful);
    await submitFeedback({ articleId: publicArticleId, helpful });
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
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated || !workspaceId) {
    return <HelpPreviewSignInNotice />;
  }

  if (!article || article.status !== "published") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Article not found</h1>
          <p className="text-gray-500 mb-4">This article may have been unpublished or removed.</p>
          <Link href="/help">
            <Button>Back to Help Center</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-background border-b">
        <div className="container mx-auto px-4 py-4">
          <nav className="flex items-center gap-2 text-sm text-gray-500">
            <Link href="/help" className="hover:text-primary">
              Help Center
            </Link>
            {collection && (
              <>
                <span>/</span>
                <Link href={`/help?collection=${collection.slug}`} className="hover:text-primary">
                  {collection.name}
                </Link>
              </>
            )}
            <span>/</span>
            <span className="text-gray-900">{article.title}</span>
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        <Link href="/help" className="inline-flex items-center text-primary hover:underline mb-6">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Help Center
        </Link>

        <article className="bg-background rounded-lg border p-8">
          <h1 className="text-3xl font-bold mb-6">{article.title}</h1>

          <div
            className="prose prose-purple max-w-none"
            dangerouslySetInnerHTML={{ __html: renderedContent }}
          />

          <div className="mt-12 pt-8 border-t">
            <div className="text-center">
              {currentVote === null ? (
                <p className="text-gray-600 mb-4">Was this article helpful?</p>
              ) : (
                <p className="text-green-700 font-medium mb-4">Thank you for your feedback!</p>
              )}
              <div className="flex justify-center gap-4">
                <Button
                  variant={currentVote === true ? "default" : "outline"}
                  aria-pressed={currentVote === true}
                  onClick={() => handleFeedback(true)}
                  className="flex items-center gap-2"
                >
                  <ThumbsUp className="h-4 w-4" />
                  Yes
                </Button>
                <Button
                  variant={currentVote === false ? "default" : "outline"}
                  aria-pressed={currentVote === false}
                  onClick={() => handleFeedback(false)}
                  className="flex items-center gap-2"
                >
                  <ThumbsDown className="h-4 w-4" />
                  No
                </Button>
              </div>
              {feedbackStats && feedbackStats.total > 0 && (
                <p className="text-sm text-gray-400 mt-4">
                  {feedbackStats.helpful} of {feedbackStats.total} found this helpful
                </p>
              )}
            </div>
          </div>
        </article>

        <div className="mt-8 bg-primary/5 rounded-lg border border-primary/20 p-6 text-center">
          <MessageCircle className="h-8 w-8 mx-auto text-primary mb-3" />
          <h3 className="font-semibold text-primary mb-2">Still need help?</h3>
          <p className="text-primary/80 mb-4">Our support team is here to assist you</p>
          <Link href="/">
            <Button>Start a Conversation</Button>
          </Link>
        </div>
      </main>
    </div>
  );
}
