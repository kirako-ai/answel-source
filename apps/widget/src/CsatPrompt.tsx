import { useState } from "react";
import { Check, X } from "./icons";
import type { Id } from "@answel/convex/dataModel";
import { useWidgetMutation, widgetMutationRef } from "./lib/convex/hooks";
import { useT, useWidgetLanguage, type MessageKey } from "./i18n";
import { getVisitorErrorFeedback } from "./utils/visitorFeedback";

const submitCsatResponseMutationRef = widgetMutationRef<
  {
    conversationId: Id<"conversations">;
    rating: number;
    feedback?: string;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  },
  null
>("reporting:submitCsatResponse");

interface CsatPromptProps {
  conversationId: Id<"conversations">;
  visitorId?: Id<"visitors">;
  sessionToken?: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function CsatPrompt({
  conversationId,
  visitorId,
  sessionToken,
  onClose,
  onSubmitted,
}: CsatPromptProps) {
  const t = useT();
  const language = useWidgetLanguage();
  const [rating, setRating] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitCsat = useWidgetMutation(submitCsatResponseMutationRef);

  const handleSubmit = async () => {
    if (rating === null) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await submitCsat({
        conversationId,
        rating,
        feedback: feedback.trim() || undefined,
        visitorId,
        sessionToken,
      });
      setSubmitted(true);
      setTimeout(() => {
        onSubmitted();
      }, 2000);
    } catch (err) {
      setError(
        getVisitorErrorFeedback(err, { fallbackKey: "csat.submitFailed" }, t, language).message
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const ratingLabelKeys: MessageKey[] = [
    "csat.rating.1",
    "csat.rating.2",
    "csat.rating.3",
    "csat.rating.4",
    "csat.rating.5",
  ];

  if (submitted) {
    return (
      <div className="answel-csat-prompt" data-testid="widget-csat-prompt">
        <div className="answel-csat-success" data-testid="widget-csat-success">
          <div className="answel-csat-success-icon">
            <Check size={24} />
          </div>
          <p className="answel-csat-success-text" data-testid="widget-csat-success-text">
            {t("csat.thanks")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="answel-csat-prompt" data-testid="widget-csat-prompt">
      <button
        className="answel-csat-close"
        onClick={onClose}
        aria-label={t("header.close")}
        data-testid="widget-csat-close"
        type="button"
      >
        <X />
      </button>

      <h3 className="answel-csat-title" data-testid="widget-csat-title">
        {t("csat.title")}
      </h3>
      <p className="answel-csat-subtitle">{t("csat.subtitle")}</p>

      <div className="answel-csat-stars">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            className={`answel-csat-star ${rating !== null && star <= rating ? "answel-csat-star-active" : ""}`}
            onClick={() => setRating(star)}
            aria-label={t("csat.rateStar", { star })}
            data-testid={`widget-csat-rating-${star}`}
            type="button"
          >
            <svg
              viewBox="0 0 24 24"
              fill={rating !== null && star <= rating ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
        ))}
      </div>

      {rating !== null && (
        <p className="answel-csat-rating-label">{t(ratingLabelKeys[rating - 1])}</p>
      )}

      {rating !== null && (
        <div className="answel-csat-feedback">
          <textarea
            className="answel-csat-textarea"
            placeholder={t("csat.feedbackPlaceholder")}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            rows={3}
            data-testid="widget-csat-feedback-input"
          />
        </div>
      )}

      {error && (
        <p className="answel-csat-error" data-testid="widget-csat-error">
          {error}
        </p>
      )}

      <button
        className="answel-csat-submit"
        onClick={handleSubmit}
        disabled={rating === null || isSubmitting}
        data-testid="widget-csat-submit"
        type="button"
      >
        {isSubmitting ? t("csat.submitting") : t("csat.submit")}
      </button>
    </div>
  );
}
