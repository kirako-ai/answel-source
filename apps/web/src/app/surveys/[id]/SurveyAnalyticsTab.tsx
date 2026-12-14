"use client";

import { useMemo, useState } from "react";
import { Alert, AlertDescription, Button } from "@answel/ui";
import { getErrorMessage } from "@answel/web-shared";
import { Download } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useSurveyAnalyticsConvex, useSurveyResponsesConvex } from "../hooks/useSurveysConvex";
import type {
  Question,
  QuestionAnalytics,
  SurveyAnswerValue,
  SurveyPeriod,
  SurveyResponseItem,
} from "./surveyEditorTypes";

const DAY_MS = 24 * 60 * 60 * 1000;

const PERIODS: Array<{ id: SurveyPeriod; label: string; days: number | null }> = [
  { id: "7d", label: "7 Days", days: 7 },
  { id: "30d", label: "30 Days", days: 30 },
  { id: "90d", label: "90 Days", days: 90 },
  { id: "all", label: "All Time", days: null },
];

const TEXT_TYPES = new Set(["short_text", "long_text"]);

export function formatAnswer(value: SurveyAnswerValue | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return String(value);
}

export function respondentLabel(respondent: SurveyResponseItem["respondent"]): string {
  return respondent.name || respondent.email || "Anonymous";
}

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString();
}

