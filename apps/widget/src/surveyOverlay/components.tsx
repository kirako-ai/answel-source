import { useRef, useState, type ReactNode } from "react";
import type { SurveyQuestion } from "./types";
import { useT, type MessageKey } from "../i18n";
import { ClientLogo, IconButton, TextField, Textarea, classNames } from "../components/ui";
import { Angry, Check, ChevronDown, Frown, Laugh, Meh, Smile, Star, X } from "../icons";
import { useModalDialog } from "../hooks/useModalDialog";

interface SurveyContainerProps {
  children: ReactNode;
  onDismiss: () => void;
  showDismiss?: boolean;
  /** Mono label of the header: "Survey", or "Survey · 1/2" on a question. */
  label: string;
  /** Client logo from the messenger settings. */
  logoUrl?: string | null;
}

/** Card header of mockup screen 05: client logo, mono label, close button. */
function SurveyHeader({
  label,
  logoUrl,
  onDismiss,
  showDismiss,
}: Omit<SurveyContainerProps, "children">) {
  const t = useT();
  return (
    <div className="answel-survey-header">
      <ClientLogo logoUrl={logoUrl} className="answel-survey-logo" />
      <span className="answel-label answel-survey-step">{label}</span>
      {showDismiss && (
        <IconButton
          className="answel-survey-dismiss"
          label={t("common.dismiss")}
          icon={<X size={16} />}
          onClick={onDismiss}
        />
      )}
    </div>
  );
}

export function SmallFormatContainer({
  children,
  onDismiss,
  showDismiss,
  label,
  logoUrl,
}: SurveyContainerProps) {
  return (
    <div className="answel-survey-small" role="dialog" aria-label={label}>
      <SurveyHeader
        label={label}
        logoUrl={logoUrl}
        onDismiss={onDismiss}
        showDismiss={showDismiss}
      />
      {children}
    </div>
  );
}

export function LargeFormatContainer({
  children,
  onDismiss,
  showDismiss,
  label,
  logoUrl,
}: SurveyContainerProps) {
  // Modal over the page: focus moves in, Tab stays inside, Escape dismisses when allowed
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, {
    active: true,
    onEscape: showDismiss ? onDismiss : undefined,
    trapFocus: true,
  });
  return (
    <div className="answel-survey-overlay">
      <div className="answel-survey-backdrop" onClick={showDismiss ? onDismiss : undefined} />
      <div
        ref={dialogRef}
        className="answel-survey-large"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
      >
        <SurveyHeader
          label={label}
          logoUrl={logoUrl}
          onDismiss={onDismiss}
          showDismiss={showDismiss}
        />
        {children}
      </div>
    </div>
  );
}

interface SurveyQuestionRendererProps {
  question: SurveyQuestion;
  value: unknown;
  onChange: (value: unknown) => void;
}

export function SurveyQuestionRenderer({ question, value, onChange }: SurveyQuestionRendererProps) {
  switch (question.type) {
    case "nps":
      return <NPSQuestion value={value as number | undefined} onChange={onChange} />;
    case "numeric_scale":
      return (
        <NumericScaleQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
        />
      );
    case "star_rating":
      return (
        <StarRatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
        />
      );
    case "emoji_rating":
      return (
        <FaceRatingQuestion
          value={value as number | undefined}
          onChange={onChange}
          options={question.options}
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
        />
      );
    default:
      return null;
  }
}

/** Labels under a scale, in mono: low end on the left, high end on the right. */
function ScaleLabels({ low, high }: { low?: ReactNode; high?: ReactNode }) {
  if (!low && !high) return null;
  return (
    <div className="answel-survey-scale-labels">
      <span className="answel-label">{low}</span>
      <span className="answel-label">{high}</span>
    </div>
  );
}

