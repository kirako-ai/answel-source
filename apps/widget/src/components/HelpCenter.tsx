import { useCallback, useEffect, useMemo, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import { Search, Book, ChevronLeft, FileText } from "../icons";
import { Card, Row, TextField } from "./ui";
import { toPlainTextExcerpt } from "../utils/parseMarkdown";
import { useT, useTn, type Translate } from "../i18n";

interface Article {
  _id: Id<"articles">;
  title: string;
  content: string;
  collectionId?: Id<"collections">;
  order?: number;
}

interface Collection {
  _id: Id<"collections">;
  name: string;
  parentId?: Id<"collections">;
  description?: string;
}

interface HelpCenterProps {
  articleSearchQuery: string;
  onSearchChange: (query: string) => void;
  articleSearchResults: Article[] | undefined;
  publishedArticles: Article[] | undefined;
  collections: Collection[] | undefined;
  onSelectArticle: (id: Id<"articles">) => void;
  selectedCollectionKey?: string | null;
  onSelectedCollectionKeyChange?: (key: string | null) => void;
}

interface ArticleGroup {
  key: string;
  label: string;
  collectionId?: Id<"collections">;
  articles: Article[];
}

const UNCATEGORIZED_GROUP_KEY = "__uncategorized__";

function normalizeCollectionLabel(
  collectionId: Id<"collections">,
  collectionMap: Map<Id<"collections">, Collection>
): string {
  const names: string[] = [];
  const seen = new Set<string>();
  let cursor: Id<"collections"> | undefined = collectionId;

  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const collection = collectionMap.get(cursor);
    if (!collection) {
      break;
    }
    names.unshift(collection.name);
    cursor = collection.parentId;
  }

  return names.join(" / ");
}

function getArticleExcerpt(content: string, t: Translate): string {
  return toPlainTextExcerpt(content, 120) || t("help.noPreview");
}

