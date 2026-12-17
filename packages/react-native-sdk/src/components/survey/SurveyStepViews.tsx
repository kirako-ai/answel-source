import React from "react";
import { View, Text } from "react-native";
import type { AnswelTheme } from "../../theme/theme";
import { PillButton } from "../ui";
import { SurveyQuestionRenderer } from "./SurveyQuestionRenderer";
import type { SurveyQuestion } from "./types";
import { surveyStyles } from "./styles";

interface SurveyIntroStepViewProps {
  title: string;
  description?: string;
  buttonText?: string;
  theme: AnswelTheme;
  onStart: () => Promise<void>;
}

export function SurveyIntroStepView({
  title,
  description,
  buttonText,
  theme,
  onStart,
}: SurveyIntroStepViewProps) {
  return (
    <View style={surveyStyles.stepContainer}>
      <Text style={[surveyStyles.title, { color: theme.textColor }]}>{title}</Text>
      {description && (
        <Text style={[surveyStyles.description, { color: theme.textMuted }]}>{description}</Text>
      )}
      <PillButton title={buttonText || "Start"} theme={theme} onPress={onStart} block />
    </View>
  );
}

interface SurveyQuestionStepViewProps {
  question: SurveyQuestion;
  value: unknown;
  currentIndex: number;
  totalSteps: number;
  canProceed: boolean;
  isSubmitting: boolean;
  theme: AnswelTheme;
  onAnswer: (value: unknown) => void;
  onBack: () => void;
  onNext: () => Promise<void>;
}

export function SurveyQuestionStepView({
  question,
  value,
  currentIndex,
  totalSteps,
  canProceed,
  isSubmitting,
  theme,
  onAnswer,
  onBack,
  onNext,
}: SurveyQuestionStepViewProps) {
  return (
    <View style={surveyStyles.stepContainer}>
      <View style={surveyStyles.questionHeader}>
        <Text style={[surveyStyles.questionTitle, { color: theme.textColor }]}>
          {question.title}
          {question.required && <Text style={{ color: theme.statusErrorColor }}> *</Text>}
        </Text>
        {question.description && (
          <Text style={[surveyStyles.questionDescription, { color: theme.textMuted }]}>
            {question.description}
          </Text>
        )}
      </View>

      <View style={surveyStyles.questionContent}>
        <SurveyQuestionRenderer question={question} value={value} onChange={onAnswer} theme={theme} />
      </View>

      <View style={surveyStyles.actions}>
        {currentIndex > 0 && (
          <PillButton
            title="Back"
            theme={theme}
            variant="ghost"
            onPress={onBack}
            style={surveyStyles.actionButton}
          />
        )}
        <PillButton
          title={currentIndex === totalSteps - 1 ? "Submit" : "Next"}
          theme={theme}
          onPress={onNext}
          disabled={!canProceed}
          loading={isSubmitting}
          style={surveyStyles.actionButton}
        />
      </View>
    </View>
  );
}

interface SurveyThankYouStepViewProps {
  title: string;
  description?: string;
  buttonText?: string;
  theme: AnswelTheme;
  onComplete?: () => void;
}

export function SurveyThankYouStepView({
  title,
  description,
  buttonText,
  theme,
  onComplete,
}: SurveyThankYouStepViewProps) {
  return (
    <View style={surveyStyles.thankYouContainer}>
      <Text style={[surveyStyles.title, { color: theme.textColor }]}>{title}</Text>
      {description && (
        <Text style={[surveyStyles.description, { color: theme.textMuted }]}>{description}</Text>
      )}
      <PillButton title={buttonText || "Done"} theme={theme} onPress={onComplete} block />
    </View>
  );
}
