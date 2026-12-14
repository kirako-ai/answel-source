"use server";

import type { Id } from "@answel/convex/dataModel";
import { runServerMutation, serverMutationRef } from "@/lib/convex/server";
import { fetchHelpCenter, fetchHelpCenterArticle } from "@/lib/helpCenter/data";

/**
 * Statistics of the public help center (#192): views, votes and searches, counted per browser
 * key (see app/help/helpCenterViewerKey.ts). The article is looked up through the public query
 * first, so only published public articles of a public help center count.
 */

type ViewerArgs = { workspaceId: Id<"workspaces">; viewerKey: string };
type RecordResult = { recorded: boolean };

const SUBMIT_ARTICLE_FEEDBACK_REF = serverMutationRef<
  ViewerArgs & { articleId: Id<"articles">; helpful: boolean },
  RecordResult
>("articleStats:submitFeedback");
const RECORD_ARTICLE_VIEW_REF = serverMutationRef<
  ViewerArgs & { articleId: Id<"articles"> },
  RecordResult
>("articleStats:recordView");
const RECORD_SEARCH_REF = serverMutationRef<
  ViewerArgs & { query: string; resultCount: number },
  RecordResult
>("articleStats:recordSearch");

const isOptionalString = (value: unknown) => value === undefined || typeof value === "string";

async function findPublicArticle(
  helpCenterSlug: unknown,
  articleSlug: unknown,
  language: unknown,
  viewerKey: unknown
) {
  if (
    typeof helpCenterSlug !== "string" ||
    typeof articleSlug !== "string" ||
    typeof viewerKey !== "string" ||
    !isOptionalString(language)
  ) {
    return null;
  }
  // A translation's slug only exists in its language (#189)
  const data = await fetchHelpCenterArticle(
    helpCenterSlug,
    articleSlug,
    language as string | undefined
  );
  if (!data?.article || data.helpCenter.accessPolicy !== "public") {
    return null;
  }
  return { workspaceId: data.helpCenter.workspaceId, articleId: data.article._id, viewerKey };
}

/** "Was this article helpful?" */
export async function submitArticleFeedback(
  helpCenterSlug: string,
  articleSlug: string,
  helpful: boolean,
  language: string | undefined,
  viewerKey: string
): Promise<{ ok: boolean }> {
  const target = await findPublicArticle(helpCenterSlug, articleSlug, language, viewerKey);
  if (!target || typeof helpful !== "boolean") {
    return { ok: false };
  }
  await runServerMutation(SUBMIT_ARTICLE_FEEDBACK_REF, { ...target, helpful });
  return { ok: true };
}

/** One view of an article, counted once per browser and day. */
export async function recordArticleView(
  helpCenterSlug: string,
  articleSlug: string,
  language: string | undefined,
  viewerKey: string
): Promise<{ ok: boolean }> {
  const target = await findPublicArticle(helpCenterSlug, articleSlug, language, viewerKey);
  if (!target) {
    return { ok: false };
  }
  await runServerMutation(RECORD_ARTICLE_VIEW_REF, target);
  return { ok: true };
}

/** A search of the public help center, with its number of results. */
export async function recordHelpCenterSearch(
  helpCenterSlug: string,
  query: string,
  resultCount: number,
  viewerKey: string
): Promise<{ ok: boolean }> {
  if (
    typeof helpCenterSlug !== "string" ||
    typeof query !== "string" ||
    typeof viewerKey !== "string" ||
    !Number.isInteger(resultCount)
  ) {
    return { ok: false };
  }
  const helpCenter = await fetchHelpCenter(helpCenterSlug);
  if (!helpCenter || helpCenter.accessPolicy !== "public") {
    return { ok: false };
  }
  await runServerMutation(RECORD_SEARCH_REF, {
    workspaceId: helpCenter.workspaceId,
    viewerKey,
    query,
    resultCount,
  });
  return { ok: true };
}
