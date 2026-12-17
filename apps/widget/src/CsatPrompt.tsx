import { useState } from "react";
import { Check, Star, X } from "./icons";
import { Button, Card, IconButton, Textarea, classNames } from "./components/ui";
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
      <Card padded className="answel-csat-prompt" data-testid="widget-csat-prompt">
        <div
          className="answel-csat-success"
          data-testid="widget-csat-success"
          role="status"
          aria-live="polite"
        >
          <span className="answel-csat-success-icon" aria-hidden="true">
            <Check size={16} />
          </span>
          <p className="answel-csat-success-text" data-testid="widget-csat-success-text">
            {t("csat.thanks")}
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card padded className="answel-csat-prompt" data-testid="widget-csat-prompt">
      <div className="answel-csat-head">
        <div className="answel-csat-heading">
          <h3 className="answel-csat-title" data-testid="widget-csat-title">
            {t("csat.title")}
          </h3>
          <p className="answel-csat-subtitle">{t("csat.subtitle")}</p>
        </div>
        <IconButton
          className="answel-csat-close"
          label={t("header.close")}
          icon={<X />}
          onClick={onClose}
          data-testid="widget-csat-close"
        />
      </div>

      <div className="answel-csat-stars" role="group" aria-label={t("csat.title")}>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = rating !== null && star <= rating;
          return (
            <IconButton
              key={star}
              className={classNames("answel-csat-star", active && "answel-csat-star-active")}
              label={t("csat.rateStar", { star })}
              title={t(ratingLabelKeys[star - 1])}
              icon={<Star size={18} />}
              aria-pressed={rating === star}
              onClick={() => setRating(star)}
              data-testid={`widget-csat-rating-${star}`}
            />
          );
        })}
      </div>

      {rating !== null && (
        <Textarea
          className="answel-csat-textarea"
          placeholder={t("csat.feedbackPlaceholder")}
          aria-label={t("csat.feedbackPlaceholder")}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={2}
          maxRows={5}
          data-testid="widget-csat-feedback-input"
        />
      )}

      {error && (
        <p
          className="answel-csat-error"
          data-testid="widget-csat-error"
          role="alert"
          aria-live="polite"
        >
          {error}
        </p>
      )}

      <div className="answel-csat-actions">
        <Button
          className="answel-csat-submit"
          onClick={handleSubmit}
          disabled={rating === null || isSubmitting}
          data-testid="widget-csat-submit"
        >
          {isSubmitting ? t("csat.submitting") : t("csat.submit")}
        </Button>
      </div>
    </Card>
  );
}
