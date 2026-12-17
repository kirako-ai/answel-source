import { useMemo, useRef, type ReactNode, type RefObject } from "react";
import type { ElementPosition, TooltipPosition, TourStep } from "./types";

import { useT } from "../i18n";
import { Button, IconButton } from "../components/ui";
import { MoreHorizontal, X } from "../icons";
import { useModalDialog } from "../hooks/useModalDialog";

type AsyncHandler = () => void | Promise<void>;

interface EmergencyCloseButtonProps {
  onDismiss: AsyncHandler;
}

export function TourEmergencyCloseButton({ onDismiss }: EmergencyCloseButtonProps) {
  const t = useT();
  return (
    <Button
      variant="outline"
      size="sm"
      className="answel-tour-exit"
      data-testid="tour-emergency-close"
      icon={<X size={14} />}
      onClick={() => {
        void onDismiss();
      }}
    >
      {t("tour.exit")}
    </Button>
  );
}

/** Step counter in mono: "2/5". */
function TourStepCounter({
  currentStepIndex,
  totalSteps,
  testId,
}: {
  currentStepIndex: number;
  totalSteps: number;
  testId?: string;
}) {
  return (
    <span className="answel-label" data-testid={testId}>
      {currentStepIndex + 1}/{totalSteps}
    </span>
  );
}

function TourCloseButton({ onDismiss }: { onDismiss: AsyncHandler }) {
  const t = useT();
  return (
    <IconButton
      className="answel-tour-close"
      label={t("tour.dismiss")}
      icon={<X size={16} />}
      onClick={() => {
        void onDismiss();
      }}
    />
  );
}

interface MoreMenuProps {
  moreMenuRef: RefObject<HTMLDivElement | null>;
  showMoreMenu: boolean;
  showDontShowAgain: boolean;
  showSnooze: boolean;
  showRestart?: boolean;
  onToggleMoreMenu: () => void;
  onDismissPermanentlyWithClose: AsyncHandler;
  onSnoozeWithClose: AsyncHandler;
  onRestart?: AsyncHandler;
}

