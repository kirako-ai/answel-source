"use client";

import { resolveArticleSourceId } from "@answel/web-shared";
import { Alert, Badge, Button, Card } from "@answel/ui";
import { ArrowUpRight, Bot } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { formatAiModelLabel } from "@/app/ai-agent/format";
import { type InboxAiResponse, type InboxConversation } from "./inboxRenderTypes";

interface InboxAiReviewPanelProps {
  aiResponses: InboxAiResponse[] | undefined;
  orderedAiResponses: InboxAiResponse[] | undefined;
  selectedConversation: InboxConversation | null;
  onOpenArticle: (articleId: string) => void;
  onJumpToMessage: (messageId: Id<"messages">) => void;
  getHandoffReasonLabel: (reason: string | null | undefined) => string;
}

export function InboxAiReviewPanel({
  aiResponses,
  orderedAiResponses,
  selectedConversation,
  onOpenArticle,
  onJumpToMessage,
  getHandoffReasonLabel,
}: InboxAiReviewPanelProps): React.JSX.Element {
  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <div className="p-4 border-b">
        <h3 className="font-semibold flex items-center gap-2">
          <Bot className="h-4 w-4" />
          AI review
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Review AI responses, confidence, feedback, and handoff context.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {aiResponses === undefined ? (
          <p className="text-sm text-muted-foreground" data-testid="inbox-ai-review-loading">
            Loading AI responses...
          </p>
        ) : !orderedAiResponses || orderedAiResponses.length === 0 ? (
          selectedConversation?.aiWorkflow?.state === "handoff" ? (
            <Alert variant="warning" data-testid="inbox-ai-review-handoff-only" className="space-y-2">
              <p className="text-sm font-medium">
                Conversation was handed off before an AI response record was stored.
              </p>
              <p className="text-xs text-muted-foreground">
                Handoff reason: {getHandoffReasonLabel(selectedConversation.aiWorkflow.handoffReason)}
              </p>
            </Alert>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="inbox-ai-review-empty">
              No AI responses in this conversation yet.
            </p>
          )
        ) : (
          orderedAiResponses.map((response) => {
            const deliveredContext = response.deliveredResponseContext ?? {
              response: response.response,
              sources: response.sources,
              confidence: response.handedOff ? null : response.confidence,
            };
            const generatedContext = response.generatedResponseContext;
            const confidenceValue = generatedContext?.confidence ?? response.confidence;
            const confidenceLabel =
              response.handedOff && generatedContext ? "Candidate confidence" : "Confidence";
            const sourceLabel =
              response.handedOff && generatedContext ? "Candidate sources" : "Sources";
            const sourcesToShow =
              response.handedOff && generatedContext ? generatedContext.sources : response.sources;
            const isGenerationFailureHandoff =
              response.handoffReason === "AI returned an empty response" ||
              response.handoffReason === "AI generation failed" ||
              response.handoffReason === "AI returned an empty response and retry failed";

            return (
              <article
                key={response._id}
                className="rounded-lg border p-3 space-y-2"
                data-testid={`inbox-ai-review-entry-${response._id}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={response.handedOff ? "snoozed" : "ai"}>
                    <Bot className="h-3 w-3" />
                    {response.handedOff ? "AI handoff" : "AI handled"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {new Date(response.createdAt).toLocaleTimeString()}
                  </span>
                </div>

                <div className="space-y-1">
                  {response.handedOff && (
                    <p className="text-xs text-muted-foreground">
                      Delivered to visitor (handoff message)
                    </p>
                  )}
                  <p className="text-sm whitespace-pre-wrap">{deliveredContext.response}</p>
                </div>

                {response.handedOff && response.query.trim().length > 0 && (
                  <div className="space-y-1 rounded bg-muted px-2 py-2">
                    <p className="text-xs text-muted-foreground">
                      Visitor message that triggered this handoff
                    </p>
                    <p className="text-sm whitespace-pre-wrap">{response.query}</p>
                  </div>
                )}

                {response.handedOff && generatedContext && (
                  <div className="space-y-1 rounded border border-status-ai/40 bg-status-ai/5 px-2 py-2">
                    <p className="text-xs font-medium text-status-ai">
                      Generated candidate response (not sent)
                    </p>
                    <p className="text-sm whitespace-pre-wrap">{generatedContext.response}</p>
                  </div>
                )}

                {response.handedOff && !generatedContext && (
                  <p className="rounded bg-surface-2 px-2 py-1 text-xs text-muted-foreground">
                    {isGenerationFailureHandoff
                      ? "No generated candidate response was produced for this handoff."
                      : "Generated candidate response unavailable for this legacy handoff record."}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="status" dotColor="ai">
                    {confidenceLabel} {Math.round(confidenceValue * 100)}%
                  </Badge>
                  <Badge variant="secondary" data-testid={`inbox-ai-review-model-${response._id}`}>
                    {formatAiModelLabel(response.model)}
                  </Badge>
                  {response.feedback && (
                    <Badge variant="secondary">
                      Feedback {response.feedback === "helpful" ? "helpful" : "not helpful"}
                    </Badge>
                  )}
                </div>

                {sourcesToShow.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">{sourceLabel}</p>
                    <ul className="flex flex-wrap gap-1">
                      {sourcesToShow.map((source, index) => {
                        const articleSourceId = resolveArticleSourceId(source);
                        return (
                          <li
                            key={`${response._id}-${source.id}-${index}`}
                            className="rounded border px-2 py-0.5 text-xs"
                          >
                            {articleSourceId ? (
                              <button
                                type="button"
                                className="text-status-ai underline underline-offset-2"
                                data-testid={`inbox-ai-review-source-link-${response._id}-${index}`}
                                onClick={() => onOpenArticle(articleSourceId)}
                              >
                                {source.title}
                              </button>
                            ) : (
                              <span
                                data-testid={`inbox-ai-review-source-text-${response._id}-${index}`}
                              >
                                {source.title}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {response.handedOff && (
                  <p className="rounded border border-status-snoozed/40 bg-status-snoozed/5 px-2 py-1 text-xs text-status-snoozed">
                    Handoff reason:{" "}
                    {getHandoffReasonLabel(
                      response.handoffReason ?? selectedConversation?.aiWorkflow?.handoffReason
                    )}
                  </p>
                )}

                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => onJumpToMessage(response.messageId)}
                    data-testid={`inbox-ai-review-jump-${response._id}`}
                  >
                    View in thread
                    <ArrowUpRight className="h-3 w-3 ml-1" />
                  </Button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </Card>
  );
}
