"use client";

import { useEffect } from "react";
import { getHelpCenterViewerKey } from "@/app/help/helpCenterViewerKey";
import { recordArticleView, recordHelpCenterSearch } from "./actions";

/** Counts the page's view or search once loaded in a browser (#192). Renders nothing. */

export function ArticleViewRecorder({
  helpCenterSlug,
  articleSlug,
  language,
}: {
  helpCenterSlug: string;
  articleSlug: string;
  language?: string;
}): null {
  useEffect(() => {
    const viewerKey = getHelpCenterViewerKey();
    if (!viewerKey) return;
    recordArticleView(helpCenterSlug, articleSlug, language, viewerKey).catch(() => {
      // Statistics never interrupt reading
    });
  }, [helpCenterSlug, articleSlug, language]);
  return null;
}

export function SearchRecorder({
  helpCenterSlug,
  query,
  resultCount,
}: {
  helpCenterSlug: string;
  query: string;
  resultCount: number;
}): null {
  useEffect(() => {
    const viewerKey = getHelpCenterViewerKey();
    if (!viewerKey || query.trim().length < 2) return;
    recordHelpCenterSearch(helpCenterSlug, query, resultCount, viewerKey).catch(() => {});
  }, [helpCenterSlug, query, resultCount]);
  return null;
}
