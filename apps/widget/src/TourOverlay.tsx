import { useState, useEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { getPortalTarget } from "./portal";
import {
  TourConfettiLayer,
  TourEmergencyCloseButton,
  TourPointerBackdrop,
  TourPointerStepCard,
  TourPostBackdrop,
  TourPostStepCard,
  TourRecoveryModal,
  TourRouteHintModal,
} from "./tourOverlay/components";
import type { ElementPosition, TooltipPosition, TourOverlayProps } from "./tourOverlay/types";
import { useTourOverlayActions } from "./tourOverlay/useTourOverlayActions";
import { useTourOverlayPositioning } from "./tourOverlay/useTourOverlayPositioning";
import { useTourOverlaySession } from "./tourOverlay/useTourOverlaySession";
import { useT } from "./i18n";
import {
  computePrimaryFill,
  computePrimaryHoverFill,
  readableTextOnColor,
} from "./utils/themeColors";

/**
 * The tour's own button color (tour setting "buttonColor"), when set, replaces the client's
 * primary fill inside the tour only: buttons and highlight read the same CSS variables.
 */
function tourColorVariables(buttonColor: string | undefined, portal: HTMLElement) {
  if (!buttonColor) return undefined;
  const theme = portal.classList.contains("answel-theme-dark") ? "dark" : "light";
  const fill = computePrimaryFill(buttonColor, theme);
  return {
    "--answel-primary-fill": fill,
    "--answel-primary-fill-hover": computePrimaryHoverFill(fill),
    "--answel-text-on-primary-fill": readableTextOnColor(fill),
  } as CSSProperties;
}

export function TourOverlay({
  workspaceId,
  visitorId,
  sessionToken,
  availableTours,
  forcedTourId,
  allowBlockingTour = true,
  onBlockingActiveChange,
  onTourComplete,
  onTourDismiss,
}: TourOverlayProps) {
  const t = useT();
  const [elementPosition, setElementPosition] = useState<ElementPosition | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<TooltipPosition | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [advanceHint, setAdvanceHint] = useState<string | null>(null);
  const [routeHint, setRouteHint] = useState<string | null>(null);
  const [failureHint, setFailureHint] = useState<string | null>(null);
  const fieldListenerRef = useRef<(() => void) | null>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const skipInFlightRef = useRef(false);
  const skipHandledStepRef = useRef<string | null>(null);
  const routeCheckpointStepRef = useRef<string | null>(null);
  const checkpointStepRef = useRef<string | null>(null);
  const pendingStepScrollRef = useRef(false);
  const programmaticScrollInFlightRef = useRef(false);
  const scrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollForceRecomputeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    activeTour,
    currentStep,
    currentStepIndex,
    setCurrentStepIndex,
    suppressTour,
    unsuppressTour,
    moveToStepOrComplete,
    closeTourLocally,
  } = useTourOverlaySession({
    workspaceId,
    visitorId,
    sessionToken,
    availableTours,
    forcedTourId,
    allowBlockingTour,
    onBlockingActiveChange,
    onTourComplete,
    onTourDismiss,
    setElementPosition,
    setTooltipPosition,
    setShowConfetti,
    setShowMoreMenu,
    setAdvanceHint,
    setRouteHint,
    setFailureHint,
    skipHandledStepRef,
    routeCheckpointStepRef,
    checkpointStepRef,
    pendingStepScrollRef,
    programmaticScrollInFlightRef,
    scrollSettleTimerRef,
    scrollForceRecomputeTimerRef,
  });
  const isPointerStep = currentStep?.type === "pointer" || currentStep?.type === "video";
  const {
    checkpointCurrentStep,
    handleDismiss,
    handleDismissPermanentlyWithClose,
    handleNext,
    handleRestart,
    handleSkipCurrentStep,
    handleSnoozeWithClose,
  } = useTourOverlayActions({
    workspaceId,
    visitorId,
    sessionToken,
    activeTour,
    currentStep,
    currentStepIndex,
    setCurrentStepIndex,
    setAdvanceHint,
    setRouteHint,
    setFailureHint,
    setShowMoreMenu,
    suppressTour,
    unsuppressTour,
    moveToStepOrComplete,
    closeTourLocally,
    checkpointStepRef,
    pendingStepScrollRef,
    skipInFlightRef,
    skipHandledStepRef,
    fieldListenerRef,
  });
  const { updateElementPosition } = useTourOverlayPositioning({
    currentStep,
    isPointerStep,
    setElementPosition,
    setTooltipPosition,
    setRouteHint,
    setFailureHint,
    checkpointCurrentStep,
    handleNext,
    handleSkipCurrentStep,
    fieldListenerRef,
    routeCheckpointStepRef,
    skipHandledStepRef,
    pendingStepScrollRef,
    programmaticScrollInFlightRef,
    scrollSettleTimerRef,
    scrollForceRecomputeTimerRef,
  });

  // Escape closes the "more" menu when it is open, otherwise dismisses the tour, like its close
  // button. Caught in the capture phase and marked handled, so the widget window stays open.
  const isTourShown = Boolean(activeTour && currentStep);
  const escapeStateRef = useRef({ showMoreMenu, handleDismiss });
  escapeStateRef.current = { showMoreMenu, handleDismiss };
  useEffect(() => {
    if (!isTourShown) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      if (escapeStateRef.current.showMoreMenu) {
        setShowMoreMenu(false);
      } else {
        void escapeStateRef.current.handleDismiss();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [isTourShown]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    if (showMoreMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showMoreMenu]);

  const hasSecondaryActions =
    activeTour?.tour.displayMode === "until_dismissed" ||
    activeTour?.tour.allowSnooze ||
    (activeTour?.tour.allowRestart && currentStepIndex > 0);

  if (!activeTour || !currentStep) return null;

  const totalSteps = activeTour.steps.length;
  const buttonColor = activeTour.tour.buttonColor || undefined;
  const isPostStep = currentStep.type === "post";
  const buttonText =
    currentStep.customButtonText ||
    (currentStepIndex === totalSteps - 1 ? t("tour.done") : t("tour.next"));
  const canUseClickButton = (currentStep.advanceOn ?? "click") === "click";
  const showRecoveryModal = Boolean(
    !routeHint && (failureHint || (isPointerStep && elementPosition && !tooltipPosition))
  );
  const showDontShowAgain = activeTour.tour.displayMode === "until_dismissed";
  const showSnooze = Boolean(activeTour.tour.allowSnooze);
  const showRestart = Boolean(activeTour.tour.allowRestart && currentStepIndex > 0);

  const portal = getPortalTarget();

  return createPortal(
    <div
      className="answel-tour-overlay"
      data-testid="tour-overlay"
      style={tourColorVariables(buttonColor, portal)}
    >
      <TourEmergencyCloseButton onDismiss={handleDismiss} />

      {showRecoveryModal && (
        <TourRecoveryModal
          failureHint={failureHint}
          currentStepIndex={currentStepIndex}
          totalSteps={totalSteps}
          onRetry={() => {
            setFailureHint(null);
            updateElementPosition();
          }}
          onSkipStep={() => handleSkipCurrentStep("selector_missing")}
          onDismiss={handleDismiss}
        />
      )}

      {routeHint && (
        <TourRouteHintModal
          routeHint={routeHint}
          currentStepIndex={currentStepIndex}
          totalSteps={totalSteps}
          onDismiss={handleDismiss}
        />
      )}

      {!routeHint && isPointerStep && elementPosition && (
        <TourPointerBackdrop elementPosition={elementPosition} />
      )}

      {!routeHint && isPostStep && <TourPostBackdrop />}

      {!routeHint && isPointerStep && tooltipPosition && (
        <TourPointerStepCard
          currentStep={currentStep}
          currentStepIndex={currentStepIndex}
          totalSteps={totalSteps}
          tooltipPosition={tooltipPosition}
          advanceHint={advanceHint}
          hasSecondaryActions={Boolean(hasSecondaryActions)}
          showMoreMenu={showMoreMenu}
          moreMenuRef={moreMenuRef}
          buttonText={buttonText}
          canUseClickButton={canUseClickButton}
          showDontShowAgain={showDontShowAgain}
          showSnooze={showSnooze}
          showRestart={showRestart}
          onToggleMoreMenu={() => setShowMoreMenu((prev) => !prev)}
          onDismissPermanentlyWithClose={handleDismissPermanentlyWithClose}
          onSnoozeWithClose={handleSnoozeWithClose}
          onRestart={handleRestart}
          onNextClick={() => handleNext({ mode: "click" })}
          onDismiss={handleDismiss}
        />
      )}

      {!routeHint && isPostStep && (
        <TourPostStepCard
          currentStep={currentStep}
          currentStepIndex={currentStepIndex}
          totalSteps={totalSteps}
          advanceHint={advanceHint}
          hasSecondaryActions={Boolean(hasSecondaryActions)}
          showMoreMenu={showMoreMenu}
          moreMenuRef={moreMenuRef}
          buttonText={buttonText}
          canUseClickButton={canUseClickButton}
          showDontShowAgain={showDontShowAgain}
          showSnooze={showSnooze}
          onToggleMoreMenu={() => setShowMoreMenu((prev) => !prev)}
          onDismissPermanentlyWithClose={handleDismissPermanentlyWithClose}
          onSnoozeWithClose={handleSnoozeWithClose}
          onNextClick={() => handleNext({ mode: "click" })}
          onDismiss={handleDismiss}
        />
      )}

      {showConfetti && <TourConfettiLayer />}
    </div>,
    portal
  );
}
