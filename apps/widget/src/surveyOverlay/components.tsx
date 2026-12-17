import { useState } from "react";
import type { SurveyQuestion } from "./types";
import { useT } from "../i18n";
import { readableTextOnColor } from "../utils/themeColors";
import { Check, X } from "../icons";

interface SurveyContainerProps {
  children: React.ReactNode;
  onDismiss: () => void;
  showDismiss?: boolean;
}

export function SmallFormatContainer({ children, onDismiss, showDismiss }: SurveyContainerProps) {
  const t = useT();
  return (
    <div className="answel-survey-small">
      {showDismiss && (
        <button
          className="answel-survey-dismiss"
          onClick={onDismiss}
          aria-label={t("common.dismiss")}
        >
          <X size={16} />
        </button>
      )}
      {children}
    </div>
  );
}

export function LargeFormatContainer({ children, onDismiss, showDismiss }: SurveyContainerProps) {
  const t = useT();
  return (
    <div className="answel-survey-overlay">
      <div className="answel-survey-backdrop" onClick={showDismiss ? onDismiss : undefined} />
      <div className="answel-survey-large">
        {showDismiss && (
          <button
            className="answel-survey-dismiss"
            onClick={onDismiss}
            aria-label={t("common.dismiss")}
          >
            <X size={16} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

interface SurveyQuestionRendererProps {
  question: SurveyQuestion;
  value: unknown;
  onChange: (value: unknown) => void;
  primaryColor?: string;
}

export function SurveyQuestionRenderer({
  question,
  value,
  onChange,
  primaryColor,
}: SurveyQuestionRendererProps) {
  switch (question.type) {
    case "nps":
      return (
        <NPSQuestion
          value={value as number | undefined}
          onChange={onChange}
          primaryColor={primaryColor}
        />
      );
    case "numeric_scale":
      return (
        <NumericScaleQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
          primaryColor={primaryColor}
        />
      );
    case "star_rating":
      return (
        <StarRatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
          primaryColor={primaryColor}
        />
      );
    case "emoji_rating":
      return (
        <EmojiRatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
          primaryColor={primaryColor}
        />
      );
    case "dropdown":
      return (
        <DropdownQuestion
          value={value as string | undefined}
          onChange={onChange}
          options={question.options}
        />
      );
    case "short_text":
      return (
        <TextQuestion value={value as string | undefined} onChange={onChange} maxLength={255} />
      );
    case "long_text":
      return (
        <TextQuestion
          value={value as string | undefined}
          onChange={onChange}
          maxLength={2000}
          multiline
        />
      );
    case "multiple_choice":
      return (
        <MultipleChoiceQuestion
          value={value as string | string[] | undefined}
          onChange={onChange}
          options={question.options}
          primaryColor={primaryColor}
        />
      );
    default:
      return null;
  }
}

function NPSQuestion({
  value,
  onChange,
  primaryColor,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  primaryColor?: string;
}) {
  const t = useT();
  const selectedStyle = primaryColor
    ? {
        backgroundColor: primaryColor,
        borderColor: primaryColor,
        color: readableTextOnColor(primaryColor),
      }
    : undefined;
  return (
    <div className="answel-survey-nps">
      <div className="answel-survey-nps-labels">
        <span>{t("survey.notLikely")}</span>
        <span>{t("survey.veryLikely")}</span>
      </div>
      <div className="answel-survey-nps-scale">
        {Array.from({ length: 11 }, (_, i) => (
          <button
            key={i}
            className={`answel-survey-nps-button ${value === i ? "answel-survey-nps-button-selected" : ""}`}
            onClick={() => onChange(i)}
            style={value === i ? selectedStyle : undefined}
          >
            {i}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumericScaleQuestion({
  value,
  onChange,
  options,
  primaryColor,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
  primaryColor?: string;
}) {
  const start = options?.scaleStart ?? 1;
  const end = options?.scaleEnd ?? 5;
  const range = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const selectedStyle = primaryColor
    ? {
        backgroundColor: primaryColor,
        borderColor: primaryColor,
        color: readableTextOnColor(primaryColor),
      }
    : undefined;

  return (
    <div className="answel-survey-numeric">
      <div className="answel-survey-numeric-labels">
        <span>{options?.startLabel || start}</span>
        <span>{options?.endLabel || end}</span>
      </div>
      <div className="answel-survey-numeric-scale">
        {range.map((n) => (
          <button
            key={n}
            className={`answel-survey-numeric-button ${value === n ? "answel-survey-numeric-button-selected" : ""}`}
            onClick={() => onChange(n)}
            style={value === n ? selectedStyle : undefined}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function StarRatingQuestion({
  value,
  onChange,
  options,
  primaryColor,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
  primaryColor?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const starAccent = primaryColor || "var(--answel-primary-text)";

  return (
    <div className="answel-survey-stars">
      <div className="answel-survey-stars-labels">
        <span>{options?.starLabels?.low || ""}</span>
        <span>{options?.starLabels?.high || ""}</span>
      </div>
      <div className="answel-survey-stars-container">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            className="answel-survey-star"
            onClick={() => onChange(star)}
            onMouseEnter={() => setHovered(star)}
            onMouseLeave={() => setHovered(null)}
          >
            <svg
              viewBox="0 0 24 24"
              fill={
                (hovered !== null ? star <= hovered : star <= (value || 0)) ? starAccent : "none"
              }
              stroke={starAccent}
              strokeWidth="2"
              className="answel-survey-star-icon"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

function EmojiRatingQuestion({
  value,
  onChange,
  options,
  primaryColor,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
  primaryColor?: string;
}) {
  const count = options?.emojiCount ?? 5;
  const emojis5 = ["😠", "😕", "😐", "🙂", "😄"];
  const emojis3 = ["😕", "😐", "🙂"];
  const emojis = count === 3 ? emojis3 : emojis5;

  return (
    <div className="answel-survey-emoji">
      <div className="answel-survey-emoji-labels">
        <span>{options?.emojiLabels?.low || ""}</span>
        <span>{options?.emojiLabels?.high || ""}</span>
      </div>
      <div className="answel-survey-emoji-container">
        {emojis.map((emoji, index) => (
          <button
            key={index}
            className={`answel-survey-emoji-button ${value === index + 1 ? "answel-survey-emoji-button-selected" : ""}`}
            onClick={() => onChange(index + 1)}
            style={value === index + 1 && primaryColor ? { borderColor: primaryColor } : undefined}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

function DropdownQuestion({
  value,
  onChange,
  options,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  options?: SurveyQuestion["options"];
}) {
  const t = useT();
  return (
    <div className="answel-survey-dropdown">
      <select
        className="answel-survey-select"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="" disabled>
          {t("survey.selectOption")}
        </option>
        {options?.choices?.map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
    </div>
  );
}

function TextQuestion({
  value,
  onChange,
  maxLength,
  multiline,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
}) {
  const t = useT();
  return (
    <div className="answel-survey-text">
      {multiline ? (
        <textarea
          className="answel-survey-textarea"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          rows={4}
          placeholder={t("survey.answerPlaceholder")}
        />
      ) : (
        <input
          type="text"
          className="answel-survey-input"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          placeholder={t("survey.answerPlaceholder")}
        />
      )}
      <div className="answel-survey-text-count">
        {(value || "").length}/{maxLength}
      </div>
    </div>
  );
}

function MultipleChoiceQuestion({
  value,
  onChange,
  options,
  primaryColor,
}: {
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  options?: SurveyQuestion["options"];
  primaryColor?: string;
}) {
  const allowMultiple = options?.allowMultiple ?? false;
  const selectedValues = Array.isArray(value) ? value : value ? [value] : [];
  const indicatorSelectedStyle = primaryColor
    ? {
        backgroundColor: primaryColor,
        borderColor: primaryColor,
        color: readableTextOnColor(primaryColor),
      }
    : undefined;

  const handleSelect = (choice: string) => {
    if (allowMultiple) {
      if (selectedValues.includes(choice)) {
        onChange(selectedValues.filter((selected) => selected !== choice));
      } else {
        onChange([...selectedValues, choice]);
      }
    } else {
      onChange(choice);
    }
  };

  return (
    <div className="answel-survey-multiple-choice">
      {options?.choices?.map((choice) => {
        const isSelected = selectedValues.includes(choice);
        return (
          <button
            key={choice}
            className={`answel-survey-choice ${isSelected ? "answel-survey-choice-selected" : ""}`}
            onClick={() => handleSelect(choice)}
            style={
              isSelected && primaryColor
                ? { borderColor: primaryColor, backgroundColor: `${primaryColor}10` }
                : undefined
            }
          >
            <span
              className={`answel-survey-choice-indicator ${allowMultiple ? "answel-survey-choice-checkbox" : "answel-survey-choice-radio"}`}
              style={isSelected ? indicatorSelectedStyle : undefined}
            >
              {isSelected &&
                (allowMultiple ? (
                  <Check size={12} strokeWidth={3} />
                ) : (
                  <span className="answel-survey-choice-dot" />
                ))}
            </span>
            {choice}
          </button>
        );
      })}
    </div>
  );
}
