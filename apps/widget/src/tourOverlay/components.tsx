import type { RefObject } from "react";
import type { ElementPosition, TooltipPosition, TourStep } from "./types";

import { useT } from "../i18n";
import { readableTextOnColor } from "../utils/themeColors";
import { MoreHorizontal, X } from "../icons";

type AsyncHandler = () => void | Promise<void>;

interface EmergencyCloseButtonProps {
  onDismiss: AsyncHandler;
}

export function TourEmergencyCloseButton({ onDismiss }: EmergencyCloseButtonProps) {
  const t = useT();
  return (
    <button
      type="button"
      data-testid="tour-emergency-close"
      onClick={() => {
        void onDismiss();
      }}
      style={{
        position: "fixed",
        top: 12,
        right: 12,
        zIndex: "var(--answel-z-float)",
        pointerEvents: "auto",
        border: "none",
        borderRadius: 999,
        background: "rgba(0, 0, 0, 0.8)",
        color: "#fff",
        padding: "8px 12px",
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {t("tour.exit")}
    </button>
  );
}

interface RecoveryModalProps {
  failureHint: string | null;
  currentStepIndex: number;
  totalSteps: number;
  buttonColor?: string;
  onRetry: () => void;
  onSkipStep: AsyncHandler;
  onDismiss: AsyncHandler;
}

export function TourRecoveryModal({
  failureHint,
  currentStepIndex,
  totalSteps,
  buttonColor,
  onRetry,
  onSkipStep,
  onDismiss,
}: RecoveryModalProps) {
  const t = useT();
  return (
    <div
      className="answel-tour-modal"
      style={{ maxWidth: 460, zIndex: "var(--answel-z-raised)" }}
      data-testid="tour-recovery-hint"
    >
      <h3 className="answel-tour-title">{t("tour.pausedTitle")}</h3>
      <div className="answel-tour-content">{failureHint ?? t("tour.renderFailed")}</div>
      <div className="answel-tour-footer">
        <div className="answel-tour-progress">
          {currentStepIndex + 1} / {totalSteps}
        </div>
        <div className="answel-tour-actions">
          <button onClick={onRetry} className="answel-tour-btn-secondary">
            {t("tour.retry")}
          </button>
          <button
            onClick={() => {
              void onSkipStep();
            }}
            className="answel-tour-btn-secondary"
          >
            {t("tour.skipStep")}
          </button>
          <button
            onClick={() => {
              void onDismiss();
            }}
            className="answel-tour-btn-primary"
            style={
              buttonColor
                ? { backgroundColor: buttonColor, color: readableTextOnColor(buttonColor) }
                : undefined
            }
          >
            {t("tour.close")}
          </button>
        </div>
      </div>
      <button
        onClick={() => {
          void onDismiss();
        }}
        className="answel-tour-close"
        aria-label={t("tour.dismiss")}
      >
        <X size={16} />
      </button>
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
    <div
      className="answel-tour-modal"
      style={{ maxWidth: 420, zIndex: "var(--answel-z-raised)" }}
      data-testid="tour-route-hint"
    >
      <div className="answel-tour-body">
        <h3 className="answel-tour-title">{t("tour.continueTitle")}</h3>
        <div className="answel-tour-content">{routeHint}</div>
      </div>
      <div className="answel-tour-footer">
        <div className="answel-tour-progress">
          {currentStepIndex + 1} / {totalSteps}
        </div>
      </div>
      <button
        onClick={() => {
          void onDismiss();
        }}
        className="answel-tour-close"
        aria-label={t("tour.dismiss")}
      >
        <X size={16} />
      </button>
    </div>
  );
}

interface PointerBackdropProps {
  elementPosition: ElementPosition;
  buttonColor?: string;
}

export function TourPointerBackdrop({ elementPosition, buttonColor }: PointerBackdropProps) {
  return (
    <div className="answel-tour-backdrop">
      <svg width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0 }}>
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect
              x={elementPosition.left}
              y={elementPosition.top}
              width={elementPosition.width}
              height={elementPosition.height}
              rx="4"
              fill="black"
            />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,0.5)" mask="url(#tour-mask)" />
      </svg>

      <div
        className="answel-tour-highlight"
        style={{
          top: elementPosition.top,
          left: elementPosition.left,
          width: elementPosition.width,
          height: elementPosition.height,
          ...(buttonColor ? { borderColor: buttonColor } : {}),
        }}
      />
    </div>
  );
}

