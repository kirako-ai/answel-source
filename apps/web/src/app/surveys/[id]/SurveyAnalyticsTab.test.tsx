import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import type { Question, SurveyAnalytics, SurveyResponseItem } from "./surveyEditorTypes";

const analyticsCalls: Array<number | undefined> = [];
const responsesCalls: Array<{ startDate: number | undefined; questionId?: string }> = [];
const exportMock = vi.fn();
const loadMoreMock = vi.fn();
const state: {
  analytics: SurveyAnalytics | undefined;
  responses: SurveyResponseItem[];
  status: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
} = { analytics: undefined, responses: [], status: "Exhausted" };

vi.mock("../hooks/useSurveysConvex", () => ({
  useSurveyAnalyticsConvex: (_surveyId: string, startDate: number | undefined) => {
    analyticsCalls.push(startDate);
    return { analytics: state.analytics, exportResponsesCsv: exportMock };
  },
  useSurveyResponsesConvex: (
    _surveyId: string,
    startDate: number | undefined,
    questionId?: string
  ) => {
    responsesCalls.push({ startDate, questionId });
    const results = questionId
      ? state.responses.filter((response) =>
          response.answers.some((answer) => answer.questionId === questionId)
        )
      : state.responses;
    return { results, status: state.status, isLoading: false, loadMore: loadMoreMock };
  },
}));

import { SurveyAnalyticsTab, formatAnswer, respondentLabel } from "./SurveyAnalyticsTab";

const SURVEY_ID = "survey_1" as Id<"surveys">;
const DAY_MS = 24 * 60 * 60 * 1000;

const QUESTIONS: Question[] = [
  { id: "nps", type: "nps", title: "How likely are you to recommend us?", required: true },
  {
    id: "features",
    type: "multiple_choice",
    title: "Which features do you use?",
    required: false,
    options: { choices: ["Chat", "Tickets"], allowMultiple: true },
  },
  { id: "why", type: "long_text", title: "Tell us why", required: false },
];

const ANALYTICS: SurveyAnalytics = {
  partialSince: null,
  impressions: { shown: 10, started: 5, completed: 4, dismissed: 3 },
  totalResponses: 4,
  responseRate: 40,
  completionRate: 80,
  questions: [
    {
      questionId: "nps",
      questionTitle: "How likely are you to recommend us?",
      questionType: "nps",
      totalResponses: 4,
      average: 7.5,
      ratingDistribution: Array.from({ length: 11 }, (_, value) => ({
        value,
        count: value === 10 ? 2 : value === 8 ? 1 : value === 3 ? 1 : 0,
      })),
      nps: {
        score: 25,
        promoters: 2,
        passives: 1,
        detractors: 1,
        promoterShare: 50,
        passiveShare: 25,
        detractorShare: 25,
      },
    },
    {
      questionId: "features",
      questionTitle: "Which features do you use?",
      questionType: "multiple_choice",
      totalResponses: 3,
      choiceCounts: [
        { choice: "Chat", count: 2, share: 67 },
        { choice: "Tickets", count: 1, share: 33 },
      ],
    },
    {
      questionId: "why",
      questionTitle: "Tell us why",
      questionType: "long_text",
      totalResponses: 1,
    },
  ],
  responsesOverTime: {
    granularity: "day",
    points: [
      { period: "2026-12-10", count: 1 },
      { period: "2026-12-11", count: 3 },
    ],
  },
};

const RESPONSES: SurveyResponseItem[] = [
  {
    _id: "response_1",
    status: "completed",
    startedAt: Date.UTC(2026, 11, 11, 9),
    completedAt: Date.UTC(2026, 11, 11, 9, 1),
    respondent: { type: "visitor", name: "Ada Lovelace", email: "ada@example.com" },
    answers: [
      { questionId: "nps", value: 10 },
      { questionId: "features", value: ["Chat", "Tickets"] },
      { questionId: "why", value: "Fast answers" },
    ],
  },
  {
    _id: "response_2",
    status: "completed",
    startedAt: Date.UTC(2026, 11, 10, 9),
    completedAt: Date.UTC(2026, 11, 10, 9, 1),
    respondent: { type: "anonymous", name: null, email: null },
    answers: [{ questionId: "nps", value: 3 }],
  },
];

beforeEach(() => {
  analyticsCalls.length = 0;
  responsesCalls.length = 0;
  exportMock.mockReset();
  loadMoreMock.mockReset();
  state.analytics = ANALYTICS;
  state.responses = RESPONSES;
  state.status = "Exhausted";
});

describe("helpers", () => {
  it("formats answers and respondents", () => {
    expect(formatAnswer(["Chat", "Tickets"])).toBe("Chat, Tickets");
    expect(formatAnswer(null)).toBe("");
    expect(formatAnswer(true)).toBe("Yes");
    expect(respondentLabel({ type: "visitor", name: null, email: "a@b.c" })).toBe("a@b.c");
    expect(respondentLabel({ type: "anonymous", name: null, email: null })).toBe("Anonymous");
  });
});