/** Row of bordered mono buttons, the selected one on the primary fill (NPS, numeric scale). */
function NumberScale({
  values,
  value,
  onChange,
  buttonClassName,
}: {
  values: number[];
  value: number | undefined;
  onChange: (value: number) => void;
  buttonClassName: string;
}) {
  return (
    <div className="answel-survey-scale">
      {values.map((n) => (
        <button
          key={n}
          type="button"
          className={classNames(
            "answel-survey-scale-button",
            buttonClassName,
            value === n && "answel-survey-scale-button-selected"
          )}
          aria-pressed={value === n}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

function NPSQuestion({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  const t = useT();
  return (
    <div>
      <NumberScale
        values={Array.from({ length: 11 }, (_, i) => i)}
        value={value}
        onChange={onChange}
        buttonClassName="answel-survey-nps-button"
      />
      <ScaleLabels low={t("survey.notLikely")} high={t("survey.veryLikely")} />
    </div>
  );
}

function NumericScaleQuestion({
  value,
  onChange,
  options,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
}) {
  const start = options?.scaleStart ?? 1;
  const end = options?.scaleEnd ?? 5;
  const range = Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);

  return (
    <div>
      <NumberScale
        values={range}
        value={value}
        onChange={onChange}
        buttonClassName="answel-survey-numeric-button"
      />
      <ScaleLabels low={options?.startLabel || start} high={options?.endLabel || end} />
    </div>
  );
}

function StarRatingQuestion({
  value,
  onChange,
  options,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
}) {
  const t = useT();
  const [hovered, setHovered] = useState<number | null>(null);
  const shown = hovered ?? value ?? 0;

  return (
    <div>
      <div className="answel-survey-rating">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            className={classNames(
              "answel-survey-rating-button",
              "answel-survey-star",
              star <= shown && "answel-survey-star-on"
            )}
            aria-label={t("survey.starLabel", { value: star, total: 5 })}
            aria-pressed={value === star}
            onClick={() => onChange(star)}
            onMouseEnter={() => setHovered(star)}
            onMouseLeave={() => setHovered(null)}
          >
            <Star size={18} />
          </button>
        ))}
      </div>
      <ScaleLabels low={options?.starLabels?.low} high={options?.starLabels?.high} />
    </div>
  );
}

const FACES_5 = [
  { Icon: Angry, label: "survey.rating.veryUnhappy" },
  { Icon: Frown, label: "survey.rating.unhappy" },
  { Icon: Meh, label: "survey.rating.neutral" },
  { Icon: Smile, label: "survey.rating.happy" },
  { Icon: Laugh, label: "survey.rating.veryHappy" },
] as const satisfies ReadonlyArray<{ Icon: unknown; label: MessageKey }>;

const FACES_3 = [FACES_5[1], FACES_5[2], FACES_5[3]] as const;

/**
 * Question type "emoji_rating": a 3- or 5-step scale of stroke faces, no emoji. The stored
 * value is unchanged: the step's position, from 1 (most unhappy) to 3 or 5 (happiest).
 */
function FaceRatingQuestion({
  value,
  onChange,
  options,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  options?: SurveyQuestion["options"];
}) {
  const t = useT();
  const faces = options?.emojiCount === 3 ? FACES_3 : FACES_5;

  return (
    <div>
      <div className="answel-survey-rating">
        {faces.map(({ Icon, label }, index) => {
          const step = index + 1;
          return (
            <button
              key={step}
              type="button"
              className={classNames(
                "answel-survey-rating-button",
                value === step && "answel-survey-rating-button-selected"
              )}
              aria-label={t(label)}
              title={t(label)}
              aria-pressed={value === step}
              onClick={() => onChange(step)}
            >
              <Icon size={20} />
            </button>
          );
        })}
      </div>
      <ScaleLabels low={options?.emojiLabels?.low} high={options?.emojiLabels?.high} />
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
      <ChevronDown size={16} className="answel-survey-select-icon" />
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
    <div>
      {multiline ? (
        <Textarea
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          rows={4}
          maxRows={8}
          placeholder={t("survey.answerPlaceholder")}
        />
      ) : (
        <TextField
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          placeholder={t("survey.answerPlaceholder")}
        />
      )}
      <div className="answel-label answel-survey-text-count">
        {(value || "").length}/{maxLength}
      </div>
    </div>
  );
}

function MultipleChoiceQuestion({
  value,
  onChange,
  options,
}: {
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  options?: SurveyQuestion["options"];
}) {
  const allowMultiple = options?.allowMultiple ?? false;
  const selectedValues = Array.isArray(value) ? value : value ? [value] : [];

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
            type="button"
            className={classNames(
              "answel-survey-choice",
              isSelected && "answel-survey-choice-selected"
            )}
            aria-pressed={isSelected}
            onClick={() => handleSelect(choice)}
          >
            <span
              className={classNames(
                "answel-survey-choice-indicator",
                allowMultiple ? "answel-survey-choice-checkbox" : "answel-survey-choice-radio"
              )}
            >
              {isSelected &&
                (allowMultiple ? (
                  <Check size={12} strokeWidth={3} />
                ) : (
                  <span className="answel-survey-choice-dot" />
                ))}
            </span>
            <span className="answel-survey-choice-label">{choice}</span>
          </button>
        );
      })}
    </div>
  );
}