export function TourPostBackdrop() {
  return <div className="answel-tour-backdrop answel-tour-backdrop-full" />;
}

interface PointerStepCardProps {
  currentStep: TourStep;
  currentStepIndex: number;
  totalSteps: number;
  tooltipPosition: TooltipPosition;
  advanceHint: string | null;
  hasSecondaryActions: boolean;
  showMoreMenu: boolean;
  moreMenuRef: RefObject<HTMLDivElement | null>;
  buttonColor?: string;
  buttonText: string;
  canUseClickButton: boolean;
  showDontShowAgain: boolean;
  showSnooze: boolean;
  showRestart: boolean;
  onToggleMoreMenu: () => void;
  onDismissPermanentlyWithClose: AsyncHandler;
  onSnoozeWithClose: AsyncHandler;
  onRestart: AsyncHandler;
  onNextClick: AsyncHandler;
  onDismiss: AsyncHandler;
}

export function TourPointerStepCard({
  currentStep,
  currentStepIndex,
  totalSteps,
  tooltipPosition,
  advanceHint,
  hasSecondaryActions,
  showMoreMenu,
  moreMenuRef,
  buttonColor,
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
}: PointerStepCardProps) {
  const t = useT();
  return (
    <div
      className={`answel-tour-tooltip answel-tour-tooltip-${currentStep.size || "small"} ${
        tooltipPosition.layout === "fallback" ? "answel-tour-tooltip-fallback" : ""
      }`}
      style={{
        top: tooltipPosition.top,
        left: tooltipPosition.left,
        width: tooltipPosition.width,
        maxHeight: tooltipPosition.maxHeight,
      }}
      data-testid="tour-step-card"
      data-tour-layout={tooltipPosition.layout}
    >
      <div className="answel-tour-body">
        {currentStep.title && (
          <h3 className="answel-tour-title" data-testid="tour-step-title">
            {currentStep.title}
          </h3>
        )}
        <div className="answel-tour-content">{currentStep.content}</div>

        {currentStep.type === "video" && currentStep.mediaUrl && (
          <video
            src={currentStep.mediaUrl}
            autoPlay
            loop
            muted
            playsInline
            className="answel-tour-video"
          />
        )}

        {advanceHint && (
          <div
            className="answel-tour-content"
            style={{ marginTop: 8 }}
            data-testid="tour-advance-guidance"
          >
            {advanceHint}
          </div>
        )}
      </div>

      <div className="answel-tour-footer">
        <div className="answel-tour-progress" data-testid="tour-step-progress">
          {currentStepIndex + 1} / {totalSteps}
        </div>
        <div className="answel-tour-actions">
          {hasSecondaryActions && (
            <div className="answel-tour-more-container" ref={moreMenuRef}>
              <button
                onClick={onToggleMoreMenu}
                className="answel-tour-btn-more"
                aria-label={t("tour.moreOptions")}
              >
                <MoreHorizontal size={18} />
              </button>
              {showMoreMenu && (
                <div className="answel-tour-more-menu">
                  {showDontShowAgain && (
                    <button
                      onClick={() => {
                        void onDismissPermanentlyWithClose();
                      }}
                    >
                      {t("tour.dontShowAgain")}
                    </button>
                  )}
                  {showSnooze && (
                    <button
                      onClick={() => {
                        void onSnoozeWithClose();
                      }}
                    >
                      {t("tour.remindLater")}
                    </button>
                  )}
                  {showRestart && (
                    <button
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
          )}
          {canUseClickButton && (
            <button
              onClick={() => {
                void onNextClick();
              }}
              className="answel-tour-btn-primary"
              style={
                buttonColor
                  ? { backgroundColor: buttonColor, color: readableTextOnColor(buttonColor) }
                  : undefined
              }
              data-testid="tour-primary-action"
            >
              {buttonText}
            </button>
          )}
        </div>
      </div>

      <button
        onClick={() => {
          void onDismiss();
        }}
        className="answel-tour-close"
        aria-label={t("tour.dismiss")}
      >
        <X size={16} />
      </button>
    </div>
  );
}

interface PostStepCardProps {
  currentStep: TourStep;
  currentStepIndex: number;
  totalSteps: number;
  advanceHint: string | null;
  hasSecondaryActions: boolean;
  showMoreMenu: boolean;
  moreMenuRef: RefObject<HTMLDivElement | null>;
  buttonColor?: string;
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

export function TourPostStepCard({
  currentStep,
  currentStepIndex,
  totalSteps,
  advanceHint,
  hasSecondaryActions,
  showMoreMenu,
  moreMenuRef,
  buttonColor,
  buttonText,
  canUseClickButton,
  showDontShowAgain,
  showSnooze,
  onToggleMoreMenu,
  onDismissPermanentlyWithClose,
  onSnoozeWithClose,
  onNextClick,
  onDismiss,
}: PostStepCardProps) {
  const t = useT();
  return (
    <div className="answel-tour-modal" data-testid="tour-step-card">
      <div className="answel-tour-body">
        {currentStep.title && (
          <h3 className="answel-tour-title" data-testid="tour-step-title">
            {currentStep.title}
          </h3>
        )}

        {currentStep.mediaUrl && currentStep.mediaType === "image" && (
          <img src={currentStep.mediaUrl} alt="" className="answel-tour-image" />
        )}
        {currentStep.mediaUrl && currentStep.mediaType === "video" && (
          <video
            src={currentStep.mediaUrl}
            autoPlay
            controls
            playsInline
            className="answel-tour-video"
          />
        )}

        <div className="answel-tour-content">{currentStep.content}</div>
        {advanceHint && (
          <div
            className="answel-tour-content"
            style={{ marginTop: 8 }}
            data-testid="tour-advance-guidance"
          >
            {advanceHint}
          </div>
        )}
      </div>

      <div className="answel-tour-footer">
        <div className="answel-tour-progress" data-testid="tour-step-progress">
          {currentStepIndex + 1} / {totalSteps}
        </div>
        <div className="answel-tour-actions">
          {hasSecondaryActions && (
            <div className="answel-tour-more-container" ref={moreMenuRef}>
              <button
                onClick={onToggleMoreMenu}
                className="answel-tour-btn-more"
                aria-label={t("tour.moreOptions")}
              >
                <MoreHorizontal size={18} />
              </button>
              {showMoreMenu && (
                <div className="answel-tour-more-menu">
                  {showDontShowAgain && (
                    <button
                      onClick={() => {
                        void onDismissPermanentlyWithClose();
                      }}
                    >
                      {t("tour.dontShowAgain")}
                    </button>
                  )}
                  {showSnooze && (
                    <button
                      onClick={() => {
                        void onSnoozeWithClose();
                      }}
                    >
                      {t("tour.remindLater")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {canUseClickButton && (
            <button
              onClick={() => {
                void onNextClick();
              }}
              className="answel-tour-btn-primary"
              style={
                buttonColor
                  ? { backgroundColor: buttonColor, color: readableTextOnColor(buttonColor) }
                  : undefined
              }
              data-testid="tour-primary-action"
            >
              {buttonText}
            </button>
          )}
        </div>
      </div>

      <button
        onClick={() => {
          void onDismiss();
        }}
        className="answel-tour-close"
        aria-label={t("tour.dismiss")}
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function TourConfettiLayer() {
  return (
    <div className="answel-tour-confetti">
      {Array.from({ length: 50 }).map((_, i) => (
        <div
          key={i}
          className="answel-confetti-piece"
          style={{
            left: `${Math.random() * 100}%`,
            animationDelay: `${Math.random() * 0.5}s`,
            backgroundColor: ["#ff0", "#f0f", "#0ff", "#f00", "#0f0", "#00f"][
              Math.floor(Math.random() * 6)
            ],
          }}
        />
      ))}
    </div>
  );
}
