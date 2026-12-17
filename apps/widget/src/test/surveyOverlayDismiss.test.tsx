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

/** A dismissed survey closes at once, whatever the "dismissed" impression does (#411). */
describe("SurveyOverlay dismiss", () => {
  const visitorId = "visitor_1" as Id<"visitors">;
  const mutationMock = vi.fn();

  const survey: Survey = {
    _id: "survey_1" as Id<"surveys">,
    name: "NPS",
    format: "small",
    showDismissButton: true,
    questions: [
      { id: "q1", type: "nps", title: "How likely are you to recommend us?", required: true },
    ],
  };

  function renderSurvey(onDismiss: () => void) {
    render(
      <SurveyOverlay
        survey={survey}
        visitorId={visitorId}
        sessionToken="wst_1"
        onComplete={vi.fn()}
        onDismiss={onDismiss}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
  }

  function dismissedCalls() {
    return mutationMock.mock.calls.filter(([args]) => args?.action === "dismissed");
  }

  beforeEach(() => {
    vi.clearAllMocks();
    (useMutation as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => mutationMock);
  });

  it("closes immediately while the dismissed impression is still pending", () => {
    mutationMock.mockImplementation(({ action }) =>
      action === "dismissed" ? new Promise(() => {}) : Promise.resolve(undefined)
    );
    const onDismiss = vi.fn();

    renderSurvey(onDismiss);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(dismissedCalls()).toHaveLength(1);
  });

  it("closes even when the dismissed impression fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mutationMock.mockImplementation(({ action }) =>
      action === "dismissed"
        ? Promise.reject(new Error("backend down"))
        : Promise.resolve(undefined)
    );
    const onDismiss = vi.fn();

    renderSurvey(onDismiss);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());
    consoleError.mockRestore();
  });

  it("dismisses a large survey with Escape and moves the focus into it (#516)", () => {
    mutationMock.mockResolvedValue(undefined);
    const onDismiss = vi.fn();
    render(
      <SurveyOverlay
        survey={{ ...survey, format: "large" }}
        visitorId={visitorId}
        sessionToken="wst_1"
        onComplete={vi.fn()}
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByRole("dialog")).toHaveFocus();

    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(escape);

    expect(escape.defaultPrevented).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape alone when the survey has no dismiss button", () => {
    const onDismiss = vi.fn();
    render(
      <SurveyOverlay
        survey={{ ...survey, format: "large", showDismissButton: false }}
        visitorId={visitorId}
        sessionToken="wst_1"
        onComplete={vi.fn()}
        onDismiss={onDismiss}
      />
    );
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
