import { useMemo } from "react";
import { ChevronLeft, Maximize2, Minimize2, X } from "../icons";
import { parseMarkdown } from "../utils/parseMarkdown";
import { useT } from "../i18n";

interface ArticleDetailProps {
  article: { title: string; content: string; renderedContent?: string } | null | undefined;
  isLoading: boolean;
  isLargeScreen: boolean;
  isCollapsingLargeScreen: boolean;
  onToggleLargeScreen: () => void;
  onBack: () => void;
  onClose: () => void;
  onStartConversation: () => void;
  /** The visitor's current vote, null before voting. The vote block shows when `onVote` is set. */
  vote?: boolean | null;
  onVote?: (helpful: boolean) => void;
}

export function ArticleDetail({
  article,
  isLoading,
  isLargeScreen,
  isCollapsingLargeScreen,
  onToggleLargeScreen,
  onBack,
  onClose,
  onStartConversation,
  vote = null,
  onVote,
}: ArticleDetailProps) {
  const renderedContent = useMemo(
    () => (article ? parseMarkdown(article.renderedContent ?? article.content) : ""),
    [article]
  );

  const t = useT();
  const isLargeViewActive = isLargeScreen && !isCollapsingLargeScreen;
  const sizeToggleLabel = isLargeViewActive ? t("article.exitLargeView") : t("article.expand");

  return (
    <div
      className={`answel-chat answel-chat-article-detail ${isLargeScreen ? "answel-chat-article-large" : ""} ${isCollapsingLargeScreen ? "answel-chat-article-collapsing" : ""}`}
    >
      <div className="answel-header">
        <button onClick={onBack} className="answel-back">
          <ChevronLeft />
        </button>
        <span>{t("article.header")}</span>
        <div className="answel-header-actions">
          <button
            onClick={onToggleLargeScreen}
            className="answel-article-size-toggle"
            title={sizeToggleLabel}
            aria-label={sizeToggleLabel}
            disabled={isCollapsingLargeScreen}
          >
            {isLargeScreen && !isCollapsingLargeScreen ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button onClick={onClose} className="answel-close" aria-label={t("header.close")}>
            <X />
          </button>
        </div>
      </div>
      <div
        className={`answel-article-detail ${isLargeScreen ? "answel-article-detail-large" : ""}`}
      >
        {article ? (
          <>
            <h2 className="answel-article-detail-title">{article.title}</h2>
            <div
              className="answel-article-detail-content"
              dangerouslySetInnerHTML={{ __html: renderedContent }}
            />
            {onVote && (
              <div className="answel-article-feedback">
                <p>{vote === null ? t("article.helpfulQuestion") : t("article.feedbackThanks")}</p>
                <div className="answel-article-feedback-buttons">
                  <button
                    type="button"
                    className="answel-article-feedback-button"
                    aria-pressed={vote === true}
                    onClick={() => onVote(true)}
                  >
                    {t("article.helpfulYes")}
                  </button>
                  <button
                    type="button"
                    className="answel-article-feedback-button"
                    aria-pressed={vote === false}
                    onClick={() => onVote(false)}
                  >
                    {t("article.helpfulNo")}
                  </button>
                </div>
              </div>
            )}
            <div className="answel-article-actions">
              <p>{t("article.stillNeedHelp")}</p>
              <button onClick={onStartConversation} className="answel-start-conv">
                {t("conversations.start")}
              </button>
            </div>
          </>
        ) : isLoading ? (
          <div className="answel-article-loading">{t("article.loading")}</div>
        ) : (
          <div className="answel-article-loading">{t("article.unavailable")}</div>
        )}
      </div>
    </div>
  );
}
