import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  function shownCalls() {
    return mutationMock.mock.calls.filter(([args]) => args?.action === "shown");
  }

  function submitCalls() {
    return mutationMock.mock.calls.filter(([args]) => Array.isArray(args?.answers));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    (useMutation as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => mutationMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("records shown only when visible and does not double-count across visibility toggles or token refreshes", () => {
    const { rerender } = render(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        sessionToken="wst_1"
        isVisible={false}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    expect(shownCalls()).toHaveLength(0);

    rerender(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        sessionToken="wst_1"
        isVisible
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );
    expect(shownCalls()).toHaveLength(1);

    rerender(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        sessionToken="wst_2"
        isVisible={false}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );
    rerender(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        sessionToken="wst_2"
        isVisible
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );
    expect(shownCalls()).toHaveLength(1);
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

  it("passes the first-interaction timestamp as startedAt when submitting a response (#480)", async () => {
    const startTs = Date.UTC(2026, 11, 18, 12, 0, 10);
    const submitTs = Date.UTC(2026, 11, 18, 12, 0, 25);
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(startTs);

    render(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "9" }));
    nowSpy.mockReturnValue(submitTs);
    fireEvent.click(screen.getByRole("button", { name: "10" }));
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));

    await waitFor(() => expect(submitCalls()).toHaveLength(1));
    expect(submitCalls()[0][0]).toMatchObject({
      surveyId: survey._id,
      isComplete: true,
      startedAt: startTs,
    });
  });

  it("omits startedAt on submit when an optional survey is submitted without prior interaction", async () => {
    const optionalSurvey: Survey = {
      ...survey,
      questions: [
        { id: "q1", type: "nps", title: "How likely are you to recommend us?", required: false },
      ],
    };

    render(
      <SurveyOverlay
        survey={optionalSurvey}
        visitorId={visitorId}
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /submit/i }));

    await waitFor(() => expect(submitCalls()).toHaveLength(1));
    expect(submitCalls()[0][0]).not.toHaveProperty("startedAt");
  });
});
