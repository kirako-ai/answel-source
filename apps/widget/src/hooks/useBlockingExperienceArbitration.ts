import { useEffect, useMemo, useState } from "react";

export type BlockingExperience = "tour" | "outbound_post" | "survey_large";

interface UseBlockingExperienceArbitrationOptions {
  hasTourBlockingCandidate: boolean;
  toursReady?: boolean;
  hasOutboundPostBlockingCandidate: boolean;
  hasOutboundPostBlockingActive: boolean;
  outboundPostsReady?: boolean;
  hasLargeSurveyBlockingCandidate: boolean;
  hasLargeSurveyBlockingActive: boolean;
  hasActiveSurvey?: boolean;
  tourBlockingActive: boolean;
}

export function useBlockingExperienceArbitration({
  hasTourBlockingCandidate,
  toursReady = true,
  hasOutboundPostBlockingCandidate,
  hasOutboundPostBlockingActive,
  outboundPostsReady = true,
  hasLargeSurveyBlockingCandidate,
  hasLargeSurveyBlockingActive,
  hasActiveSurvey = false,
  tourBlockingActive,
}: UseBlockingExperienceArbitrationOptions) {
  const [activeBlockingExperience, setActiveBlockingExperience] =
    useState<BlockingExperience | null>(null);

  useEffect(() => {
    if (activeBlockingExperience !== null) {
      return;
    }

    // Priority order: tours, then outbound posts, then large surveys.
    // Wait for higher-priority eligibility queries to settle before granting lower-priority blockers.
    if (hasTourBlockingCandidate) {
      setActiveBlockingExperience("tour");
      return;
    }

    if (!toursReady) {
      return;
    }

    // Keep an already-open survey (including its thank-you screen) visible until the visitor
    // closes it; a time-triggered outbound post waits its turn (#479).
    if (hasActiveSurvey) {
      return;
    }

    if (hasOutboundPostBlockingCandidate) {
      setActiveBlockingExperience("outbound_post");
      return;
    }

    if (!outboundPostsReady) {
      return;
    }

    if (hasLargeSurveyBlockingCandidate) {
      setActiveBlockingExperience("survey_large");
    }
  }, [
    activeBlockingExperience,
    hasTourBlockingCandidate,
    toursReady,
    hasActiveSurvey,
    hasOutboundPostBlockingCandidate,
    outboundPostsReady,
    hasLargeSurveyBlockingCandidate,
  ]);

  useEffect(() => {
    if (activeBlockingExperience === null) {
      return;
    }

    if (activeBlockingExperience === "tour") {
      if (tourBlockingActive || hasTourBlockingCandidate) {
        return;
      }
      setActiveBlockingExperience(null);
      return;
    }

    if (activeBlockingExperience === "outbound_post") {
      if (hasOutboundPostBlockingActive || hasOutboundPostBlockingCandidate) {
        return;
      }
      setActiveBlockingExperience(null);
      return;
    }

    if (hasLargeSurveyBlockingActive || hasLargeSurveyBlockingCandidate) {
      return;
    }
    setActiveBlockingExperience(null);
  }, [
    activeBlockingExperience,
    tourBlockingActive,
    hasTourBlockingCandidate,
    hasOutboundPostBlockingActive,
    hasOutboundPostBlockingCandidate,
    hasLargeSurveyBlockingActive,
    hasLargeSurveyBlockingCandidate,
  ]);

  const allowTourBlocking = activeBlockingExperience === "tour";
  const allowOutboundPostBlocking = activeBlockingExperience === "outbound_post";
  const allowLargeSurveyBlocking = activeBlockingExperience === "survey_large";

  const hasAnyPendingBlockingCandidate = useMemo(
    () =>
      hasTourBlockingCandidate ||
      hasOutboundPostBlockingCandidate ||
      hasLargeSurveyBlockingCandidate,
    [hasTourBlockingCandidate, hasOutboundPostBlockingCandidate, hasLargeSurveyBlockingCandidate]
  );

  return {
    activeBlockingExperience,
    setActiveBlockingExperience,
    allowTourBlocking,
    allowOutboundPostBlocking,
    allowLargeSurveyBlocking,
    hasAnyPendingBlockingCandidate,
  };
}
