"use client";

import { useCallback, useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Alert, AlertDescription, Badge, Button, Card, Input } from "@answel/ui";
import { Archive, ArrowLeft, Eye, EyeOff, Save, Users } from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { getUncategorizedCollectionLabel } from "@answel/types";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import {
  toInlineAudienceRule,
  toInlineAudienceRuleFromBuilder,
  type InlineAudienceRule,
} from "@/lib/audienceRules";
import type { ArticleEditorId } from "../articlesAdminTypes";
import { useArticleEditorConvex, type HelpCenterLanguage } from "../hooks/useArticleEditorConvex";
import { ArticleStatsPanel } from "../ArticleStatsPanel";
import { getErrorMessage } from "@answel/web-shared";
import { appConfirm } from "@/lib/appConfirm";
import { ArticleLanguageBar } from "./ArticleLanguageBar";
import { ArticleTranslationEditor } from "./ArticleTranslationEditor";
import { ArticleMarkdownEditor } from "./ArticleMarkdownEditor";

export default function ArticleEditorPage() {
  const params = useParams();
  const { activeWorkspace } = useAuth();
  const articleId = params.id as ArticleEditorId;

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState<Id<"collections"> | undefined>();
  const [visibility, setVisibility] = useState<"public" | "internal">("public");
  const [tagsInput, setTagsInput] = useState("");
  const [audienceRules, setAudienceRules] = useState<InlineAudienceRule | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [removingAssetId, setRemovingAssetId] = useState<Id<"articleAssets"> | null>(null);
  // Translation shown in the editor, null for the article as written (#189)
  const [translationLanguage, setTranslationLanguage] = useState<HelpCenterLanguage | null>(null);
  const [translationHasChanges, setTranslationHasChanges] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedArticleIdRef = useRef<ArticleEditorId | null>(null);
  const {
    archiveArticle,
    article,
    articleAssets,
    collections,
    deleteAsset,
    generateAssetUploadUrl,
    publishArticle,
    publishTranslation,
    removeTranslation,
    saveAsset,
    saveTranslation,
    translations,
    unpublishArticle,
    unpublishTranslation,
    updateArticle,
  } = useArticleEditorConvex({
    articleId,
    workspaceId: activeWorkspace?._id,
  });

  useEffect(() => {
    if (!article || articleId == null) {
      return;
    }

    if (hydratedArticleIdRef.current === articleId && hasChanges) {
      return;
    }

    hydratedArticleIdRef.current = articleId;
    setTitle(article.title);
    setContent(article.content);
    setSelectedCollectionId(article.collectionId);
    setVisibility(article.visibility ?? "public");
    setTagsInput((article.tags ?? []).join(", "));
    setAudienceRules(toInlineAudienceRule(article.audienceRules));
  }, [article, articleId, hasChanges]);

  const handleSelectLanguage = async (language: HelpCenterLanguage) => {
    const next = language === translations?.defaultLanguage ? null : language;
    if (next === translationLanguage) {
      return;
    }
    if (
      translationHasChanges &&
      !(await appConfirm("Leave this translation? Your unsaved changes will be lost."))
    ) {
      return;
    }
    setTranslationHasChanges(false);
    setTranslationLanguage(next);
  };
  const handleTranslationDirtyChange = useCallback((dirty: boolean) => {
    setTranslationHasChanges(dirty);
  }, []);
  const isEditingTranslation = Boolean(translations && translationLanguage);

  const handleSave = async () => {
    if (!articleId) return;
    setIsSaving(true);
    try {
      await updateArticle({
        id: articleId,
        title: title.trim(),
        content,
        collectionId: selectedCollectionId,
        visibility,
        tags:
          visibility === "internal"
            ? tagsInput
                .split(",")
                .map((tag) => tag.trim())
                .filter(Boolean)
            : [],
        ...(audienceRules ? { audienceRules } : {}),
      });
      setHasChanges(false);
    } catch (error) {
      console.error("Failed to save article:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!article) return;
    if (article.status === "published") {
      await unpublishArticle({ id: articleId });
    } else {
      await publishArticle({ id: articleId });
    }
  };

  const handleArchive = async () => {
    await archiveArticle({ id: articleId });
    setHasChanges(false);
  };

  const handleTitleChange = (value: string) => {
    setTitle(value);
    setHasChanges(true);
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    setHasChanges(true);
  };

  const handleCollectionChange = (value: string) => {
    setSelectedCollectionId(value ? (value as Id<"collections">) : undefined);
    setHasChanges(true);
  };

  const handleVisibilityChange = (value: "public" | "internal") => {
    setVisibility(value);
    setHasChanges(true);
  };

  const handleAudienceRulesChange = (rules: AudienceRule | null) => {
    setAudienceRules(toInlineAudienceRuleFromBuilder(rules));
    setHasChanges(true);
  };

  const appendAssetReference = (reference: string, altText: string) => {
    const safeAlt = altText.replace(/\.(png|jpe?g|gif|webp|avif)$/i, "").replace(/[-_]+/g, " ");
    const snippet = `\n\n![${safeAlt}](${reference})\n`;
    setContent((current) => `${current}${snippet}`);
    setHasChanges(true);
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !activeWorkspace?._id) {
      return;
    }

    setAssetError(null);
    setIsUploadingImage(true);
    try {
      const uploadUrl = await generateAssetUploadUrl({ workspaceId: activeWorkspace._id });
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error("Image upload failed");
      }

      const uploadPayload = (await uploadResponse.json()) as { storageId?: Id<"_storage"> };
      if (!uploadPayload.storageId) {
        throw new Error("Upload response missing storage id");
      }

      const savedAsset = await saveAsset({
        workspaceId: activeWorkspace._id,
        articleId,
        storageId: uploadPayload.storageId,
        fileName: file.name,
      });
      appendAssetReference(savedAsset.reference, savedAsset.fileName ?? file.name);
    } catch (error) {
      console.error("Failed to upload article image:", error);
      setAssetError(getErrorMessage(error, "Failed to upload image."));
    } finally {
      setIsUploadingImage(false);
      if (uploadInputRef.current) {
        uploadInputRef.current.value = "";
      }
    }
  };

  const handleDeleteAsset = async (assetId: Id<"articleAssets">) => {
    if (!activeWorkspace?._id) {
      return;
    }
    setAssetError(null);
    setRemovingAssetId(assetId);
    try {
      await deleteAsset({
        workspaceId: activeWorkspace._id,
        assetId,
      });
    } catch (error) {
      console.error("Failed to delete article asset:", error);
      setAssetError(
        getErrorMessage(error, "Failed to delete image. Remove markdown references first.")
      );
    } finally {
      setRemovingAssetId(null);
    }
  };

  if (!article) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur">
        <div className="container mx-auto flex items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/articles">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-base font-medium tracking-[-0.01em]">
                {title.trim() || "Untitled article"}
              </span>
              <Badge
                variant="status"
                dotColor={
                  article.status === "published"
                    ? "open"
                    : article.status === "archived"
                      ? "snoozed"
                      : "neutral"
                }
              >
                {article.status}
              </Badge>
              <Badge variant="status" dotColor={visibility === "internal" ? "snoozed" : "neutral"}>
                {visibility === "internal" ? "Internal" : "Public"}
              </Badge>
              {hasChanges && (
                <span className="label-mono text-status-snoozed">Unsaved changes</span>
              )}
            </div>
          </div>
          <div className={`flex items-center gap-2 ${isEditingTranslation ? "hidden" : ""}`}>
            <Button
              variant="outline"
              size="sm"
              onClick={handleArchive}
              disabled={article.status === "archived"}
            >
              <Archive className="h-4 w-4 mr-2" />
              Archive
            </Button>
            <Button variant="outline" size="sm" onClick={handleTogglePublish}>
              {article.status === "published" ? (
                <>
                  <EyeOff className="h-4 w-4 mr-2" />
                  Move to Draft
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4 mr-2" />
                  Publish
                </>
              )}
            </Button>
            <Button size="sm" onClick={handleSave} disabled={isSaving || !hasChanges}>
              <Save className="h-4 w-4 mr-2" />
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        {translations && (
          <ArticleLanguageBar
            languages={translations}
            articleStatus={article.status}
            selected={translationLanguage ?? translations.defaultLanguage}
            onSelect={(language) => void handleSelectLanguage(language)}
          />
        )}
        {translations && translationLanguage && (
          <ArticleTranslationEditor
            key={translationLanguage}
            articleId={articleId as Id<"articles">}
            language={translationLanguage}
            defaultLanguage={translations.defaultLanguage}
            translation={translations.translations.find(
              (entry) => entry.language === translationLanguage
            )}
            original={{ title: article.title, content: article.content }}
            onDirtyChange={handleTranslationDirtyChange}
            saveTranslation={saveTranslation}
            publishTranslation={publishTranslation}
            unpublishTranslation={unpublishTranslation}
            removeTranslation={removeTranslation}
          />
        )}
        <div className={isEditingTranslation ? "hidden" : undefined}>
          <Card className="space-y-6 p-6">
            <div>
              <label className="label-mono mb-2 block text-muted-foreground">Title</label>
              <Input
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Article title"
                className="text-xl font-semibold"
              />
            </div>

            <div>
              <label className="label-mono mb-2 block text-muted-foreground">Collection</label>
              <select
                value={selectedCollectionId || ""}
                onChange={(e) => handleCollectionChange(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">{getUncategorizedCollectionLabel()}</option>
                {collections?.map((collection: NonNullable<typeof collections>[number]) => (
                  <option key={collection._id} value={collection._id}>
                    {collection.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="label-mono mb-2 block text-muted-foreground">Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => handleVisibilityChange(e.target.value as "public" | "internal")}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="public">Public help article</option>
                  <option value="internal">Internal knowledge article</option>
                </select>
              </div>
              <div>
                <label className="label-mono mb-2 block text-muted-foreground">
                  Tags {visibility === "internal" ? "" : "(optional)"}
                </label>
                <Input
                  value={tagsInput}
                  onChange={(e) => {
                    setTagsInput(e.target.value);
                    setHasChanges(true);
                  }}
                  placeholder="billing, enterprise, refunds"
                />
                <p className="text-xs text-muted-foreground mt-2">
                  Comma-separated tags help agents and AI find internal content quickly.
                </p>
              </div>
            </div>

            <ArticleMarkdownEditor
              value={content}
              onChange={handleContentChange}
              title={title}
              onTitleSuggest={handleTitleChange}
            />

            <div className="space-y-3 rounded-lg border border-border bg-surface-2 p-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-sm font-medium text-foreground">Images</p>
                  <p className="text-xs text-muted-foreground">
                    Upload an image to insert markdown like{" "}
                    <code className="font-mono">![alt](oc-asset://...)</code>
                  </p>
                </div>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.gif,.webp,.avif,image/png,image/jpeg,image/gif,image/webp,image/avif"
                  className="hidden"
                  onChange={handleImageUpload}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={isUploadingImage}
                >
                  {isUploadingImage ? "Uploading..." : "Upload Image"}
                </Button>
              </div>

              {assetError && (
                <Alert variant="destructive" className="px-3 py-2">
                  <AlertDescription className="text-foreground">{assetError}</AlertDescription>
                </Alert>
              )}

              {(articleAssets?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  {articleAssets?.map((asset: NonNullable<typeof articleAssets>[number]) => (
                    <div
                      key={asset._id}
                      className="flex items-center justify-between gap-2 rounded border border-border bg-background px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground truncate">
                          {asset.fileName}
                        </div>
                        <div className="text-xs text-muted-foreground font-mono truncate">
                          {asset.reference}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            appendAssetReference(asset.reference, asset.fileName ?? "image")
                          }
                        >
                          Insert
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteAsset(asset._id)}
                          disabled={removingAssetId === asset._id}
                          className="border-status-error/40 text-status-error hover:text-status-error"
                        >
                          {removingAssetId === asset._id ? "Deleting..." : "Delete"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card className="mt-6 p-6">
            <div className="flex items-center gap-2 mb-4">
              <Users className="h-5 w-5 text-muted-foreground" />
              <h3 className="font-medium text-foreground">
                {visibility === "internal" ? "Internal Visibility" : "Audience Targeting"}
              </h3>
            </div>
            {visibility === "internal" ? (
              <p className="text-sm text-muted-foreground">
                Internal articles stay out of the public help center and widget. Tags, search, inbox
                insertion, and AI settings determine how agents can find and use them.
              </p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground mb-4">
                  Control which visitors can see this article based on their attributes and
                  behavior.
                </p>
                <AudienceRuleBuilder
                  value={audienceRules}
                  onChange={handleAudienceRulesChange}
                  workspaceId={activeWorkspace?._id}
                  showSegmentSelector={false}
                />
              </>
            )}
          </Card>

          {article.visibility !== "internal" && (
            <ArticleStatsPanel
              workspaceId={activeWorkspace?._id}
              articleId={articleId as Id<"articles">}
            />
          )}

          <div className="mt-6 p-4 bg-primary/5 rounded-lg border border-primary/20">
            <h3 className="font-medium text-primary mb-2">Preview URL</h3>
            <p className="text-sm text-primary">
              {article.status === "published" && visibility === "public" ? (
                <a
                  href={`/help/${article.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  /help/{article.slug}
                </a>
              ) : (
                <span className="text-muted-foreground">
                  {visibility === "internal"
                    ? "Internal articles are available only inside agent-facing knowledge workflows."
                    : "Publish the article to get a public URL."}
                </span>
              )}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