describe("SurveyAnalyticsTab", () => {
  it("shows totals, rates, NPS segments, choice counts and responses per day", () => {
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);

    expect(screen.getByTestId("survey-analytics-shown")).toHaveTextContent("10");
    expect(screen.getByTestId("survey-analytics-started")).toHaveTextContent("5");
    expect(screen.getByTestId("survey-analytics-completed")).toHaveTextContent("4");
    expect(screen.getByTestId("survey-analytics-dismissed")).toHaveTextContent("3");
    expect(screen.getByTestId("survey-analytics-response-rate")).toHaveTextContent("40%");
    expect(screen.getByTestId("survey-analytics-completion-rate")).toHaveTextContent("80%");

    expect(screen.getByTestId("survey-nps-promoters")).toHaveTextContent("2 (50%)");
    expect(screen.getByTestId("survey-nps-passives")).toHaveTextContent("1 (25%)");
    expect(screen.getByTestId("survey-nps-detractors")).toHaveTextContent("1 (25%)");

    const choices = screen.getAllByTestId("survey-choice-count");
    expect(choices.map((row) => row.textContent)).toEqual(["Chat2 (67%)", "Tickets1 (33%)"]);

    const overTime = screen.getByTestId("survey-responses-over-time");
    expect(overTime).toHaveTextContent("Responses per day");
    expect(overTime).toHaveTextContent("2026-12-10");
    expect(overTime).toHaveTextContent("Max 3");

    const texts = screen.getByTestId("survey-text-answers-why");
    expect(texts).toHaveTextContent("Fast answers");
    expect(texts).toHaveTextContent("Ada Lovelace");
    expect(screen.queryByTestId("survey-partial-notice")).toBeNull();
  });

  it("defaults to 30 days and applies the chosen period to every query", () => {
    const before = Date.now();
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    const initial = analyticsCalls[analyticsCalls.length - 1]!;
    expect(initial).toBeGreaterThanOrEqual(before - 30 * DAY_MS);
    expect(initial).toBeLessThanOrEqual(Date.now() - 30 * DAY_MS);

    fireEvent.click(screen.getByTestId("survey-period-all"));
    expect(analyticsCalls[analyticsCalls.length - 1]).toBeUndefined();
    expect(responsesCalls.slice(-2).every((call) => call.startDate === undefined)).toBe(true);

    fireEvent.click(screen.getByTestId("survey-period-7d"));
    const sevenDays = analyticsCalls[analyticsCalls.length - 1]!;
    expect(Date.now() - sevenDays).toBeGreaterThanOrEqual(7 * DAY_MS);
    expect(Date.now() - sevenDays).toBeLessThan(8 * DAY_MS);
    expect(responsesCalls[responsesCalls.length - 1].startDate).toBe(sevenDays);
  });

  it("lists respondents and shows every answer of a clicked response", () => {
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    const rows = screen.getAllByTestId("survey-response-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Ada Lovelace");
    expect(rows[0]).toHaveTextContent("ada@example.com");
    expect(rows[1]).toHaveTextContent("Anonymous");

    fireEvent.click(rows[1]);
    const detail = screen.getByTestId("survey-response-detail");
    expect(within(detail).getByText("How likely are you to recommend us?")).toBeInTheDocument();
    expect(within(detail).getByText("3")).toBeInTheDocument();
    expect(within(detail).getAllByText("No answer")).toHaveLength(2);
  });

  it("loads more responses when more pages remain", () => {
    state.status = "CanLoadMore";
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    fireEvent.click(screen.getByTestId("survey-responses-load-more"));
    expect(loadMoreMock).toHaveBeenCalledWith(10);
  });

  it("warns when the figures are partial", () => {
    state.analytics = { ...ANALYTICS, partialSince: Date.UTC(2026, 11, 1) };
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    expect(screen.getByTestId("survey-partial-notice")).toBeInTheDocument();
  });

  it("exports the selected period and says when the export was cut", async () => {
    exportMock.mockResolvedValue({
      csv: "Response ID\n",
      fileName: "survey.csv",
      count: 5000,
      truncated: true,
      maxRows: 5000,
    });
    const createObjectURL = vi.fn(() => "blob:survey");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    fireEvent.click(screen.getByTestId("survey-period-90d"));
    fireEvent.click(screen.getByTestId("survey-export-csv-button"));

    await waitFor(() => expect(screen.getByTestId("survey-export-notice")).toBeInTheDocument());
    const args = exportMock.mock.calls[0][0] as { surveyId: string; startDate: number };
    expect(args.surveyId).toBe(SURVEY_ID);
    expect(Date.now() - args.startDate).toBeGreaterThanOrEqual(90 * DAY_MS);
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("shows the export error", async () => {
    exportMock.mockRejectedValue(new Error("Permission denied: data.export"));
    render(<SurveyAnalyticsTab surveyId={SURVEY_ID} questions={QUESTIONS} />);
    fireEvent.click(screen.getByTestId("survey-export-csv-button"));
    await waitFor(() =>
      expect(screen.getByTestId("survey-export-error")).toHaveTextContent(/permission denied/i)
    );
  });
});
