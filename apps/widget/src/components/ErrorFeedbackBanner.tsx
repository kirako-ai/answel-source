import type { ErrorFeedbackMessage } from "@answel/web-shared";

interface ErrorFeedbackBannerProps {
  feedback: ErrorFeedbackMessage;
}

export function ErrorFeedbackBanner({ feedback }: ErrorFeedbackBannerProps): React.JSX.Element {
  return (
    <div className="answel-error-feedback" role="alert" aria-live="polite">
      <p className="answel-error-feedback-message">{feedback.message}</p>
      {feedback.nextAction && (
        <p className="answel-error-feedback-next-action">{feedback.nextAction}</p>
      )}
    </div>
  );
}
