"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  useWebMutation,
  useWebQuery,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";
import { getHelpCenterViewerKey } from "../helpCenterViewerKey";

type CollectionSummary = {
  _id: Id<"collections">;
  name: string;
  slug?: string;
  icon?: string;
  description?: string;
  publishedArticleCount: number;
};

type ArticleSearchResult = {
  _id: Id<"articles">;
  slug: string;
  title: string;
  content: string;
};

type PublicArticleRecord = {
  _id: Id<"articles">;
  slug: string;
  title: string;
};

type ArticleDetailRecord = {
  _id: Id<"articles">;
  slug: string;
  title: string;
  content: string;
  renderedContent?: string;
  status?: string;
  visibility?: string;
  collectionId?: Id<"collections">;
} | null;

type CollectionRecord = {
  _id: Id<"collections">;
  slug?: string;
  name: string;
} | null;

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type ArticleBySlugArgs = WorkspaceArgs & {
  slug: string;
};

type PublicCollectionsArgs = WorkspaceArgs & {
  publicOnly: true;
};

type ArticleSearchArgs = WorkspaceArgs & {
  query: string;
  publishedOnly: true;
  visibility: "public";
};

type ArticlesListArgs = WorkspaceArgs & {
  status: "published";
  visibility: "public";
};

type CollectionArgs = {
  id: Id<"collections">;
};

type ViewerArgs = WorkspaceArgs & {
  viewerKey: string;
};

type ArticleViewerArgs = ViewerArgs & {
  articleId: Id<"articles">;
};

type FeedbackSummary = {
  helpful: number;
  notHelpful: number;
  total: number;
  myVote: boolean | null;
} | null;

type RecordResult = { recorded: boolean };

const COLLECTIONS_LIST_QUERY_REF = webQueryRef<PublicCollectionsArgs, CollectionSummary[]>(
  "collections:listHierarchy"
);
const ARTICLES_SEARCH_QUERY_REF = webQueryRef<ArticleSearchArgs, ArticleSearchResult[]>(
  "articles:search"
);
const ARTICLES_LIST_QUERY_REF = webQueryRef<ArticlesListArgs, PublicArticleRecord[]>(
  "articles:list"
);
const ARTICLE_BY_SLUG_QUERY_REF = webQueryRef<ArticleBySlugArgs, ArticleDetailRecord>(
  "articles:get"
);
const COLLECTION_GET_QUERY_REF = webQueryRef<CollectionArgs, CollectionRecord>("collections:get");
const FEEDBACK_SUMMARY_QUERY_REF = webQueryRef<
  WorkspaceArgs & { articleId: Id<"articles">; viewerKey?: string },
  FeedbackSummary
>("articleStats:getFeedbackSummary");
const SUBMIT_ARTICLE_FEEDBACK_REF = webMutationRef<
  ArticleViewerArgs & { helpful: boolean },
  RecordResult
>("articleStats:submitFeedback");
const RECORD_ARTICLE_VIEW_REF = webMutationRef<ArticleViewerArgs, RecordResult>(
  "articleStats:recordView"
);
const RECORD_SEARCH_REF = webMutationRef<
  ViewerArgs & { query: string; resultCount: number },
  RecordResult
>("articleStats:recordSearch");

// A search is recorded once the reader stops typing for this long
const SEARCH_RECORD_DELAY_MS = 1500;

/** This browser's help center key, read after mount (statistics only, #192). */
function useViewerKey(): string | null {
  const [viewerKey, setViewerKey] = useState<string | null>(null);
  useEffect(() => {
    setViewerKey(getHelpCenterViewerKey());
  }, []);
  return viewerKey;
}

export function useHelpCenterPageConvex(workspaceId?: Id<"workspaces">, searchQuery?: string) {
  const viewerKey = useViewerKey();
  const recordSearch = useWebMutation(RECORD_SEARCH_REF);
  const lastRecordedSearch = useRef<string | null>(null);
  const searchResults = useWebQuery(
    ARTICLES_SEARCH_QUERY_REF,
    workspaceId && searchQuery && searchQuery.length >= 2
      ? { workspaceId, query: searchQuery, publishedOnly: true, visibility: "public" }
      : "skip"
  );
  const resultCount = searchResults?.length;

  useEffect(() => {
    const query = searchQuery?.trim() ?? "";
    if (!workspaceId || !viewerKey || query.length < 2 || resultCount === undefined) return;
    if (query.toLowerCase() === lastRecordedSearch.current) return;
    const timer = setTimeout(() => {
      lastRecordedSearch.current = query.toLowerCase();
      recordSearch({ workspaceId, viewerKey, query, resultCount }).catch(() => {});
    }, SEARCH_RECORD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [recordSearch, workspaceId, viewerKey, searchQuery, resultCount]);

  return {
    collections: useWebQuery(
      COLLECTIONS_LIST_QUERY_REF,
      workspaceId ? { workspaceId, publicOnly: true } : "skip"
    ),
    publishedArticles: useWebQuery(
      ARTICLES_LIST_QUERY_REF,
      workspaceId ? { workspaceId, status: "published", visibility: "public" } : "skip"
    ),
    searchResults,
  };
}

export function useHelpArticlePageConvex(slug: string, workspaceId?: Id<"workspaces">) {
  const viewerKey = useViewerKey();
  const article = useWebQuery(
    ARTICLE_BY_SLUG_QUERY_REF,
    workspaceId ? { slug, workspaceId } : "skip"
  );
  const publicArticleId =
    article && article.status === "published" && article.visibility !== "internal"
      ? (article._id as Id<"articles">)
      : null;
  const recordView = useWebMutation(RECORD_ARTICLE_VIEW_REF);
  const submit = useWebMutation(SUBMIT_ARTICLE_FEEDBACK_REF);

  useEffect(() => {
    if (!workspaceId || !viewerKey || !publicArticleId) return;
    recordView({ workspaceId, viewerKey, articleId: publicArticleId }).catch(() => {
      // Statistics never interrupt reading
    });
  }, [recordView, workspaceId, viewerKey, publicArticleId]);

  const submitFeedback = useCallback(
    async (args: { articleId: Id<"articles">; helpful: boolean }) => {
      if (!workspaceId || !viewerKey) return;
      await submit({ workspaceId, viewerKey, ...args });
    },
    [submit, workspaceId, viewerKey]
  );

  return {
    article,
    collection: useWebQuery(
      COLLECTION_GET_QUERY_REF,
      article?.collectionId ? { id: article.collectionId } : "skip"
    ),
    feedbackStats: useWebQuery(
      FEEDBACK_SUMMARY_QUERY_REF,
      workspaceId && publicArticleId
        ? { workspaceId, articleId: publicArticleId, ...(viewerKey ? { viewerKey } : {}) }
        : "skip"
    ),
    submitFeedback,
  };
}
