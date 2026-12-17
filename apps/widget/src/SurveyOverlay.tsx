import { useState, useEffect, useRef } from "react";
import { normalizeSurveyAnswerValue } from "./surveyOverlay/answers";
import {
  LargeFormatContainer,
  SmallFormatContainer,
  SurveyQuestionRenderer,
} from "./surveyOverlay/components";
import type { SurveyOverlayProps } from "./surveyOverlay/types";
import { useWidgetMutation, widgetMutationRef } from "./lib/convex/hooks";
import { useT } from "./i18n";
import { readableTextOnColor } from "./utils/themeColors";

const submitSurveyResponseMutationRef = widgetMutationRef<
  {
    surveyId: string;
    visitorId: string;
    sessionId?: string;
    sessionToken?: string | null;
    answers: Array<{ questionId: string; value: unknown }>;
    isComplete: boolean;
  },
  null
>("surveys:submitResponse");

const recordSurveyImpressionMutationRef = widgetMutationRef<
  {
    surveyId: string;
    visitorId: string;
    sessionId?: string;
    sessionToken?: string | null;
    action: "shown" | "started" | "completed" | "dismissed";
  },
  null
>("surveys:recordImpression");

export function SurveyOverlay({
  survey,
  visitorId,
  sessionId,
  sessionToken,
  isVisible = true,
  onComplete,
  onDismiss,
  primaryColor,
}: SurveyOverlayProps) {
  const t = useT();
  const primaryButtonStyle = primaryColor
    ? { backgroundColor: primaryColor, color: readableTextOnColor(primaryColor) }
    : undefined;
  const [currentStep, setCurrentStep] = useState(survey.introStep ? -1 : 0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showThankYou, setShowThankYou] = useState(false);
  // "shown" is recorded once per survey instance, only when actually visible on screen (#396)
  const shownSurveyIdRef = useRef<string | null>(null);
  // "started" is recorded once: on leaving the intro step, or on the first answer without one
  const hasStartedRef = useRef(false);

  const submitResponse = useWidgetMutation(submitSurveyResponseMutationRef);
  const recordImpression = useWidgetMutation(recordSurveyImpressionMutationRef);

  const totalSteps = survey.questions.length;
  const isIntroStep = currentStep === -1;
  const isQuestionStep = currentStep >= 0 && currentStep < totalSteps;
  const currentQuestion = isQuestionStep ? survey.questions[currentStep] : null;

  useEffect(() => {
    if (!isVisible) {
      return;
    }
    const surveyKey = String(survey._id);
    if (shownSurveyIdRef.current === surveyKey) {
      return;
    }
    shownSurveyIdRef.current = surveyKey;
    void recordImpression({
      surveyId: survey._id,
      visitorId,
      sessionId,
      sessionToken,
      action: "shown",
    });
  }, [isVisible, recordImpression, survey._id, visitorId, sessionId, sessionToken]);

  const recordStarted = () => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;
    void recordImpression({
      surveyId: survey._id,
      visitorId,
      sessionId,
      sessionToken,
      action: "started",
    });
  };

  const handleAnswer = (value: unknown) => {
    if (!currentQuestion) return;
    recordStarted();
    setAnswers({ ...answers, [currentQuestion.id]: value });
  };

  const handleNext = async () => {
    if (isIntroStep) {
      recordStarted();
      setCurrentStep(0);
      return;
    }

    if (currentQuestion?.required && answers[currentQuestion.id] === undefined) {
      return;
    }

    if (currentStep < totalSteps - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      await handleSubmit();
    }
  };

  const handleBack = () => {
    if (currentStep > (survey.introStep ? -1 : 0)) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      const answerArray = Object.entries(answers).map(([questionId, value]) => ({
        questionId,
        value: normalizeSurveyAnswerValue(value),
      }));

      await submitResponse({
        surveyId: survey._id,
        visitorId,
        sessionId,
        sessionToken,
        answers: answerArray,
        isComplete: true,
      });

      await recordImpression({
        surveyId: survey._id,
        visitorId,
        sessionId,
        sessionToken,
        action: "completed",
      });

      if (survey.thankYouStep) {
        setShowThankYou(true);
      } else {
        onComplete();
      }
    } catch (error) {
      console.error("Failed to submit survey:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDismiss = () => {
    // Close first: a slow, hanging or failing mutation must never keep a dismissed survey on screen (#411)
    onDismiss();
    void Promise.resolve(
      recordImpression({
        surveyId: survey._id,
        visitorId,
        sessionId,
        sessionToken,
        action: "dismissed",
      })
    ).catch((error) => {
      console.error("Failed to record survey dismissal:", error);
    });
  };

  const canProceed = !currentQuestion?.required || answers[currentQuestion.id] !== undefined;

  if (showThankYou && survey.thankYouStep) {
    return survey.format === "small" ? (
      <SmallFormatContainer onDismiss={onComplete} showDismiss={false}>
        <div className="answel-survey-thank-you">
          <h3 className="answel-survey-title">{survey.thankYouStep.title}</h3>
          {survey.thankYouStep.description && (
            <p className="answel-survey-description">{survey.thankYouStep.description}</p>
          )}
          <button
            className="answel-survey-button answel-survey-button-primary"
            onClick={onComplete}
            style={primaryButtonStyle}
          >
            {survey.thankYouStep.buttonText || t("survey.done")}
          </button>
        </div>
      </SmallFormatContainer>
    ) : (
      <LargeFormatContainer onDismiss={onComplete} showDismiss={false}>
        <div className="answel-survey-thank-you">
          <h3 className="answel-survey-title">{survey.thankYouStep.title}</h3>
          {survey.thankYouStep.description && (
            <p className="answel-survey-description">{survey.thankYouStep.description}</p>
          )}
          <button
            className="answel-survey-button answel-survey-button-primary"
            onClick={onComplete}
            style={primaryButtonStyle}
          >
            {survey.thankYouStep.buttonText || t("survey.done")}
          </button>
        </div>
      </LargeFormatContainer>
    );
  }

  const content = (
    <>
      {survey.showProgressBar && survey.format === "large" && isQuestionStep && (
        <div className="answel-survey-progress">
          <div
            className="answel-survey-progress-bar"
            style={{
              width: `${((currentStep + 1) / totalSteps) * 100}%`,
              ...(primaryColor ? { backgroundColor: primaryColor } : {}),
            }}
          />
        </div>
      )}

      {isIntroStep && survey.introStep && (
        <div className="answel-survey-intro">
          <h3 className="answel-survey-title">{survey.introStep.title}</h3>
          {survey.introStep.description && (
            <p className="answel-survey-description">{survey.introStep.description}</p>
          )}
          <button
            className="answel-survey-button answel-survey-button-primary"
            onClick={handleNext}
            style={primaryButtonStyle}
          >
            {survey.introStep.buttonText || t("survey.start")}
          </button>
        </div>
      )}

      {isQuestionStep && currentQuestion && (
        <div className="answel-survey-question">
          <div className="answel-survey-question-header">
            <h3 className="answel-survey-question-title">
              {currentQuestion.title}
              {currentQuestion.required && <span className="answel-survey-required">*</span>}
            </h3>
            {currentQuestion.description && (
              <p className="answel-survey-question-description">{currentQuestion.description}</p>
            )}
          </div>

          <div className="answel-survey-question-content">
            <SurveyQuestionRenderer
              question={currentQuestion}
              value={answers[currentQuestion.id]}
              onChange={handleAnswer}
              primaryColor={primaryColor}
            />
          </div>

          <div className="answel-survey-actions">
            {currentStep > 0 && (
              <button
                className="answel-survey-button answel-survey-button-secondary"
                onClick={handleBack}
              >
                {t("survey.back")}
              </button>
            )}
            <button
              className="answel-survey-button answel-survey-button-primary"
              onClick={handleNext}
              disabled={!canProceed || isSubmitting}
              style={canProceed ? primaryButtonStyle : undefined}
            >
              {isSubmitting
                ? "..."
                : currentStep === totalSteps - 1
                  ? t("survey.submit")
                  : t("survey.next")}
            </button>
          </div>
        </div>
      )}
    </>
  );

  return survey.format === "small" ? (
    <SmallFormatContainer onDismiss={handleDismiss} showDismiss={survey.showDismissButton}>
      {content}
    </SmallFormatContainer>
  ) : (
    <LargeFormatContainer onDismiss={handleDismiss} showDismiss={survey.showDismissButton}>
      {content}
    </LargeFormatContainer>
  );
}
