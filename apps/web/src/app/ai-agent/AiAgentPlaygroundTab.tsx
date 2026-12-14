"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Code2,
  CreditCard,
  ExternalLink,
  FlaskConical,
  Headset,
  Loader2,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  ToolCallInspector,
  cn,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import {
  useRunPlaygroundTest,
  type AiAgentSettingsSummary,
  type PlaygroundMode,
  type PlaygroundTestResult,
} from "./hooks/useAiAgentHubConvex";
import {
  formatAiModelLabel,
  formatKnowledgeSource,
  formatPercent,
  sanitizeUiError,
} from "./format";

const STARTER_PROMPTS: { text: string; icon: React.ReactNode }[] = [
  { text: "How does pricing work?", icon: <CreditCard /> },
  { text: "I want to cancel my subscription", icon: <LogOut /> },
  { text: "Can I talk to a human?", icon: <Headset /> },
  { text: "How do I install the SDK?", icon: <Code2 /> },
];

const MODE_LABELS: Record<PlaygroundMode, string> = {
  support: "Support Agent",
  visitor: "Visitor Agent",
};

const COMPOSER_MAX_HEIGHT = 160;

type ThreadTurn =
  | { id: number; role: "user"; content: string }
  | { id: number; role: "assistant"; content: string; result: PlaygroundTestResult }
  | { id: number; role: "error"; content: string };

function MonoChip({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <span
      className={cn(
        "rounded-md border border-border bg-surface-2/60 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]",
        className
      )}
    >
      {children}
    </span>
  );
}

function AgentAvatar(): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-status-ai/35 bg-surface-2/80 text-status-ai shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]"
    >
      <Bot className="h-3.5 w-3.5" />
    </span>
  );
}

function AssistantTurn({ result }: { result: PlaygroundTestResult }): React.JSX.Element {
  return (
    <div className="flex gap-3">
      <AgentAvatar />
      <div className="min-w-0 flex-1 space-y-3">
        {result.diagnostic && (
          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle className="font-mono text-xs">{result.diagnostic.code}</AlertTitle>
            <AlertDescription>
              {result.diagnostic.message} The retrieved knowledge below is still real.
            </AlertDescription>
          </Alert>
        )}

        <div className="rounded-2xl rounded-tl-md border border-border bg-surface/80 p-4 shadow-[inset_0_1px_0_var(--card-highlight)]">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {result.answer}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
            <MonoChip className="border-status-ai/30 text-status-ai">
              conf {formatPercent(result.confidence)}
            </MonoChip>
            <MonoChip>{result.latencyMs} ms</MonoChip>
            <MonoChip>{formatAiModelLabel(result.model)}</MonoChip>
            {result.wouldHandoff && (
              <Badge variant="snoozed" dotColor="snoozed" className="label-mono">
                Would handoff
              </Badge>
            )}
          </div>
          {result.wouldHandoff && result.handoffReason && (
            <p className="mt-2 text-xs text-status-snoozed">{result.handoffReason}</p>
          )}
        </div>

        {result.sources.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="label-mono mr-1 text-muted-foreground">Sources</span>
            {result.sources.map((source) => {
              const label = (
                <>
                  <span className="max-w-[16rem] truncate">{source.title}</span>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {formatPercent(source.relevanceScore)}
                  </span>
                </>
              );
              const chipClass =
                "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2/40 px-2.5 py-1 text-xs text-foreground";
              return source.url ? (
                <a
                  key={`${source.type}-${source.id}`}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    chipClass,
                    "transition-[border-color,box-shadow] duration-150 hover:border-status-ai/60 hover:shadow-[var(--glow-ai)]"
                  )}
                >
                  {label}
                  <ExternalLink className="h-3 w-3 text-muted-foreground" />
                </a>
              ) : (
                <span key={`${source.type}-${source.id}`} className={chipClass}>
                  {label}
                </span>
              );
            })}
          </div>
        )}

        {result.toolCalls.map((call, index) => (
          <ToolCallInspector
            key={`${call.name}-${index}`}
            name={call.name}
            status={call.status}
            input={call.input}
            result={call.result}
            latencyMs={call.durationMs}
          />
        ))}
      </div>
    </div>
  );
}

function InspectorRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[13px] text-foreground">{children}</dd>
    </div>
  );
}

interface AiAgentPlaygroundTabProps {
  workspaceId: Id<"workspaces">;
  settings: AiAgentSettingsSummary | undefined;
  initialMode: PlaygroundMode;
  initialPrompt?: string | null;
}

