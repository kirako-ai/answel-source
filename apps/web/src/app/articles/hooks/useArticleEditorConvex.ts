"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";
import type { InlineAudienceRule } from "@/lib/audienceRules";
import type { ArticleEditorId } from "../articlesAdminTypes";

type ArticleArgs = {
  id: ArticleEditorId;
};

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type ArticleAssetsArgs = WorkspaceArgs & {
  articleId: ArticleEditorId;
};

type ArticleRecord = {
  slug?: string;
  title: string;
  content: string;
  collectionId?: Id<"collections">;
  visibility?: "public" | "internal";
  tags?: string[];
  audienceRules?: unknown;
  status?: "draft" | "published" | "archived";
} | null;

type ArticleAssetRecord = {
  _id: Id<"articleAssets">;
  reference: string;
  fileName?: string;
};

type ArticleCollectionOption = {
  _id: Id<"collections">;
  name: string;
};

type UpdateArticleArgs = {
  id: ArticleEditorId;
  title: string;
  content: string;
  collectionId?: Id<"collections">;
  visibility: "public" | "internal";
  tags: string[];
  audienceRules?: InlineAudienceRule;
};

type PublishArticleArgs = {
  id: ArticleEditorId;
};

type GenerateAssetUploadUrlArgs = WorkspaceArgs;

type SaveAssetArgs = WorkspaceArgs & {
  articleId: ArticleEditorId;
  storageId: Id<"_storage">;
  fileName?: string;
};

type SaveAssetResult = {
  reference: string;
  fileName?: string;
};

type DeleteAssetArgs = WorkspaceArgs & {
  assetId: Id<"articleAssets">;
};

const ARTICLE_QUERY_REF = webQueryRef<ArticleArgs, ArticleRecord>("articles:get");
const ARTICLE_ASSETS_QUERY_REF = webQueryRef<ArticleAssetsArgs, ArticleAssetRecord[]>(
  "articles:listAssets"
);
const COLLECTIONS_QUERY_REF = webQueryRef<WorkspaceArgs, ArticleCollectionOption[]>(
  "collections:listHierarchy"
);

const UPDATE_ARTICLE_REF = webMutationRef<UpdateArticleArgs, null>("articles:update");
const PUBLISH_ARTICLE_REF = webMutationRef<PublishArticleArgs, null>("articles:publish");
const UNPUBLISH_ARTICLE_REF = webMutationRef<PublishArticleArgs, null>("articles:unpublish");
const ARCHIVE_ARTICLE_REF = webMutationRef<PublishArticleArgs, null>("articles:archive");
const GENERATE_ASSET_UPLOAD_URL_REF = webMutationRef<GenerateAssetUploadUrlArgs, string>(
  "articles:generateAssetUploadUrl"
);
const SAVE_ASSET_REF = webMutationRef<SaveAssetArgs, SaveAssetResult>("articles:saveAsset");
const DELETE_ASSET_REF = webMutationRef<DeleteAssetArgs, null>("articles:deleteAsset");

// Translations of the article (#189)
export type HelpCenterLanguage = "en" | "fr" | "es" | "de";

export type ArticleTranslationRecord = {
  language: HelpCenterLanguage;
  title: string;
  slug: string;
  content: string;
  status: "draft" | "published";
  updatedAt: number;
  publishedAt?: number;
  outdated: boolean;
};

export type ArticleLanguagesRecord = {
  defaultLanguage: HelpCenterLanguage;
  languages: HelpCenterLanguage[];
  articleContentUpdatedAt: number;
  translations: ArticleTranslationRecord[];
} | null;

type TranslationArgs = {
  articleId: Id<"articles">;
  language: HelpCenterLanguage;
};

type SaveTranslationArgs = TranslationArgs & {
  title: string;
  content: string;
};

const ARTICLE_TRANSLATIONS_QUERY_REF = webQueryRef<
  { articleId: ArticleEditorId },
  ArticleLanguagesRecord
>("articleTranslations:listForArticle");
const SAVE_TRANSLATION_REF = webMutationRef<SaveTranslationArgs, unknown>(
  "articleTranslations:save"
);
const PUBLISH_TRANSLATION_REF = webMutationRef<TranslationArgs, unknown>(
  "articleTranslations:publish"
);
const UNPUBLISH_TRANSLATION_REF = webMutationRef<TranslationArgs, unknown>(
  "articleTranslations:unpublish"
);
const REMOVE_TRANSLATION_REF = webMutationRef<TranslationArgs, unknown>(
  "articleTranslations:remove"
);

type UseArticleEditorConvexOptions = {
  articleId: ArticleEditorId;
  workspaceId?: Id<"workspaces"> | null;
};

export function useArticleEditorConvex({ articleId, workspaceId }: UseArticleEditorConvexOptions) {
  return {
    archiveArticle: useWebMutation(ARCHIVE_ARTICLE_REF),
    article: useWebQuery(ARTICLE_QUERY_REF, { id: articleId }),
    articleAssets: useWebQuery(
      ARTICLE_ASSETS_QUERY_REF,
      workspaceId ? { workspaceId, articleId } : "skip"
    ),
    collections: useWebQuery(COLLECTIONS_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    deleteAsset: useWebMutation(DELETE_ASSET_REF),
    generateAssetUploadUrl: useWebMutation(GENERATE_ASSET_UPLOAD_URL_REF),
    publishArticle: useWebMutation(PUBLISH_ARTICLE_REF),
    publishTranslation: useWebMutation(PUBLISH_TRANSLATION_REF),
    removeTranslation: useWebMutation(REMOVE_TRANSLATION_REF),
    saveAsset: useWebMutation(SAVE_ASSET_REF),
    saveTranslation: useWebMutation(SAVE_TRANSLATION_REF),
    translations: useWebQuery(ARTICLE_TRANSLATIONS_QUERY_REF, { articleId }),
    unpublishArticle: useWebMutation(UNPUBLISH_ARTICLE_REF),
    unpublishTranslation: useWebMutation(UNPUBLISH_TRANSLATION_REF),
    updateArticle: useWebMutation(UPDATE_ARTICLE_REF),
  };
}
