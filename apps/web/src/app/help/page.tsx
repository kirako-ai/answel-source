"use client";

import { useState } from "react";
import { useAuthOptional } from "@/contexts/AuthContext";
import { FileText, FolderOpen } from "lucide-react";
import Link from "next/link";
import { useHelpCenterPageConvex } from "./hooks/useHelpCenterConvex";
import { HelpPreviewSignInNotice } from "./HelpPreviewSignInNotice";
import { HelpSearchBox } from "./HelpSearchBox";
import { HighlightedText, getSearchSnippet } from "./HighlightedText";

export default function HelpCenterPage() {
  const auth = useAuthOptional();
  const [searchQuery, setSearchQuery] = useState("");
  // Admin preview of the help center: members only. The public help center is served at
  // its own address (app/hc, #188).
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const isLoading = auth?.isLoading ?? false;
  const workspaceId = isAuthenticated ? auth?.activeWorkspace?._id : undefined;
  const { collections, publishedArticles, searchResults } = useHelpCenterPageConvex(
    workspaceId,
    searchQuery
  );

  const collectionsWithArticles = collections?.filter(
    (c: NonNullable<typeof collections>[number]) => c.publishedArticleCount > 0
  );

  if (!isLoading && !isAuthenticated) {
    return <HelpPreviewSignInNotice />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="terminal-glow border-b border-border py-16">
        <div className="container mx-auto px-4 text-center">
          <h1 className="mb-3 text-4xl font-bold tracking-tight">Help Center</h1>
          <p className="mb-8 text-lg text-muted-foreground">Find answers to your questions</p>
          <HelpSearchBox value={searchQuery} onChange={setSearchQuery} />
        </div>
      </header>

      <main className="container mx-auto px-4 py-12">
        {searchQuery.length >= 2 ? (
          <div>
            <h2 className="mb-6 text-xl font-semibold">
              Search results for &ldquo;{searchQuery}&rdquo;
            </h2>
            {searchResults?.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
                <p className="text-muted-foreground">No articles found</p>
              </div>
            ) : (
              <div className="space-y-4">
                {searchResults?.map((article: NonNullable<typeof searchResults>[number]) => (
                  <Link
                    key={article._id}
                    href={`/help/${article.slug}`}
                    className="terminal-card terminal-card-interactive block rounded-lg p-4"
                  >
                    <h3 className="font-medium text-foreground">
                      <HighlightedText text={article.title} query={searchQuery} />
                    </h3>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      <HighlightedText
                        text={getSearchSnippet(article.content, searchQuery)}
                        query={searchQuery}
                      />
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {collectionsWithArticles && collectionsWithArticles.length > 0 ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {collectionsWithArticles.map(
                  (collection: NonNullable<typeof collectionsWithArticles>[number]) => (
                    <Link
                      key={collection._id}
                      href={`/help?collection=${collection.slug}`}
                      className="terminal-card terminal-card-interactive rounded-lg p-6"
                    >
                      <div className="flex items-center gap-4 mb-3">
                        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-surface-2 text-2xl">
                          {collection.icon || "📁"}
                        </div>
                        <div>
                          <h3 className="font-semibold text-lg">{collection.name}</h3>
                          <p className="text-sm text-muted-foreground">
                            {collection.publishedArticleCount} article
                            {collection.publishedArticleCount !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </div>
                      {collection.description && (
                        <p className="text-sm text-muted-foreground">{collection.description}</p>
                      )}
                    </Link>
                  )
                )}
              </div>
            ) : (
              <div className="text-center py-12">
                <FolderOpen className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
                <h3 className="mb-2 text-lg font-medium">No articles yet</h3>
                <p className="text-muted-foreground">Check back soon for helpful articles</p>
              </div>
            )}

            {publishedArticles && publishedArticles.length > 0 && (
              <div className="mt-12">
                <h2 className="mb-6 text-xl font-semibold">All Articles</h2>
                <div className="space-y-3">
                  {publishedArticles.map(
                    (article: NonNullable<typeof publishedArticles>[number]) => (
                      <Link
                        key={article._id}
                        href={`/help/${article.slug}`}
                        className="terminal-card terminal-card-interactive block rounded-lg p-4"
                      >
                        <h3 className="font-medium text-foreground">
                          {article.title}
                        </h3>
                      </Link>
                    )
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
