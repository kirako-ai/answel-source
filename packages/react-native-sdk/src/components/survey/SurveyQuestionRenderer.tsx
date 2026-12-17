import React from "react";
import { View, Text, TouchableOpacity, TextInput } from "react-native";
import type { AnswelTheme } from "../../theme/theme";
import { withAlpha } from "../../theme/contrast";
import { Icon, type IconName } from "../icons";
import { Label, uiStyles } from "../ui";
import type { SurveyQuestion } from "./types";
import { surveyStyles } from "./styles";

interface SurveyQuestionRendererProps {
  question: SurveyQuestion;
  value: unknown;
  onChange: (value: unknown) => void;
  theme: AnswelTheme;
}

export function SurveyQuestionRenderer({
  question,
  value,
  onChange,
  theme,
}: SurveyQuestionRendererProps) {
  switch (question.type) {
    case "nps":
      return (
        <ScaleQuestion
          value={value as number | undefined}
          onChange={onChange}
          range={Array.from({ length: 11 }, (_, i) => i)}
          startLabel="Not likely"
          endLabel="Very likely"
          theme={theme}
        />
      );
    case "numeric_scale": {
      const start = question.options?.scaleStart ?? 1;
      const end = question.options?.scaleEnd ?? 5;
      return (
        <ScaleQuestion
          value={value as number | undefined}
          onChange={onChange}
          range={Array.from({ length: end - start + 1 }, (_, i) => start + i)}
          startLabel={question.options?.startLabel || String(start)}
          endLabel={question.options?.endLabel || String(end)}
          theme={theme}
        />
      );
    }
    case "star_rating":
      return (
        <RatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          icons={["star", "star", "star", "star", "star"]}
          cumulative
          lowLabel={question.options?.starLabels?.low}
          highLabel={question.options?.starLabels?.high}
          theme={theme}
        />
      );
    case "emoji_rating":
      return (
        <RatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          icons={question.options?.emojiCount === 3 ? FACES_3 : FACES_5}
          lowLabel={question.options?.emojiLabels?.low}
          highLabel={question.options?.emojiLabels?.high}
          theme={theme}
        />
      );
    case "dropdown":
    case "multiple_choice":
      return (
        <MultipleChoiceQuestion
          value={value as string | string[] | undefined}
          onChange={onChange}
          options={question.options}
          theme={theme}
        />
      );
    case "short_text":
      return (
        <TextQuestion
          value={value as string | undefined}
          onChange={onChange}
          maxLength={255}
          theme={theme}
        />
      );
    case "long_text":
      return (
        <TextQuestion
          value={value as string | undefined}
          onChange={onChange}
          maxLength={2000}
          multiline
          theme={theme}
        />
      );
    default:
      return null;
  }
}

// Rating faces, drawn as stroke icons (no emoji).
const FACES_5: IconName[] = ["face-angry", "face-frown", "face-meh", "face-smile", "face-laugh"];
const FACES_3: IconName[] = ["face-frown", "face-meh", "face-smile"];

