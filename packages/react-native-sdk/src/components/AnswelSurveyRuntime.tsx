import React from "react";
import { AnswelSurvey } from "./AnswelSurvey";
import { useSurveyDelivery } from "../hooks/useSurveyDelivery";

interface AnswelSurveyRuntimeProps {
  currentUrl?: string;
  onComplete?: () => void;
  onDismiss?: () => void;
}

export function AnswelSurveyRuntime({
  currentUrl = "",
  onComplete,
  onDismiss,
}: AnswelSurveyRuntimeProps) {
  const { survey, visitorId, completeSurvey, dismissSurvey } = useSurveyDelivery(currentUrl);

  if (!survey || !visitorId) {
    return null;
  }

  return (
    <AnswelSurvey
      survey={survey}
      onComplete={() => {
        completeSurvey();
        onComplete?.();
      }}
      onDismiss={() => {
        dismissSurvey();
        onDismiss?.();
      }}
    />
  );
}
