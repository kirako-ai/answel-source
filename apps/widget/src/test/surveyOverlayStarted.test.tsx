import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMutation } from "convex/react";
import type { Id } from "@answel/convex/dataModel";
import { SurveyOverlay } from "../SurveyOverlay";
import type { Survey } from "../surveyOverlay/types";

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

/** The "started" impression is recorded once, with or without an intro step (#315). */
describe("SurveyOverlay started impression", () => {
  const visitorId = "visitor_1" as Id<"visitors">;
  const mutationMock = vi.fn().mockResolvedValue(undefined);

  const survey: Survey = {
    _id: "survey_1" as Id<"surveys">,
    name: "NPS",
    format: "small",
    questions: [
      { id: "q1", type: "nps", title: "How likely are you to recommend us?", required: true },
    ],
  };

  function startedCalls() {
    return mutationMock.mock.calls.filter(([args]) => args?.action === "started");
  }

  beforeEach(() => {
    vi.clearAllMocks();
    (useMutation as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => mutationMock);
  });

  it("records started on the first answer when the survey has no intro step", () => {
    render(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    expect(startedCalls()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "9" }));
    fireEvent.click(screen.getByRole("button", { name: "10" }));
    expect(startedCalls()).toHaveLength(1);
  });

  it("records started once when the visitor leaves the intro step", () => {
    render(
      <SurveyOverlay
        survey={{ ...survey, introStep: { title: "Quick question", buttonText: "Start" } }}
        visitorId={visitorId}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "9" }));
    expect(startedCalls()).toHaveLength(1);
  });
});
