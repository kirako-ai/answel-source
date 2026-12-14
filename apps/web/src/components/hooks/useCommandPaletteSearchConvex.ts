"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

type ContactSearchArgs = {
  workspaceId: Id<"workspaces">;
  search: string;
  presence: "all";
  limit: number;
  offset: number;
};

type ContactSearchResult = {
  status: "ok" | "unauthenticated" | "forbidden";
  visitors: Array<{
    _id: Id<"visitors">;
    readableId?: string;
    name?: string;
    email?: string;
  }>;
};

type ArticleSearchArgs = {
  workspaceId: Id<"workspaces">;
};

type ArticleSearchItem = {
  _id: Id<"articles">;
  title: string;
  status: "draft" | "published" | "archived";
};

const CONTACT_SEARCH_QUERY_REF = webQueryRef<ContactSearchArgs, ContactSearchResult>(
  "visitors:listDirectory"
);
const ARTICLE_LIST_QUERY_REF = webQueryRef<ArticleSearchArgs, ArticleSearchItem[]>("articles:list");

const CONTACT_LIMIT = 5;

/** Live contacts and articles for the command palette. Nothing runs while it is closed. */
export function useCommandPaletteSearchConvex(
  workspaceId: Id<"workspaces"> | undefined,
  enabled: boolean,
  search: string
) {
  const active = enabled && Boolean(workspaceId) && search.length > 0;
  return {
    contactsResult: useWebQuery(
      CONTACT_SEARCH_QUERY_REF,
      active && workspaceId
        ? { workspaceId, search, presence: "all", limit: CONTACT_LIMIT, offset: 0 }
        : "skip"
    ),
    articles: useWebQuery(ARTICLE_LIST_QUERY_REF, active && workspaceId ? { workspaceId } : "skip"),
  };
}