export function HelpCenter({
  articleSearchQuery,
  onSearchChange,
  articleSearchResults,
  publishedArticles,
  collections,
  onSelectArticle,
  selectedCollectionKey: selectedCollectionKeyProp,
  onSelectedCollectionKeyChange,
}: HelpCenterProps) {
  const t = useT();
  const tn = useTn();
  const [uncontrolledSelectedCollectionKey, setUncontrolledSelectedCollectionKey] = useState<
    string | null
  >(null);
  const isCollectionSelectionControlled = selectedCollectionKeyProp !== undefined;
  const selectedCollectionKey = isCollectionSelectionControlled
    ? selectedCollectionKeyProp
    : uncontrolledSelectedCollectionKey;
  const setSelectedCollectionKey = useCallback(
    (key: string | null) => {
      if (!isCollectionSelectionControlled) {
        setUncontrolledSelectedCollectionKey(key);
      }
      onSelectedCollectionKeyChange?.(key);
    },
    [isCollectionSelectionControlled, onSelectedCollectionKeyChange]
  );

  const collectionMap = useMemo(() => {
    return new Map((collections ?? []).map((collection) => [collection._id, collection] as const));
  }, [collections]);

  const groupedArticles = useMemo(() => {
    if (!publishedArticles || publishedArticles.length === 0) {
      return [] as ArticleGroup[];
    }

    const groups = new Map<string, ArticleGroup>();
    for (const article of publishedArticles) {
      const collection = article.collectionId ? collectionMap.get(article.collectionId) : undefined;
      const groupKey = collection ? collection._id : UNCATEGORIZED_GROUP_KEY;
      const groupLabel = collection
        ? normalizeCollectionLabel(collection._id, collectionMap)
        : t("help.uncategorized");

      const existingGroup = groups.get(groupKey);
      if (existingGroup) {
        existingGroup.articles.push(article);
        continue;
      }

      groups.set(groupKey, {
        key: groupKey,
        label: groupLabel || t("help.uncategorized"),
        collectionId: collection?._id,
        articles: [article],
      });
    }

    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        articles: group.articles.slice().sort((a, b) => {
          if (typeof a.order === "number" && typeof b.order === "number") {
            const orderDelta = a.order - b.order;
            if (orderDelta !== 0) {
              return orderDelta;
            }
          }
          return a.title.localeCompare(b.title);
        }),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [collectionMap, publishedArticles, t]);

  const selectedGroup = useMemo(
    () => groupedArticles.find((group) => group.key === selectedCollectionKey) ?? null,
    [groupedArticles, selectedCollectionKey]
  );

  useEffect(() => {
    if (articleSearchQuery.length >= 2) {
      setSelectedCollectionKey(null);
    }
  }, [articleSearchQuery]);

  useEffect(() => {
    if (!selectedCollectionKey) {
      return;
    }
    if (!groupedArticles.some((group) => group.key === selectedCollectionKey)) {
      setSelectedCollectionKey(null);
    }
  }, [groupedArticles, selectedCollectionKey]);

  const renderArticleRow = (article: Article) => (
    <Row
      key={article._id}
      className="answel-article-item"
      leading={<FileText className="answel-article-item-icon" size={16} />}
      title={article.title}
      description={getArticleExcerpt(article.content, t)}
      chevron
      onClick={() => onSelectArticle(article._id)}
    />
  );

  const getCollectionDescription = (group: ArticleGroup): string | undefined => {
    if (group.key === UNCATEGORIZED_GROUP_KEY) {
      return t("help.uncategorizedDescription");
    }
    if (!group.collectionId) {
      return undefined;
    }
    return collectionMap.get(group.collectionId)?.description;
  };

  const renderEmpty = (title: string, body: string) => (
    <div className="answel-article-empty">
      <span className="answel-tile">
        <Book size={16} />
      </span>
      <p>{title}</p>
      <span>{body}</span>
    </div>
  );

  return (
    <div className="answel-article-search">
      <TextField
        icon={<Search size={16} />}
        fieldClassName="answel-search-input-container"
        className="answel-search-input"
        placeholder={t("search.placeholder")}
        aria-label={t("search.placeholder")}
        data-testid="help-search"
        value={articleSearchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
      />
      <div className="answel-article-results">
        {articleSearchQuery.length >= 2 ? (
          articleSearchResults === undefined ? (
            <div className="answel-article-loading" role="status" aria-live="polite">
              {t("help.searching")}
            </div>
          ) : articleSearchResults.length === 0 ? (
            renderEmpty(t("help.noResults"), t("help.noResultsHint"))
          ) : (
            <Card>{articleSearchResults.map((article) => renderArticleRow(article))}</Card>
          )
        ) : selectedGroup ? (
          <>
            <button
              type="button"
              className="answel-collection-back"
              onClick={() => setSelectedCollectionKey(null)}
            >
              <ChevronLeft size={16} />
              <span>{t("help.backToCollections")}</span>
            </button>
            <div className="answel-article-section-header">
              <h3 className="answel-article-section-title">{selectedGroup.label}</h3>
              {getCollectionDescription(selectedGroup) && (
                <p className="answel-article-section-description">
                  {getCollectionDescription(selectedGroup)}
                </p>
              )}
            </div>
            <Card>{selectedGroup.articles.map((article) => renderArticleRow(article))}</Card>
          </>
        ) : publishedArticles === undefined ? (
          <div className="answel-article-loading" role="status" aria-live="polite">
            {t("help.loadingArticles")}
          </div>
        ) : groupedArticles.length > 0 ? (
          <>
            <h3 className="answel-label answel-collection-list-title">
              {tn("help.collectionCount", groupedArticles.length)}
            </h3>
            <Card>
              {groupedArticles.map((group) => (
                <Row
                  key={group.key}
                  className="answel-collection-item"
                  leading={
                    <span className="answel-tile">
                      <Book size={16} />
                    </span>
                  }
                  title={group.label}
                  description={tn("help.articleCount", group.articles.length)}
                  descriptionAsLabel
                  chevron
                  onClick={() => setSelectedCollectionKey(group.key)}
                />
              ))}
            </Card>
          </>
        ) : (
          renderEmpty(t("help.emptyTitle"), t("help.emptyBody"))
        )}
      </div>
    </div>
  );
}