function ScaleQuestion({
  value,
  onChange,
  range,
  startLabel,
  endLabel,
  theme,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  range: number[];
  startLabel: string;
  endLabel: string;
  theme: AnswelTheme;
}) {
  return (
    <View style={surveyStyles.scaleContainer}>
      <View style={surveyStyles.scaleButtons}>
        {range.map((option) => {
          const selected = value === option;
          return (
            <TouchableOpacity
              key={option}
              style={[
                surveyStyles.scaleButton,
                selected
                  ? { backgroundColor: theme.primaryColor, borderColor: theme.primaryColor }
                  : { backgroundColor: theme.surfaceColor, borderColor: theme.borderColor },
              ]}
              onPress={() => onChange(option)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                style={[
                  surveyStyles.scaleButtonText,
                  { color: selected ? theme.textOnPrimary : theme.textColor },
                ]}
              >
                {option}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={surveyStyles.scaleLabels}>
        <Label theme={theme}>{startLabel}</Label>
        <Label theme={theme}>{endLabel}</Label>
      </View>
    </View>
  );
}

function RatingQuestion({
  value,
  onChange,
  icons,
  cumulative = false,
  lowLabel,
  highLabel,
  theme,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  icons: IconName[];
  cumulative?: boolean;
  lowLabel?: string;
  highLabel?: string;
  theme: AnswelTheme;
}) {
  return (
    <View style={surveyStyles.scaleContainer}>
      <View style={surveyStyles.starsRow}>
        {icons.map((icon, index) => {
          const rating = index + 1;
          const on = cumulative ? rating <= (value || 0) : value === rating;
          return (
            <TouchableOpacity
              key={rating}
              style={[
                surveyStyles.ratingTile,
                {
                  backgroundColor: theme.surfaceColor,
                  borderColor: on ? withAlpha(theme.accentColor, 0.4) : theme.borderColor,
                },
              ]}
              onPress={() => onChange(rating)}
              accessibilityRole="button"
              accessibilityLabel={String(rating)}
              accessibilityState={{ selected: on }}
            >
              <Icon
                name={icon}
                color={on ? theme.accentColor : theme.borderStrongColor}
                size={20}
                filled={cumulative && on}
              />
            </TouchableOpacity>
          );
        })}
      </View>
      {(lowLabel || highLabel) && (
        <View style={surveyStyles.scaleLabels}>
          <Label theme={theme}>{lowLabel || ""}</Label>
          <Label theme={theme}>{highLabel || ""}</Label>
        </View>
      )}
    </View>
  );
}

function MultipleChoiceQuestion({
  value,
  onChange,
  options,
  theme,
}: {
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  options?: SurveyQuestion["options"];
  theme: AnswelTheme;
}) {
  const allowMultiple = options?.allowMultiple ?? false;
  const selectedValues = Array.isArray(value) ? value : value ? [value] : [];

  const handleSelect = (choice: string) => {
    if (allowMultiple) {
      if (selectedValues.includes(choice)) {
        onChange(selectedValues.filter((existingValue) => existingValue !== choice));
      } else {
        onChange([...selectedValues, choice]);
      }
      return;
    }
    onChange(choice);
  };

  return (
    <View style={surveyStyles.choicesContainer}>
      {options?.choices?.map((choice) => {
        const isSelected = selectedValues.includes(choice);
        return (
          <TouchableOpacity
            key={choice}
            style={[
              surveyStyles.choiceButton,
              isSelected
                ? {
                    borderColor: theme.accentColor,
                    backgroundColor: withAlpha(theme.accentColor, 0.06),
                  }
                : { borderColor: theme.borderColor, backgroundColor: theme.surfaceColor },
            ]}
            onPress={() => handleSelect(choice)}
            accessibilityRole={allowMultiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: isSelected }}
          >
            <View
              style={[
                surveyStyles.choiceIndicator,
                allowMultiple ? surveyStyles.checkbox : surveyStyles.radio,
                { borderColor: isSelected ? theme.primaryColor : theme.borderStrongColor },
                allowMultiple && isSelected && { backgroundColor: theme.primaryColor },
              ]}
            >
              {isSelected &&
                (allowMultiple ? (
                  <Icon name="check" color={theme.textOnPrimary} size={12} strokeWidth={3} />
                ) : (
                  <View style={[surveyStyles.radioDot, { backgroundColor: theme.primaryColor }]} />
                ))}
            </View>
            <Text style={[surveyStyles.choiceText, { color: theme.textColor }]}>{choice}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function TextQuestion({
  value,
  onChange,
  maxLength,
  multiline,
  theme,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  theme: AnswelTheme;
}) {
  return (
    <View style={surveyStyles.textContainer}>
      <TextInput
        style={[
          uiStyles.input,
          {
            backgroundColor: theme.surfaceColor,
            borderColor: theme.borderStrongColor,
            color: theme.textColor,
          },
          multiline && surveyStyles.textInputMultiline,
        ]}
        value={value || ""}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        numberOfLines={multiline ? 4 : 1}
        placeholder="Type your answer..."
        placeholderTextColor={theme.textMuted}
      />
      <Label theme={theme} style={surveyStyles.charCount}>
        {(value || "").length}/{maxLength}
      </Label>
    </View>
  );
}
