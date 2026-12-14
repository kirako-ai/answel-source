"use client";

import type { ArticleLanguagesRecord, HelpCenterLanguage } from "../hooks/useArticleEditorConvex";

/** Language switcher of the article editor (#189): one tab per help center language. */

export const LANGUAGE_LABELS: Record<HelpCenterLanguage, string> = {
  en: "English",
  fr: "French",
  es: "Spanish",
  de: "German",
};

type LanguageState = {
  language: HelpCenterLanguage;
  isDefault: boolean;
  status: "published" | "draft" | "archived" | "missing";
  outdated: boolean;
};

export function describeArticleLanguages(
  languages: NonNullable<ArticleLanguagesRecord>,
  articleStatus: "draft" | "published" | "archived" | undefined
): LanguageState[] {
  return languages.languages.map((language) => {
    if (language === languages.defaultLanguage) {
      return { language, isDefault: true, status: articleStatus ?? "draft", outdated: false };
    }
    const translation = languages.translations.find((entry) => entry.language === language);
    return {
      language,
      isDefault: false,
      status: translation ? translation.status : "missing",
      outdated: translation?.outdated ?? false,
    };
  });
}

const STATUS_LABELS: Record<LanguageState["status"], string> = {
  published: "Published",
  draft: "Draft",
  archived: "Archived",
  missing: "Not translated",
};

const STATUS_CLASSES: Record<LanguageState["status"], string> = {
  published: "bg-green-100 text-green-800",
  draft: "bg-gray-100 text-gray-800",
  archived: "bg-amber-100 text-amber-800",
  missing: "bg-background text-gray-500 border border-dashed border-gray-300",
};

export function ArticleLanguageBar({
  languages,
  articleStatus,
  selected,
  onSelect,
}: {
  languages: NonNullable<ArticleLanguagesRecord>;
  articleStatus: "draft" | "published" | "archived" | undefined;
  selected: HelpCenterLanguage;
  onSelect: (language: HelpCenterLanguage) => void;
}): React.JSX.Element {
  const states = describeArticleLanguages(languages, articleStatus);
  return (
    <div
      role="tablist"
      aria-label="Article language"
      className="flex flex-wrap gap-2 mb-4"
      data-testid="article-language-bar"
    >
      {states.map((state) => {
        const isSelected = state.language === selected;
        return (
          <button
            key={state.language}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelect(state.language)}
            data-testid={`article-language-${state.language}`}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
              isSelected
                ? "border-primary bg-primary/5 font-medium"
                : "border-gray-200 bg-background hover:bg-gray-50"
            }`}
          >
            <span>
              {LANGUAGE_LABELS[state.language]}
              {state.isDefault ? " (default)" : ""}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLASSES[state.status]}`}>
              {STATUS_LABELS[state.status]}
            </span>
            {state.outdated && (
              <span
                className="rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-800"
                title="The article changed after this translation was last edited."
              >
                Outdated
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
