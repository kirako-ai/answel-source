import { describe, expect, it } from "vitest";
import { canDisplaySurvey } from "../utils/surveyTourGate";

const idle = {
  activeBlockingExperience: null,
  allowLargeSurveyBlocking: false,
  hasTourBlockingCandidate: false,
  tourBlockingActive: false,
} as const;

describe("canDisplaySurvey (#88)", () => {
  it("shows a small survey when nothing else is on screen", () => {
    expect(canDisplaySurvey("small", idle)).toBe(true);
  });

  it("holds a small survey while a tour is about to start, before arbitration has picked it", () => {
    expect(canDisplaySurvey("small", { ...idle, hasTourBlockingCandidate: true })).toBe(false);
  });

  it("holds a small survey while a tour is running", () => {
    expect(canDisplaySurvey("small", { ...idle, tourBlockingActive: true })).toBe(false);
    expect(canDisplaySurvey("small", { ...idle, activeBlockingExperience: "tour" })).toBe(false);
  });

  it("holds a small survey while another blocking experience is shown", () => {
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
