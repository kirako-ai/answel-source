import React from "react";
import { View, ScrollView } from "react-native";
import { SurveyIntroStepView, SurveyQuestionStepView, SurveyThankYouStepView } from "./survey/SurveyStepViews";
import { surveyStyles } from "./survey/styles";
import type { AnswelSurveyProps, Survey, SurveyQuestion } from "./survey/types";
import { useSurveyController } from "./survey/useSurveyController";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { withPrimaryColor } from "../theme/theme";
import { IconButton } from "./ui";

export type { Survey, SurveyQuestion };

export function AnswelSurvey({
  survey,
  onDismiss,
  onComplete,
  style,
  primaryColor,
}: AnswelSurveyProps) {
  const { theme: baseTheme } = useMessengerSettings();
  const theme = withPrimaryColor(baseTheme, primaryColor);
  const controller = useSurveyController({
    survey,
    onDismiss,
    onComplete,
    style,
    primaryColor: theme.primaryColor,
  });

  if (controller.showThankYou && survey.thankYouStep) {
    return (
      <View style={[surveyStyles.container, { backgroundColor: theme.surfaceColor }, style]}>
        <SurveyThankYouStepView
          title={survey.thankYouStep.title}
          description={survey.thankYouStep.description}
          buttonText={survey.thankYouStep.buttonText}
          theme={theme}
          onComplete={onComplete}
        />
      </View>
    );
  }

  return (
    <View style={[surveyStyles.container, { backgroundColor: theme.surfaceColor }, style]}>
      {survey.showDismissButton !== false && (
        <View style={surveyStyles.dismissButton}>
          <IconButton
            icon="x"
            theme={theme}
            onPress={controller.handleDismiss}
            accessibilityLabel="Dismiss"
          />
        </View>
      )}

      {survey.showProgressBar && controller.isQuestionStep && (
        <View style={[surveyStyles.progressContainer, { backgroundColor: theme.borderColor }]}>
          <View
            style={[
              surveyStyles.progressBar,
              {
                width: `${((controller.currentIndex + 1) / controller.totalSteps) * 100}%`,
                backgroundColor: theme.primaryColor,
              },
            ]}
          />
        </View>
      )}

      <ScrollView
        style={surveyStyles.content}
        contentContainerStyle={surveyStyles.contentContainer}
        keyboardShouldPersistTaps="handled"
      >
        {controller.isIntroStep && survey.introStep && (
          <SurveyIntroStepView
            title={survey.introStep.title}
            description={survey.introStep.description}
            buttonText={survey.introStep.buttonText}
            theme={theme}
            onStart={controller.handleNext}
          />
        )}

        {controller.isQuestionStep && controller.currentQuestion && (
          <SurveyQuestionStepView
            question={controller.currentQuestion}
            value={controller.answers[controller.currentQuestion.id]}
            currentIndex={controller.currentIndex}
            totalSteps={controller.totalSteps}
            canProceed={controller.canProceed}
            isSubmitting={controller.isSubmitting}
            theme={theme}
            onAnswer={controller.answerQuestion}
            onBack={controller.handleBack}
            onNext={controller.handleNext}
          />
        )}
      </ScrollView>
    </View>
  );
}