function TourMoreMenu({
  moreMenuRef,
  showMoreMenu,
  showDontShowAgain,
  showSnooze,
  showRestart,
  onToggleMoreMenu,
  onDismissPermanentlyWithClose,
  onSnoozeWithClose,
  onRestart,
}: MoreMenuProps) {
  const t = useT();
  return (
    <div className="answel-tour-more-container" ref={moreMenuRef}>
      <IconButton
        label={t("tour.moreOptions")}
        icon={<MoreHorizontal size={16} />}
        aria-expanded={showMoreMenu}
        onClick={onToggleMoreMenu}
      />
      {showMoreMenu && (
        <div className="answel-tour-more-menu">
          {showDontShowAgain && (
            <button
              type="button"
              onClick={() => {
                void onDismissPermanentlyWithClose();
              }}
            >
              {t("tour.dontShowAgain")}
            </button>
          )}
          {showSnooze && (
            <button
              type="button"
              onClick={() => {
                void onSnoozeWithClose();
              }}
            >
              {t("tour.remindLater")}
            </button>
          )}
          {showRestart && onRestart && (
            <button
              type="button"
              onClick={() => {
                void onRestart();
              }}
            >
              {t("tour.restart")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface RecoveryModalProps {
  failureHint: string | null;
  currentStepIndex: number;
  totalSteps: number;
  onRetry: () => void;
  onSkipStep: AsyncHandler;
  onDismiss: AsyncHandler;
}

export function TourRecoveryModal({
  failureHint,
  currentStepIndex,
  totalSteps,
  onRetry,
  onSkipStep,
  onDismiss,
}: RecoveryModalProps) {
  const t = useT();
  return (
    <div className="answel-tour-modal answel-tour-modal-notice" data-testid="tour-recovery-hint">
      <div className="answel-tour-header">
        <TourStepCounter currentStepIndex={currentStepIndex} totalSteps={totalSteps} />
        <TourCloseButton onDismiss={onDismiss} />
      </div>
      <div>
        <h3 className="answel-tour-title">{t("tour.pausedTitle")}</h3>
        <div className="answel-tour-content">{failureHint ?? t("tour.renderFailed")}</div>
      </div>
      <div className="answel-tour-footer">
        <div className="answel-tour-actions">
          <Button variant="ghost" size="sm" onClick={onRetry}>
            {t("tour.retry")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void onSkipStep();
            }}
          >
            {t("tour.skipStep")}
          </Button>
          <Button
            size="sm"
            className="answel-tour-btn-primary"
            onClick={() => {
              void onDismiss();
            }}
          >
            {t("tour.close")}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface RouteHintModalProps {
  routeHint: string;
  currentStepIndex: number;
  totalSteps: number;
  onDismiss: AsyncHandler;
}

export function TourRouteHintModal({
  routeHint,
  currentStepIndex,
  totalSteps,
  onDismiss,
}: RouteHintModalProps) {
  const t = useT();
  return (
    <div className="answel-tour-modal answel-tour-modal-notice" data-testid="tour-route-hint">
      <div className="answel-tour-header">
        <TourStepCounter currentStepIndex={currentStepIndex} totalSteps={totalSteps} />
        <TourCloseButton onDismiss={onDismiss} />
      </div>
      <div>
        <h3 className="answel-tour-title">{t("tour.continueTitle")}</h3>
        <div className="answel-tour-content">{routeHint}</div>
      </div>
    </div>
  );
}

interface PointerBackdropProps {
  elementPosition: ElementPosition;
}

export function TourPointerBackdrop({ elementPosition }: PointerBackdropProps) {
  return (
    <div className="answel-tour-backdrop">
      <svg className="answel-tour-backdrop-svg" width="100%" height="100%">
        <defs>
          <mask id="answel-tour-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect
              x={elementPosition.left}
              y={elementPosition.top}
              width={elementPosition.width}
              height={elementPosition.height}
              rx="6"
              fill="black"
            />
          </mask>
        </defs>
        <rect
          className="answel-tour-backdrop-veil"
          width="100%"
          height="100%"
          mask="url(#answel-tour-mask)"
        />
      </svg>

      <div
        className="answel-tour-highlight"
        style={{
          top: elementPosition.top,
          left: elementPosition.left,
          width: elementPosition.width,
          height: elementPosition.height,
        }}
      />
    </div>
  );
}

export function TourPostBackdrop() {
  return <div className="answel-tour-backdrop answel-tour-backdrop-full" />;
}

interface StepCardProps {
  currentStep: TourStep;
  currentStepIndex: number;
  totalSteps: number;
  advanceHint: string | null;
  hasSecondaryActions: boolean;
  showMoreMenu: boolean;
  moreMenuRef: RefObject<HTMLDivElement | null>;
  buttonText: string;
  canUseClickButton: boolean;
  showDontShowAgain: boolean;
  showSnooze: boolean;
  onToggleMoreMenu: () => void;
  onDismissPermanentlyWithClose: AsyncHandler;
  onSnoozeWithClose: AsyncHandler;
  onNextClick: AsyncHandler;
  onDismiss: AsyncHandler;
}

/** Counter and close, then the step's title, media and text, then the actions. */
function TourStepCardBody({
  currentStep,
  currentStepIndex,
  totalSteps,
  advanceHint,
  hasSecondaryActions,
  showMoreMenu,
  moreMenuRef,
  buttonText,
  canUseClickButton,
  showDontShowAgain,
  showSnooze,
  showRestart,
  onToggleMoreMenu,
  onDismissPermanentlyWithClose,
  onSnoozeWithClose,
  onRestart,
  onNextClick,
  onDismiss,
  media,
}: StepCardProps & {
  showRestart?: boolean;
  onRestart?: AsyncHandler;
  /** Image or video, between the title and the text. */
  media?: ReactNode;
}) {
  return (
    <>
      <div className="answel-tour-header">
        <TourStepCounter
          currentStepIndex={currentStepIndex}
          totalSteps={totalSteps}
          testId="tour-step-progress"
        />
        <TourCloseButton onDismiss={onDismiss} />
      </div>
      <div>
        {currentStep.title && (
          <h3 className="answel-tour-title" data-testid="tour-step-title">
            {currentStep.title}
          </h3>
        )}
        {media}
        <div className="answel-tour-content">{currentStep.content}</div>
        {advanceHint && (
          <div className="answel-tour-hint" data-testid="tour-advance-guidance" role="status">
            {advanceHint}
          </div>
        )}
      </div>

      {(hasSecondaryActions || canUseClickButton) && (
        <div className="answel-tour-footer">
          <div className="answel-tour-actions">
            {hasSecondaryActions && (
              <TourMoreMenu
                moreMenuRef={moreMenuRef}
                showMoreMenu={showMoreMenu}
                showDontShowAgain={showDontShowAgain}
                showSnooze={showSnooze}
                showRestart={showRestart}
                onToggleMoreMenu={onToggleMoreMenu}
                onDismissPermanentlyWithClose={onDismissPermanentlyWithClose}
                onSnoozeWithClose={onSnoozeWithClose}
                onRestart={onRestart}
              />
            )}
            {canUseClickButton && (
              <Button
                size="sm"
                className="answel-tour-btn-primary"
                data-testid="tour-primary-action"
                onClick={() => {
                  void onNextClick();
                }}
              >
                {buttonText}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

interface PointerStepCardProps extends StepCardProps {
  tooltipPosition: TooltipPosition;
  showRestart: boolean;
  onRestart: AsyncHandler;
}

export function TourPointerStepCard({ tooltipPosition, ...props }: PointerStepCardProps) {
  const { currentStep } = props;
  return (
    <div
      className={`answel-tour-tooltip answel-tour-tooltip-${currentStep.size || "small"}`}
      style={{
        top: tooltipPosition.top,
        left: tooltipPosition.left,
        width: tooltipPosition.width,
        maxHeight: tooltipPosition.maxHeight,
      }}
      data-testid="tour-step-card"
      data-tour-layout={tooltipPosition.layout}
    >
      <TourStepCardBody
        {...props}
        media={
          currentStep.type === "video" && currentStep.mediaUrl ? (
            <video
              src={currentStep.mediaUrl}
              autoPlay
              loop
              muted
              playsInline
              className="answel-tour-video"
            />
          ) : undefined
        }
      />
    </div>
  );
}

export function TourPostStepCard(props: StepCardProps) {
  const { currentStep } = props;
  // Modal step: focus moves to the card and Tab stays inside; Escape is the tour's (TourOverlay)
  const cardRef = useRef<HTMLDivElement>(null);
  useModalDialog(cardRef, { active: true, trapFocus: true });
  return (
    <div
      ref={cardRef}
      className="answel-tour-modal"
      role="dialog"
      aria-modal="true"
      aria-label={currentStep.title || undefined}
      tabIndex={-1}
      data-testid="tour-step-card"
    >
      <TourStepCardBody
        {...props}
        media={
          currentStep.mediaUrl && currentStep.mediaType === "image" ? (
            <img src={currentStep.mediaUrl} alt="" className="answel-tour-image" />
          ) : currentStep.mediaUrl && currentStep.mediaType === "video" ? (
            <video
              src={currentStep.mediaUrl}
              autoPlay
              controls
              playsInline
              className="answel-tour-video"
            />
          ) : undefined
        }
      />
    </div>
  );
}

const CONFETTI_PIECES = 36;

/**
 * Completion confetti (tour option "showConfetti"): thin pieces in the client's primary fill and
 * the widget's neutrals, not a rainbow. Hidden when the visitor asks for reduced motion.
 */
export function TourConfettiLayer() {
  const pieces = useMemo(
    () =>
      Array.from({ length: CONFETTI_PIECES }, (_, index) => ({
        left: `${Math.random() * 100}%`,
        delay: `${Math.random() * 0.5}s`,
        tone: index % 3,
      })),
    []
  );
  return (
    <div className="answel-tour-confetti" aria-hidden="true">
      {pieces.map((piece, index) => (
        <div
          key={index}
          className={`answel-confetti-piece answel-confetti-piece-${piece.tone}`}
          style={{ left: piece.left, animationDelay: piece.delay }}
        />
      ))}
    </div>
  );
}