export function AiAgentPlaygroundTab({
  workspaceId,
  settings,
  initialMode,
  initialPrompt = null,
}: AiAgentPlaygroundTabProps): React.JSX.Element {
  const runPlaygroundTest = useRunPlaygroundTest();
  const [mode, setMode] = useState<PlaygroundMode>(initialMode);
  const [turns, setTurns] = useState<ThreadTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const nextId = useRef(0);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const lastAppliedPrompt = useRef<string | null>(null);
  const [loadedFromReplay, setLoadedFromReplay] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setTurns([]);
  }, [initialMode]);

  // Pre-fill (never auto-send) a question coming from a knowledge gap or a log replay.
  useEffect(() => {
    if (!initialPrompt || initialPrompt === lastAppliedPrompt.current) return;
    lastAppliedPrompt.current = initialPrompt;
    setDraft(initialPrompt);
    setLoadedFromReplay(true);
    textareaRef.current?.focus();
  }, [initialPrompt]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, isRunning]);

  // Auto-resizing composer (21st.dev Input Bar).
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_HEIGHT)}px`;
    el.style.overflowY = el.scrollHeight > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
  }, [draft]);

  const switchMode = (next: PlaygroundMode) => {
    if (next === mode) return;
    setMode(next);
    setTurns([]);
  };

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || isRunning) return;

    const history = turns.flatMap((turn) =>
      turn.role === "error" ? [] : [{ role: turn.role, content: turn.content }]
    );
    setTurns((current) => [...current, { id: nextId.current++, role: "user", content: message }]);
    setDraft("");
    setLoadedFromReplay(false);
    setIsRunning(true);
    try {
      const result = await runPlaygroundTest({ workspaceId, message, mode, history });
      const cleanAnswer = sanitizeUiError(
        result.answer,
        "AI generation is not configured yet. Retrieved knowledge sources are shown below."
      );
      const cleanResult: PlaygroundTestResult = {
        ...result,
        answer: cleanAnswer,
        diagnostic: result.diagnostic
          ? {
              ...result.diagnostic,
              message: sanitizeUiError(
                result.diagnostic.message,
                "AI generation is temporarily unavailable."
              ),
            }
          : null,
      };
      setTurns((current) => [
        ...current,
        { id: nextId.current++, role: "assistant", content: cleanAnswer, result: cleanResult },
      ]);
    } catch (error) {
      setTurns((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "error",
          content: sanitizeUiError(
            error,
            "The playground test is temporarily unavailable. Please try again in a moment."
          ),
        },
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  const activeSources =
    mode === "visitor"
      ? ["Help center", "Website"]
      : settings && settings.knowledgeSources.length > 0
        ? settings.knowledgeSources.map(formatKnowledgeSource)
        : [];
  const canSend = draft.trim().length > 0 && !isRunning;
  const isEmpty = turns.length === 0 && !isRunning;

  return (
    <div className="flex flex-col gap-6 lg:flex-row" data-testid="ai-agent-playground">
      <section className="terminal-card relative isolate flex min-h-[600px] min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
        {/* Ambient cyan halo along the top edge. */}
        <div
          aria-hidden="true"
          className="terminal-glow pointer-events-none absolute inset-x-0 top-0 -z-10 h-56"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div
            role="radiogroup"
            aria-label="Agent to test"
            className="inline-flex items-center gap-0.5 rounded-full border border-border bg-surface/80 p-0.5 shadow-[inset_0_1px_2px_rgb(0_0_0/0.2)]"
          >
            {(Object.keys(MODE_LABELS) as PlaygroundMode[]).map((option) => {
              const active = mode === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => switchMode(option)}
                  className={cn(
                    "inline-flex h-7 items-center gap-2 rounded-full px-3 text-xs font-medium transition-[color,background-color,box-shadow] duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                    active
                      ? "bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)] ring-1 ring-status-ai/35"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={
                      active ? "glow-dot-ai" : "h-1.5 w-1.5 rounded-full bg-muted-foreground/50"
                    }
                  />
                  {MODE_LABELS[option]}
                </button>
              );
            })}
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTurns([])}
            disabled={turns.length === 0 || isRunning}
            className="text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </Button>
        </div>

        <div className="relative flex-1 overflow-y-auto" aria-live="polite">
          {isEmpty ? (
            <div className="relative flex h-full flex-col items-center justify-center gap-6 px-4 py-14 text-center">
              <div
                aria-hidden="true"
                className="terminal-dot-grid pointer-events-none absolute inset-0 -z-10 [-webkit-mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
              />
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-status-ai/35 bg-surface-2/80 text-status-ai shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]"
              >
                <Sparkles className="h-5 w-5" />
              </span>
              <div className="space-y-1.5">
                <p className="text-[15px] font-medium tracking-[-0.01em] text-foreground">
                  Test the {MODE_LABELS[mode].toLowerCase()}
                </p>
                <p className="text-sm text-muted-foreground">
                  Ask the {MODE_LABELS[mode].toLowerCase()} a question, or start with one of these.
                </p>
              </div>
              <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt.text}
                    type="button"
                    onClick={() => void send(prompt.text)}
                    className={cn(
                      "terminal-card terminal-card-interactive group flex items-center gap-3 rounded-xl px-3.5 py-3 text-left text-[13px] text-foreground/90",
                      "transition-transform duration-150 hover:-translate-y-px hover:text-foreground motion-reduce:transition-none motion-reduce:hover:translate-y-0",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground transition-colors group-hover:border-status-ai/40 group-hover:text-status-ai [&_svg]:h-3.5 [&_svg]:w-3.5"
                    >
                      {prompt.icon}
                    </span>
                    {prompt.text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 p-5">
              {turns.map((turn) =>
                turn.role === "user" ? (
                  <div key={turn.id} className="flex justify-end">
                    <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-border-strong/70 bg-surface-2 px-3.5 py-2.5 text-sm text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
                      {turn.content}
                    </p>
                  </div>
                ) : turn.role === "assistant" ? (
                  <AssistantTurn key={turn.id} result={turn.result} />
                ) : (
                  <Alert key={turn.id} variant="destructive">
                    <AlertDescription>{turn.content}</AlertDescription>
                  </Alert>
                )
              )}
              {isRunning && (
                <div className="flex items-center gap-3">
                  <AgentAvatar />
                  <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-border bg-surface/80 px-3.5 py-2.5 text-[13px] text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-status-ai" />
                    Retrieving knowledge and generating an answer…
                  </div>
                </div>
              )}
              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {/* Composer, after 21st.dev Input Bar #12399. */}
        <form
          className="p-3 pt-0"
          onSubmit={(event) => {
            event.preventDefault();
            void send(draft);
          }}
        >
          <div
            className={cn(
              "rounded-2xl border border-border-strong/80 bg-surface-2/60 backdrop-blur",
              "shadow-[inset_0_1px_0_var(--card-highlight)] transition-[border-color,box-shadow] duration-200",
              "focus-within:border-primary/60 focus-within:shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-primary)]",
              isRunning && "opacity-80"
            )}
          >
            {loadedFromReplay && draft.trim().length > 0 && (
              <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-status-ai/35 bg-status-ai/[0.08] px-2.5 py-1 text-xs text-status-ai">
                  <FlaskConical className="h-3 w-3" aria-hidden="true" />
                  Loaded from real visitor question
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isRunning}
                  onClick={() => void send(draft)}
                >
                  Run test
                </Button>
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setLoadedFromReplay(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
              rows={1}
              placeholder={`Ask the ${MODE_LABELS[mode].toLowerCase()} a test question…`}
              aria-label="Test message"
              disabled={isRunning}
              className="block min-h-[44px] w-full resize-none border-0 bg-transparent px-4 pb-1 pt-3 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
            <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
              <span className="hidden items-center gap-1.5 font-mono text-[11px] text-muted-foreground sm:inline-flex">
                <kbd className="kbd-chip">↵</kbd> Send
                <span aria-hidden="true">·</span>
                <kbd className="kbd-chip">⇧↵</kbd> New line
              </span>
              <div className="ml-auto flex items-center gap-2">
                <MonoChip>{mode === "visitor" ? "visitor" : "support"}</MonoChip>
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send test message"
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-full transition-[background-color,color,box-shadow,transform] duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    canSend
                      ? "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.22),var(--glow-primary-sm)] hover:scale-105 active:scale-95 motion-reduce:hover:scale-100"
                      : "cursor-not-allowed bg-surface-2 text-muted-foreground ring-1 ring-border"
                  )}
                >
                  {isRunning ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      </section>

      <aside className="w-full shrink-0 space-y-4 lg:w-80">
        <div className="terminal-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h3 className="label-mono text-muted-foreground">Runtime config</h3>
            <span aria-hidden="true" className="glow-dot-ai" />
          </div>
          <dl className="divide-y divide-border px-4">
            <InspectorRow label="Agent">{MODE_LABELS[mode]}</InspectorRow>
            <InspectorRow label="Powered by">
              <MonoChip className="inline-block max-w-[11rem] truncate align-middle">
                {formatAiModelLabel(settings?.model)}
              </MonoChip>
            </InspectorRow>
            <InspectorRow label="Threshold">
              <span className="font-mono text-xs tabular-nums">
                {formatPercent(settings?.confidenceThreshold)}
              </span>
            </InspectorRow>
            <InspectorRow label="Sources">
              {activeSources.length > 0 ? (
                <span className="inline-flex flex-wrap justify-end gap-1">
                  {activeSources.map((source) => (
                    <MonoChip key={source}>{source}</MonoChip>
                  ))}
                </span>
              ) : (
                "None"
              )}
            </InspectorRow>
          </dl>
        </div>
        <div className="terminal-card flex gap-3 rounded-2xl p-4">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-status-open/35 bg-surface-2/80 text-status-open shadow-[inset_0_1px_0_var(--card-highlight)]"
          >
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">Sandbox</p>
            <p className="text-[13px] leading-5 text-muted-foreground">
              Zero quota consumed · No conversations created
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
