import type { BlockingExperience } from "../hooks/useBlockingExperienceArbitration";

export type SurveyGateState = {
  activeBlockingExperience: BlockingExperience | null;
  allowLargeSurveyBlocking: boolean;
  hasTourBlockingCandidate: boolean;
  tourBlockingActive: boolean;
  hasOutboundPostBlockingCandidate?: boolean;
  hasOutboundPostBlockingActive?: boolean;
  toursReady?: boolean;
  outboundPostsReady?: boolean;
};

/** A guided tour is running, about to start, or still loading: surveys wait (#88, #396). */
export function isTourPending(state: SurveyGateState): boolean {
  return (
    state.toursReady === false ||
    state.tourBlockingActive ||
    state.hasTourBlockingCandidate ||
    state.activeBlockingExperience === "tour"
  );
}

/** An outbound post is running, about to start, or still loading: surveys wait (#396). */
export function isOutboundPostPending(state: SurveyGateState): boolean {
  return (
    state.outboundPostsReady === false ||
    Boolean(state.hasOutboundPostBlockingActive) ||
    Boolean(state.hasOutboundPostBlockingCandidate) ||
    state.activeBlockingExperience === "outbound_post"
  );
}

/** Whether a survey candidate may be displayed now. */
export function canDisplaySurvey(format: string | undefined, state: SurveyGateState): boolean {
  if (isTourPending(state) || isOutboundPostPending(state)) {
    return false;
  }
  if (format === "large") {
    return state.allowLargeSurveyBlocking;
  }
  // Small surveys do not block the page, but they must not sit under a tour or outbound post
  return state.activeBlockingExperience === null;
}

/** Whether a mounted small survey must be hidden because a blocking experience took over. */
export function isSurveyHiddenByBlockingExperience(
  format: string | undefined,
  state: Pick<
    SurveyGateState,
    "activeBlockingExperience" | "tourBlockingActive" | "hasOutboundPostBlockingActive"
  >
): boolean {
  if (format === "large") {
    return false;
  }
  return (
    state.tourBlockingActive ||
    state.activeBlockingExperience === "tour" ||
    Boolean(state.hasOutboundPostBlockingActive) ||
    state.activeBlockingExperience === "outbound_post"
  );
}