function downloadCsv(csv: string, fileName: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

interface SurveyAnalyticsTabProps {
  surveyId: Id<"surveys">;
  questions: Question[];
}

export function SurveyAnalyticsTab({
  surveyId,
  questions,
}: SurveyAnalyticsTabProps): React.JSX.Element {
  const [period, setPeriod] = useState<SurveyPeriod>("30d");
  const startDate = useMemo(() => {
    const days = PERIODS.find((candidate) => candidate.id === period)?.days ?? null;
    return days === null ? undefined : Date.now() - days * DAY_MS;
  }, [period]);

  const { analytics, exportResponsesCsv } = useSurveyAnalyticsConvex(surveyId, startDate);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const handleExportCsv = async () => {
    setIsExporting(true);
    setExportError(null);
    setExportNotice(null);
    try {
      const result = await exportResponsesCsv(
        startDate === undefined ? { surveyId } : { surveyId, startDate }
      );
      downloadCsv(result.csv, result.fileName);
      if (result.truncated) {
        setExportNotice(
          `The export holds the ${result.maxRows} most recent responses of the period. Pick a shorter period to export the others.`
        );
      }
    } catch (error) {
      setExportError(getErrorMessage(error, "Failed to export responses"));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center rounded-lg border border-border bg-surface">
          {PERIODS.map((option, index) => (
            <button
              key={option.id}
              type="button"
              data-testid={`survey-period-${option.id}`}
              aria-pressed={period === option.id}
              onClick={() => setPeriod(option.id)}
              className={`px-3 py-1.5 text-sm ${
                period === option.id ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-surface-2"
              } ${index === 0 ? "rounded-l-lg" : index === PERIODS.length - 1 ? "rounded-r-lg" : ""}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <Button
          data-testid="survey-export-csv-button"
          onClick={() => void handleExportCsv()}
          disabled={isExporting}
        >
          <Download className="h-4 w-4 mr-2" />
          {isExporting ? "Exporting..." : "Export CSV"}
        </Button>
      </div>

      {exportError && (
        <Alert variant="destructive" data-testid="survey-export-error" className="py-3">
          <AlertDescription>{exportError}</AlertDescription>
        </Alert>
      )}
      {exportNotice && (
        <div
          data-testid="survey-export-notice"
          className="rounded-lg border border-border bg-surface px-4 py-3 text-sm text-muted-foreground"
        >
          {exportNotice}
        </div>
      )}

      {analytics ? (
        <>
          {analytics.partialSince !== null && (
            <Alert variant="warning" data-testid="survey-partial-notice" className="py-3">
              <AlertDescription>
                This period holds too many events to count them all. The figures below cover{" "}
                {formatDateTime(analytics.partialSince)} onwards.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <StatCard testId="survey-analytics-shown" label="Shown" value={analytics.impressions.shown} />
            <StatCard
              testId="survey-analytics-started"
              label="Started"
              value={analytics.impressions.started}
            />
            <StatCard
              testId="survey-analytics-completed"
              label="Completed"
              value={analytics.totalResponses}
            />
            <StatCard
              testId="survey-analytics-dismissed"
              label="Dismissed"
              value={analytics.impressions.dismissed}
            />
            <StatCard
              testId="survey-analytics-response-rate"
              label="Response Rate"
              value={`${analytics.responseRate}%`}
              hint="Completed / shown"
            />
            <StatCard
              testId="survey-analytics-completion-rate"
              label="Completion Rate"
              value={`${analytics.completionRate}%`}
              hint="Completed / started"
            />
          </div>

          <ResponsesOverTime data={analytics.responsesOverTime} />

          <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
            <h3 className="mb-4 font-medium text-foreground">Question Results</h3>
            <div className="space-y-6">
              {analytics.questions.map((qa) => (
                <QuestionResult
                  key={qa.questionId}
                  analytics={qa}
                  surveyId={surveyId}
                  startDate={startDate}
                />
              ))}
            </div>
          </div>

          <ResponsesList surveyId={surveyId} startDate={startDate} questions={questions} />
        </>
      ) : (
        <div className="py-12 text-center text-sm text-muted-foreground">Loading analytics...</div>
      )}
    </div>
  );
}

function StatCard({
  testId,
  label,
  value,
  hint,
}: {
  testId: string;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
      <div data-testid={testId} className="text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </div>
      <div className="text-sm text-muted-foreground">{label}</div>
      {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
    </div>
  );
}

function BarRow({
  label,
  count,
  share,
  testId,
}: {
  label: string;
  count: number;
  share: number;
  testId?: string;
}) {
  return (
    <div className="flex items-center gap-2" data-testid={testId}>
      <div className="w-32 truncate text-sm text-foreground" title={label}>
        {label}
      </div>
      <div className="h-4 flex-1 overflow-hidden rounded bg-surface-2">
        <div className="h-4 bg-primary" style={{ width: `${share}%` }} />
      </div>
      <div className="w-20 text-right text-sm tabular-nums text-foreground">
        {count} <span className="text-muted-foreground">({share}%)</span>
      </div>
    </div>
  );
}

function ResponsesOverTime({
  data,
}: {
  data: { granularity: "day" | "week"; points: Array<{ period: string; count: number }> };
}) {
  const max = Math.max(0, ...data.points.map((point) => point.count));
  const first = data.points[0];
  const last = data.points[data.points.length - 1];
  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-4" data-testid="survey-responses-over-time">
      <h3 className="mb-4 font-medium text-foreground">
        Responses per {data.granularity === "day" ? "day" : "week"}
      </h3>
      {max === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No responses in the selected period
        </p>
      ) : (
        <>
          <div className="flex items-end gap-px h-32">
            {data.points.map((point) => (
              <div
                key={point.period}
                className="flex-1 h-full flex items-end"
                title={`${point.period}: ${point.count}`}
              >
                <div
                  className="w-full rounded-t-sm bg-primary"
                  style={{ height: `${(point.count / max) * 100}%` }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground mt-2">
            <span>{first?.period}</span>
            <span>Max {max}</span>
            <span>{last?.period}</span>
          </div>
        </>
      )}
    </div>
  );
}

function QuestionResult({
  analytics: qa,
  surveyId,
  startDate,
}: {
  analytics: QuestionAnalytics;
  surveyId: Id<"surveys">;
  startDate: number | undefined;
}) {
  const ratingTotal = qa.ratingDistribution?.reduce((sum, bucket) => sum + bucket.count, 0) ?? 0;
  return (
    <div className="border-b border-border pb-4 last:border-0" data-testid={`survey-question-${qa.questionId}`}>
      <div className="flex items-center justify-between mb-2">
        <div>
          <span className="text-xs font-medium text-muted-foreground uppercase">
            {qa.questionType.replace(/_/g, " ")}
          </span>
          <div className="font-medium text-foreground">{qa.questionTitle}</div>
        </div>
        <div className="text-sm text-muted-foreground">{qa.totalResponses} responses</div>
      </div>

      {qa.nps && qa.totalResponses > 0 && (
        <div className="mb-3 space-y-2">
          <div>
            <span
              className={`text-2xl font-semibold tabular-nums ${
                qa.nps.score >= 50
                  ? "text-status-open"
                  : qa.nps.score >= 0
                    ? "text-status-snoozed"
                    : "text-status-error"
              }`}
            >
              {qa.nps.score}
            </span>
            <span className="text-sm text-muted-foreground ml-2">NPS Score</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded bg-surface-2">
            <div className="bg-status-open" style={{ width: `${qa.nps.promoterShare}%` }} />
            <div className="bg-status-snoozed" style={{ width: `${qa.nps.passiveShare}%` }} />
            <div className="bg-status-error" style={{ width: `${qa.nps.detractorShare}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div data-testid="survey-nps-promoters">
              Promoters (9-10): {qa.nps.promoters} ({qa.nps.promoterShare}%)
            </div>
            <div data-testid="survey-nps-passives">
              Passives (7-8): {qa.nps.passives} ({qa.nps.passiveShare}%)
            </div>
            <div data-testid="survey-nps-detractors">
              Detractors (0-6): {qa.nps.detractors} ({qa.nps.detractorShare}%)
            </div>
          </div>
        </div>
      )}

      {qa.average !== undefined && !qa.nps && (
        <div className="mb-2">
          <span className="text-2xl font-semibold text-foreground">{qa.average.toFixed(1)}</span>
          <span className="text-sm text-muted-foreground ml-2">Average</span>
        </div>
      )}

      {qa.ratingDistribution && ratingTotal > 0 && (
        <div className="space-y-1">
          {qa.ratingDistribution.map((bucket) => (
            <BarRow
              key={bucket.value}
              label={String(bucket.value)}
              count={bucket.count}
              share={Math.round((bucket.count / ratingTotal) * 100)}
            />
          ))}
        </div>
      )}

      {qa.choiceCounts && qa.totalResponses > 0 && (
        <div className="space-y-1">
          {qa.choiceCounts.map((choice) => (
            <BarRow
              key={choice.choice}
              testId="survey-choice-count"
              label={choice.choice}
              count={choice.count}
              share={choice.share}
            />
          ))}
        </div>
      )}

      {TEXT_TYPES.has(qa.questionType) && (
        <TextAnswers surveyId={surveyId} startDate={startDate} questionId={qa.questionId} />
      )}
    </div>
  );
}

function TextAnswers({
  surveyId,
  startDate,
  questionId,
}: {
  surveyId: Id<"surveys">;
  startDate: number | undefined;
  questionId: string;
}) {
  const { results, status, loadMore } = useSurveyResponsesConvex(surveyId, startDate, questionId, 5);
  if (status === "LoadingFirstPage") {
    return <p className="text-sm text-muted-foreground">Loading answers...</p>;
  }
  return (
    <div className="space-y-2" data-testid={`survey-text-answers-${questionId}`}>
      {results.length === 0 && status === "Exhausted" && (
        <p className="text-sm text-muted-foreground">No answers in the selected period</p>
      )}
      {results.map((response) => (
        <div key={response._id} className="rounded-lg border border-border bg-surface px-3 py-2">
          <p className="whitespace-pre-wrap text-sm text-foreground">
            {formatAnswer(response.answers.find((answer) => answer.questionId === questionId)?.value)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {respondentLabel(response.respondent)} · {formatDateTime(response.startedAt)}
          </p>
        </div>
      ))}
      {(status === "CanLoadMore" || status === "LoadingMore") && (
        <Button
          variant="outline"
          size="sm"
          disabled={status === "LoadingMore"}
          onClick={() => loadMore(10)}
        >
          {status === "LoadingMore" ? "Loading..." : "Load more answers"}
        </Button>
      )}
    </div>
  );
}

function ResponsesList({
  surveyId,
  startDate,
  questions,
}: {
  surveyId: Id<"surveys">;
  startDate: number | undefined;
  questions: Question[];
}) {
  const { results, status, loadMore } = useSurveyResponsesConvex(surveyId, startDate);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
      <h3 className="mb-4 font-medium text-foreground">Responses</h3>
      {status === "LoadingFirstPage" ? (
        <p className="text-sm text-muted-foreground">Loading responses...</p>
      ) : results.length === 0 && status === "Exhausted" ? (
        <p className="text-sm text-muted-foreground">No responses in the selected period</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {results.map((response) => {
            const isSelected = selectedId === response._id;
            return (
              <div key={response._id}>
                <button
                  type="button"
                  data-testid="survey-response-row"
                  aria-expanded={isSelected}
                  onClick={() => setSelectedId(isSelected ? null : response._id)}
                  className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left hover:bg-surface-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {respondentLabel(response.respondent)}
                    </div>
                    {response.respondent.name && response.respondent.email && (
                      <div className="text-xs text-muted-foreground truncate">
                        {response.respondent.email}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm">
                      {formatDateTime(response.completedAt ?? response.startedAt)}
                    </div>
                    <div className="text-xs text-muted-foreground">{response.status}</div>
                  </div>
                </button>
                {isSelected && (
                  <dl data-testid="survey-response-detail" className="space-y-2 bg-surface-2/60 px-3 py-3">
                    {questions.map((question) => {
                      const answer = response.answers.find(
                        (candidate) => candidate.questionId === question.id
                      );
                      const text = formatAnswer(answer?.value);
                      return (
                        <div key={question.id}>
                          <dt className="text-xs text-muted-foreground">{question.title}</dt>
                          <dd className="whitespace-pre-wrap text-sm text-foreground">
                            {text || <span className="text-muted-foreground">No answer</span>}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
              </div>
            );
          })}
        </div>
      )}
      {(status === "CanLoadMore" || status === "LoadingMore") && (
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          data-testid="survey-responses-load-more"
          disabled={status === "LoadingMore"}
          onClick={() => loadMore(10)}
        >
          {status === "LoadingMore" ? "Loading..." : "Load more responses"}
        </Button>
      )}
    </div>
  );
}
