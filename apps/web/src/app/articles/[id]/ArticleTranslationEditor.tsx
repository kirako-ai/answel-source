"use client";

import { useEffect, useState } from "react";
import { appConfirm } from "@/lib/appConfirm";
import { Button, Input } from "@answel/ui";
import { getErrorMessage } from "@answel/web-shared";
import { Eye, EyeOff, Save, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import type { ArticleTranslationRecord, HelpCenterLanguage } from "../hooks/useArticleEditorConvex";
import { LANGUAGE_LABELS } from "./ArticleLanguageBar";

type TranslationArgs = { articleId: Id<"articles">; language: HelpCenterLanguage };

/**
 * Editor of one translation of an article (#189). The article as written stays the reference:
 * its text is shown beside the translation, and a translation older than its last change is
 * flagged as outdated.
 */
export function ArticleTranslationEditor({
  articleId,
  language,
  defaultLanguage,
  translation,
  original,
  onDirtyChange,
  saveTranslation,
  publishTranslation,
  unpublishTranslation,
  removeTranslation,
}: {
  articleId: Id<"articles">;
  language: HelpCenterLanguage;
  defaultLanguage: HelpCenterLanguage;
  translation: ArticleTranslationRecord | undefined;
  original: { title: string; content: string };
  onDirtyChange: (dirty: boolean) => void;
  saveTranslation: (args: TranslationArgs & { title: string; content: string }) => Promise<unknown>;
  publishTranslation: (args: TranslationArgs) => Promise<unknown>;
  unpublishTranslation: (args: TranslationArgs) => Promise<unknown>;
  removeTranslation: (args: TranslationArgs) => Promise<unknown>;
}): React.JSX.Element {
  const [title, setTitle] = useState(translation?.title ?? "");
  const [content, setContent] = useState(translation?.content ?? "");
  const [hasChanges, setHasChanges] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shows what is stored while nothing is being edited. The parent remounts this editor for
  // each language (key).
  const storedTitle = translation?.title ?? "";
  const storedContent = translation?.content ?? "";
  useEffect(() => {
    if (hasChanges) {
      return;
    }
    setTitle(storedTitle);
    setContent(storedContent);
  }, [storedTitle, storedContent, hasChanges]);

  useEffect(() => {
    onDirtyChange(hasChanges);
  }, [hasChanges, onDirtyChange]);

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setError(null);
    setIsBusy(true);
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(getErrorMessage(actionError, fallback));
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const handleSave = async () => {
    const saved = await run(
      () => saveTranslation({ articleId, language, title, content }),
      "Failed to save the translation."
    );
    if (saved) {
      setHasChanges(false);
    }
  };

  const handleTogglePublish = async () => {
    await run(
      () =>
        translation?.status === "published"
          ? unpublishTranslation({ articleId, language })
          : publishTranslation({ articleId, language }),
      "Failed to change the translation status."
    );
  };

  const handleRemove = async () => {
    const confirmed = await appConfirm({
      title: "Delete translation",
      message: `Delete the ${LANGUAGE_LABELS[language]} translation of this article?`,
      confirmText: "Delete",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    const removed = await run(
      () => removeTranslation({ articleId, language }),
      "Failed to delete the translation."
    );
    if (removed) {
      setHasChanges(false);
      setTitle("");
      setContent("");
    }
  };

  const languageName = LANGUAGE_LABELS[language];

  return (
    <div
      className="bg-background rounded-lg border p-6 space-y-6"
      data-testid="article-translation-editor"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{languageName} translation</h2>
          <p className="text-sm text-gray-500">
            {translation
              ? translation.status === "published"
                ? "Published: visitors reading in this language see it."
                : "Draft: visitors reading in this language still see the article as written."
              : `Not translated yet: visitors reading in ${languageName} see the article in ${LANGUAGE_LABELS[defaultLanguage]}.`}
          </p>
          {hasChanges && <span className="text-sm text-orange-700">Unsaved changes</span>}
        </div>
        <div className="flex items-center gap-2">
          {translation && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRemove()}
              disabled={isBusy}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </Button>
          )}
          {translation && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleTogglePublish()}
              disabled={isBusy || hasChanges}
            >
              {translation.status === "published" ? (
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
          )}
          <Button
            size="sm"
            onClick={() => void handleSave()}
            disabled={isBusy || !hasChanges || title.trim().length === 0}
          >
            <Save className="h-4 w-4 mr-2" />
            {translation ? "Save" : "Create Translation"}
          </Button>
        </div>
      </div>

      {translation?.outdated && (
        <div
          className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-800"
          role="status"
        >
          The article in {LANGUAGE_LABELS[defaultLanguage]} changed after this translation was last
          edited. Review it and save to mark it up to date.
        </div>
      )}
      {error && (
        <div
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="translation-title" className="block text-sm font-medium text-gray-700 mb-2">
          Title
        </label>
        <Input
          id="translation-title"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setHasChanges(true);
          }}
          placeholder={original.title}
          className="text-xl font-semibold"
        />
        {translation && (
          <p className="text-xs text-gray-500 mt-2">
            Address:{" "}
            <span className="font-mono">
              /{language}/articles/{translation.slug}
            </span>
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <label
            htmlFor="translation-content"
            className="block text-sm font-medium text-gray-700 mb-2"
          >
            Content ({languageName})
          </label>
          <textarea
            id="translation-content"
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              setHasChanges(true);
            }}
            placeholder="Write the translated content here..."
            className="w-full h-96 px-4 py-3 border rounded-md focus:outline-none focus:ring-2 focus:ring-primary resize-none font-mono text-sm"
          />
          <p className="text-xs text-gray-500 mt-2">Supports Markdown formatting</p>
        </div>
        <div>
          <p className="block text-sm font-medium text-gray-700 mb-2">
            Original ({LANGUAGE_LABELS[defaultLanguage]})
          </p>
          <div className="h-96 overflow-auto rounded-md border bg-gray-50 px-4 py-3 font-mono text-sm whitespace-pre-wrap text-gray-700">
            <p className="font-semibold mb-2">{original.title}</p>
            {original.content}
          </div>
        </div>
      </div>
    </div>
  );
}
