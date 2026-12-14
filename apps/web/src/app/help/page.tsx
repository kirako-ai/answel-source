"use client";

import { useState } from "react";
import { useAuthOptional } from "@/contexts/AuthContext";
import { Input } from "@answel/ui";
import { Search, FileText, FolderOpen } from "lucide-react";
import Link from "next/link";
import { useHelpCenterPageConvex } from "./hooks/useHelpCenterConvex";
import { HelpPreviewSignInNotice } from "./HelpPreviewSignInNotice";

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
    <div className="min-h-screen bg-gradient-to-b from-primary/5 to-background">
      <header className="bg-primary text-primary-foreground py-16">
        <div className="container mx-auto px-4 text-center">
          <h1 className="text-4xl font-bold mb-4">Help Center</h1>
          <p className="text-primary-foreground/80 mb-8 text-lg">Find answers to your questions</p>
          <div className="max-w-xl mx-auto relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <Input
              placeholder="Search for articles..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-12 py-3 text-lg bg-background text-gray-900"
            />
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12">
        {searchQuery.length >= 2 ? (
          <div>
            <h2 className="text-xl font-semibold mb-6">
              Search results for &ldquo;{searchQuery}&rdquo;
            </h2>
            {searchResults?.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="h-12 w-12 mx-auto text-gray-400 mb-4" />
                <p className="text-gray-500">No articles found</p>
              </div>
            ) : (
              <div className="space-y-4">
                {searchResults?.map((article: NonNullable<typeof searchResults>[number]) => (
                  <Link
                    key={article._id}
                    href={`/help/${article.slug}`}
                    className="block bg-background border rounded-lg p-4 hover:shadow-md transition-shadow"
                  >
                    <h3 className="font-medium text-primary hover:underline">{article.title}</h3>
                    <p className="text-gray-500 text-sm mt-1 line-clamp-2">
                      {article.content.substring(0, 150)}...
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
                      className="bg-background border rounded-lg p-6 hover:shadow-md transition-shadow"
                    >
                      <div className="flex items-center gap-4 mb-3">
                        <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-2xl">
                          {collection.icon || "📁"}
                        </div>
                        <div>
                          <h3 className="font-semibold text-lg">{collection.name}</h3>
                          <p className="text-sm text-gray-500">
                            {collection.publishedArticleCount} article
                            {collection.publishedArticleCount !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </div>
                      {collection.description && (
                        <p className="text-gray-600 text-sm">{collection.description}</p>
                      )}
                    </Link>
                  )
                )}
              </div>
            ) : (
              <div className="text-center py-12">
                <FolderOpen className="h-12 w-12 mx-auto text-gray-400 mb-4" />
                <h3 className="text-lg font-medium mb-2">No articles yet</h3>
                <p className="text-gray-500">Check back soon for helpful articles</p>
              </div>
            )}

            {publishedArticles && publishedArticles.length > 0 && (
              <div className="mt-12">
                <h2 className="text-xl font-semibold mb-6">All Articles</h2>
                <div className="space-y-3">
                  {publishedArticles.map(
                    (article: NonNullable<typeof publishedArticles>[number]) => (
                      <Link
                        key={article._id}
                        href={`/help/${article.slug}`}
                        className="block bg-background border rounded-lg p-4 hover:shadow-md transition-shadow"
                      >
                        <h3 className="font-medium text-primary hover:underline">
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
