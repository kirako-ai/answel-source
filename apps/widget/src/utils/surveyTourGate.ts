import type { BlockingExperience } from "../hooks/useBlockingExperienceArbitration";

type SurveyGateState = {
  activeBlockingExperience: BlockingExperience | null;
  allowLargeSurveyBlocking: boolean;
  hasTourBlockingCandidate: boolean;
  tourBlockingActive: boolean;
};

/** A guided tour is running or about to start: surveys wait for its end (#88). */
export function isTourPending(state: SurveyGateState): boolean {
  return (
    state.tourBlockingActive ||
    state.hasTourBlockingCandidate ||
    state.activeBlockingExperience === "tour"
  );
}

/** Whether a survey candidate may be displayed now. */
export function canDisplaySurvey(format: string | undefined, state: SurveyGateState): boolean {
  if (format === "large") {
    return state.allowLargeSurveyBlocking;
  }
  // Small surveys do not block the page, but they must not sit under a tour's backdrop
  return state.activeBlockingExperience === null && !isTourPending(state);
}
