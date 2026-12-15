import { describe, expect, it } from "vitest";
import { canDisplaySurvey, isSurveyHiddenByBlockingExperience } from "../utils/surveyTourGate";

const idle = {
  activeBlockingExperience: null,
  allowLargeSurveyBlocking: false,
  hasTourBlockingCandidate: false,
  tourBlockingActive: false,
  hasOutboundPostBlockingCandidate: false,
  hasOutboundPostBlockingActive: false,
  toursReady: true,
  outboundPostsReady: true,
} as const;

describe("canDisplaySurvey (#88, #396)", () => {
  it("shows a small survey when nothing else is on screen", () => {
    expect(canDisplaySurvey("small", idle)).toBe(true);
  });

  it("holds small and large surveys while tour or outbound post eligibility is still loading", () => {
    expect(canDisplaySurvey("small", { ...idle, toursReady: false })).toBe(false);
    expect(canDisplaySurvey("small", { ...idle, outboundPostsReady: false })).toBe(false);
    expect(
      canDisplaySurvey("large", {
        ...idle,
        activeBlockingExperience: "survey_large",
        allowLargeSurveyBlocking: true,
        toursReady: false,
      })
    ).toBe(false);
    expect(
      canDisplaySurvey("large", {
        ...idle,
        activeBlockingExperience: "survey_large",
        allowLargeSurveyBlocking: true,
        outboundPostsReady: false,
      })
    ).toBe(false);
  });

  it("holds a small survey while a tour is about to start, before arbitration has picked it", () => {
    expect(canDisplaySurvey("small", { ...idle, hasTourBlockingCandidate: true })).toBe(false);
  });

  it("holds a small survey while a tour is running", () => {
    expect(canDisplaySurvey("small", { ...idle, tourBlockingActive: true })).toBe(false);
    expect(canDisplaySurvey("small", { ...idle, activeBlockingExperience: "tour" })).toBe(false);
  });

  it("holds a small survey while an outbound post is pending or active", () => {
    expect(canDisplaySurvey("small", { ...idle, hasOutboundPostBlockingCandidate: true })).toBe(
      false
    );
    expect(canDisplaySurvey("small", { ...idle, hasOutboundPostBlockingActive: true })).toBe(false);
    expect(canDisplaySurvey("small", { ...idle, activeBlockingExperience: "outbound_post" })).toBe(
      false
    );
  });

  it("shows a large survey only when arbitration gives it the screen", () => {
    expect(canDisplaySurvey("large", idle)).toBe(false);
    expect(
      canDisplaySurvey("large", {
        ...idle,
        activeBlockingExperience: "survey_large",
        allowLargeSurveyBlocking: true,
      })
    ).toBe(true);
  });
});

describe("isSurveyHiddenByBlockingExperience (#88, #396)", () => {
  it("hides a small survey when a tour or outbound post takes over", () => {
    expect(
      isSurveyHiddenByBlockingExperience("small", {
        activeBlockingExperience: "tour",
        tourBlockingActive: false,
        hasOutboundPostBlockingActive: false,
      })
    ).toBe(true);
    expect(
      isSurveyHiddenByBlockingExperience("small", {
        activeBlockingExperience: null,
        tourBlockingActive: true,
        hasOutboundPostBlockingActive: false,
      })
    ).toBe(true);
    expect(
      isSurveyHiddenByBlockingExperience("small", {
        activeBlockingExperience: "outbound_post",
        tourBlockingActive: false,
        hasOutboundPostBlockingActive: false,
      })
    ).toBe(true);
    expect(
      isSurveyHiddenByBlockingExperience("small", {
        activeBlockingExperience: null,
        tourBlockingActive: false,
        hasOutboundPostBlockingActive: true,
      })
    ).toBe(true);
    expect(
      isSurveyHiddenByBlockingExperience("small", {
        activeBlockingExperience: null,
        tourBlockingActive: false,
        hasOutboundPostBlockingActive: false,
      })
    ).toBe(false);
  });

  it("does not hide a large survey via the small-survey gate", () => {
    expect(
      isSurveyHiddenByBlockingExperience("large", {
        activeBlockingExperience: "tour",
        tourBlockingActive: true,
        hasOutboundPostBlockingActive: true,
      })
    ).toBe(false);
  });
});
