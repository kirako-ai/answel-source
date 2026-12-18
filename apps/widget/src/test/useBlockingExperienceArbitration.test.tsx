import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBlockingExperienceArbitration } from "../hooks/useBlockingExperienceArbitration";

describe("useBlockingExperienceArbitration", () => {
  it("prioritizes tour over outbound post and large survey candidates", async () => {
    const { result } = renderHook(() =>
      useBlockingExperienceArbitration({
        hasTourBlockingCandidate: true,
        hasOutboundPostBlockingCandidate: true,
        hasOutboundPostBlockingActive: false,
        hasLargeSurveyBlockingCandidate: true,
        hasLargeSurveyBlockingActive: false,
        tourBlockingActive: false,
      })
    );

    await waitFor(() => {
      expect(result.current.allowTourBlocking).toBe(true);
    });
    expect(result.current.allowOutboundPostBlocking).toBe(false);
    expect(result.current.allowLargeSurveyBlocking).toBe(false);
  });

  it("waits for higher-priority queries to resolve before granting outbound post or large survey", async () => {
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useBlockingExperienceArbitration>[0]) =>
        useBlockingExperienceArbitration(props),
      {
        initialProps: {
          hasTourBlockingCandidate: false,
          toursReady: false,
          hasOutboundPostBlockingCandidate: true,
          hasOutboundPostBlockingActive: false,
          outboundPostsReady: true,
          hasLargeSurveyBlockingCandidate: true,
          hasLargeSurveyBlockingActive: false,
          tourBlockingActive: false,
        },
      }
    );

    expect(result.current.activeBlockingExperience).toBeNull();
    expect(result.current.allowOutboundPostBlocking).toBe(false);
    expect(result.current.allowLargeSurveyBlocking).toBe(false);

    // Once tours resolve with a candidate, tour wins over the already-ready post and survey.
    rerender({
      hasTourBlockingCandidate: true,
      toursReady: true,
      hasOutboundPostBlockingCandidate: true,
      hasOutboundPostBlockingActive: false,
      outboundPostsReady: true,
      hasLargeSurveyBlockingCandidate: true,
      hasLargeSurveyBlockingActive: false,
      tourBlockingActive: false,
    });

    await waitFor(() => {
      expect(result.current.allowTourBlocking).toBe(true);
    });
    expect(result.current.allowOutboundPostBlocking).toBe(false);
    expect(result.current.allowLargeSurveyBlocking).toBe(false);

    // After tour finishes, outbound post takes over while large survey still waits.
    rerender({
      hasTourBlockingCandidate: false,
      toursReady: true,
      hasOutboundPostBlockingCandidate: true,
      hasOutboundPostBlockingActive: false,
      outboundPostsReady: true,
      hasLargeSurveyBlockingCandidate: true,
      hasLargeSurveyBlockingActive: false,
      tourBlockingActive: false,
    });

    await waitFor(() => {
      expect(result.current.allowOutboundPostBlocking).toBe(true);
    });
    expect(result.current.allowLargeSurveyBlocking).toBe(false);

    // After outbound post finishes, large survey gets the screen.
    rerender({
      hasTourBlockingCandidate: false,
      toursReady: true,
      hasOutboundPostBlockingCandidate: false,
      hasOutboundPostBlockingActive: false,
      outboundPostsReady: true,
      hasLargeSurveyBlockingCandidate: true,
      hasLargeSurveyBlockingActive: false,
      tourBlockingActive: false,
    });

    await waitFor(() => {
      expect(result.current.allowLargeSurveyBlocking).toBe(true);
    });
  });

  it("holds large survey while outbound posts are still loading", async () => {
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useBlockingExperienceArbitration>[0]) =>
        useBlockingExperienceArbitration(props),
      {
        initialProps: {
          hasTourBlockingCandidate: false,
          toursReady: true,
          hasOutboundPostBlockingCandidate: false,
          hasOutboundPostBlockingActive: false,
          outboundPostsReady: false,
          hasLargeSurveyBlockingCandidate: true,
          hasLargeSurveyBlockingActive: false,
          tourBlockingActive: false,
        },
      }
    );

    expect(result.current.allowLargeSurveyBlocking).toBe(false);

    rerender({
      hasTourBlockingCandidate: false,
      toursReady: true,
      hasOutboundPostBlockingCandidate: false,
      hasOutboundPostBlockingActive: false,
      outboundPostsReady: true,
      hasLargeSurveyBlockingCandidate: true,
      hasLargeSurveyBlockingActive: false,
      tourBlockingActive: false,
    });

    await waitFor(() => {
      expect(result.current.allowLargeSurveyBlocking).toBe(true);
    });
  });

  it("holds outbound post while a survey is already on screen until the survey closes (#479)", async () => {
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useBlockingExperienceArbitration>[0]) =>
        useBlockingExperienceArbitration(props),
      {
        initialProps: {
          hasTourBlockingCandidate: false,
          toursReady: true,
          hasOutboundPostBlockingCandidate: true,
          hasOutboundPostBlockingActive: false,
          outboundPostsReady: true,
          hasLargeSurveyBlockingCandidate: false,
          hasLargeSurveyBlockingActive: false,
          hasActiveSurvey: true,
          tourBlockingActive: false,
        },
      }
    );

    expect(result.current.activeBlockingExperience).toBeNull();
    expect(result.current.allowOutboundPostBlocking).toBe(false);

    // Once the visitor closes the survey (including its thank-you screen), the post takes over.
    rerender({
      hasTourBlockingCandidate: false,
      toursReady: true,
      hasOutboundPostBlockingCandidate: true,
      hasOutboundPostBlockingActive: false,
      outboundPostsReady: true,
      hasLargeSurveyBlockingCandidate: false,
      hasLargeSurveyBlockingActive: false,
      hasActiveSurvey: false,
      tourBlockingActive: false,
    });

    await waitFor(() => {
      expect(result.current.allowOutboundPostBlocking).toBe(true);
    });
  });
});
