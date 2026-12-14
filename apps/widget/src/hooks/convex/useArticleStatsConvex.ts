import { useCallback, useEffect, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  useWidgetMutation,
  useWidgetQuery,
  widgetMutationRef,
  widgetQueryRef,
} from "../../lib/convex/hooks";

/** Help center statistics from the widget (#192): views, votes and searches. */

type VisitorArgs = {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors">;
  sessionToken: string;
};

type RecordResult = { recorded: boolean };

type FeedbackSummary = {
  helpful: number;
  notHelpful: number;
  total: number;
  myVote: boolean | null;
} | null;

const RECORD_VIEW_REF = widgetMutationRef<
  VisitorArgs & { articleId: Id<"articles"> },
  RecordResult
>("articleStats:recordView");
const RECORD_SEARCH_REF = widgetMutationRef<
  VisitorArgs & { query: string; resultCount: number },
  RecordResult
>("articleStats:recordSearch");
const SUBMIT_FEEDBACK_REF = widgetMutationRef<
  VisitorArgs & { articleId: Id<"articles">; helpful: boolean },
  RecordResult
>("articleStats:submitFeedback");
const FEEDBACK_SUMMARY_REF = widgetQueryRef<
  VisitorArgs & { articleId: Id<"articles"> },
  FeedbackSummary
>("articleStats:getFeedbackSummary");

// A search is recorded once the visitor stops typing for this long
export const SEARCH_RECORD_DELAY_MS = 1500;

// Last search recorded in this page, shared by the home and help center search boxes
let lastRecordedSearch: string | null = null;

function visitorArgs(
  workspaceId: Id<"workspaces"> | undefined,
  visitorId: Id<"visitors"> | null | undefined,
  sessionToken: string | null | undefined
): VisitorArgs | null {
  return workspaceId && visitorId && sessionToken ? { workspaceId, visitorId, sessionToken } : null;
}

/** Counts a view when an article is opened (the server counts once per visitor and day). */
export function useRecordArticleView(
  workspaceId: Id<"workspaces"> | undefined,
  visitorId: Id<"visitors"> | null | undefined,
  sessionToken: string | null | undefined,
  articleId: Id<"articles"> | null | undefined
) {
  const recordView = useWidgetMutation(RECORD_VIEW_REF);
  useEffect(() => {
    const args = visitorArgs(workspaceId, visitorId, sessionToken);
    if (!args || !articleId) return;
    recordView({ ...args, articleId }).catch(() => {
      // Statistics never interrupt reading
    });
  }, [recordView, workspaceId, visitorId, sessionToken, articleId]);
}

/** Records a settled search with its number of results. */
export function useRecordArticleSearch(
  workspaceId: Id<"workspaces"> | undefined,
  visitorId: Id<"visitors"> | null | undefined,
  sessionToken: string | null | undefined,
  query: string,
  resultCount: number | undefined
) {
  const recordSearch = useWidgetMutation(RECORD_SEARCH_REF);
  useEffect(() => {
    const args = visitorArgs(workspaceId, visitorId, sessionToken);
    const trimmed = query.trim();
    if (!args || trimmed.length < 2 || resultCount === undefined) return;
    const key = trimmed.toLowerCase();
    if (key === lastRecordedSearch) return;
    const timer = setTimeout(() => {
      lastRecordedSearch = key;
      recordSearch({ ...args, query: trimmed, resultCount }).catch(() => {});
    }, SEARCH_RECORD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [recordSearch, workspaceId, visitorId, sessionToken, query, resultCount]);
}

/** The visitor's helpful vote on an article and a function to cast or change it. */
export function useArticleFeedback(
  workspaceId: Id<"workspaces"> | undefined,
  visitorId: Id<"visitors"> | null | undefined,
  sessionToken: string | null | undefined,
  articleId: Id<"articles"> | null | undefined
) {
  const args = visitorArgs(workspaceId, visitorId, sessionToken);
  const summary = useWidgetQuery(
    FEEDBACK_SUMMARY_REF,
    args && articleId ? { ...args, articleId } : "skip"
  );
  const submit = useWidgetMutation(SUBMIT_FEEDBACK_REF);
  const [localVote, setLocalVote] = useState<{ articleId: string; helpful: boolean } | null>(null);

  const vote =
    localVote && localVote.articleId === articleId ? localVote.helpful : (summary?.myVote ?? null);

  const castVote = useCallback(
    (helpful: boolean) => {
      const current = visitorArgs(workspaceId, visitorId, sessionToken);
      if (!current || !articleId) return;
      setLocalVote({ articleId, helpful });
      submit({ ...current, articleId, helpful }).catch(() => {});
    },
    [submit, workspaceId, visitorId, sessionToken, articleId]
  );

  return { vote, castVote, canVote: Boolean(args && articleId) };
}
