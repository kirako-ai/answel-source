"use client";

import {
  ArrowRight,
  Bot,
  CheckCircle2,
  FlaskConical,
  MessageSquareText,
  Settings2,
  ThumbsUp,
  UserRoundPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Badge, Button, MetricCard, SkeletonRows, cn, type BadgeProps, type MetricGlowTone } from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import {
  useAiKnowledgeGaps,
  useRecentAiResponses,
  type AiAgentAnalytics,
  type AiAgentSettingsSummary,
  type AiResponseLogItem,
  type AiUsageSummary,
  type PlaygroundMode,
  type VisitorAgentSummary,
} from "./hooks/useAiAgentHubConvex";
import {
  formatAiModelLabel,
  formatKnowledgeSource,
  formatPercent,
  formatRelativeTime,
  truncate,
} from "./format";
import { AiLogsBoundary } from "./AiLogsBoundary";

type NavigateTarget = "overview" | "playground" | "logs" | "support" | "visitor" | "rules";

interface AiAgentOverviewTabProps {
  workspaceId: Id<"workspaces">;
  isAdmin: boolean;
  settings: AiAgentSettingsSummary | undefined;
  usage: AiUsageSummary | undefined;
  analytics: AiAgentAnalytics | undefined;
  visitorSettings: VisitorAgentSummary | undefined;
  onNavigate: (tab: NavigateTarget, mode?: PlaygroundMode, prompt?: string) => void;
}

const BAR_TONE: Record<Exclude<MetricGlowTone, "neutral"> | "error", string> = {
  ai: "bg-status-ai shadow-[var(--glow-ai)]",
  open: "bg-status-open shadow-[var(--glow-open)]",
  amber: "bg-status-snoozed shadow-[var(--glow-snoozed)]",
  error: "bg-status-error shadow-[var(--glow-error)]",
};

/** Thin glowing gauge with its percentage, for a MetricCard footer. */
function RatioBar({
  ratio,
  tone,
  label,
  valueNow,
  valueMax,
}: {
  ratio: number;
  tone: keyof typeof BAR_TONE;
  /** Set to expose the bar as a progressbar; leave out when the card already states the value. */
  label?: string;
  valueNow?: number;
  valueMax?: number;
}): React.JSX.Element {
  const clamped = Math.max(0, Math.min(ratio, 1));
  return (
    <span className="flex items-center gap-2">
      <span
        className="block h-1 w-20 overflow-hidden rounded-full bg-surface-2 shadow-[inset_0_0_0_1px_rgb(var(--border))]"
        {...(label
          ? {
              role: "progressbar",
              "aria-label": label,
              "aria-valuemin": 0,
              "aria-valuemax": valueMax,
              "aria-valuenow": valueNow,
            }
          : { "aria-hidden": true })}
      >
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none",
            BAR_TONE[tone]
          )}
          style={{ width: `${clamped * 100}%` }}
        />
      </span>
      <span className="font-mono text-[11px] tabular-nums">{Math.round(clamped * 100)}%</span>
    </span>
  );
}

function usageNote(usage: AiUsageSummary): string {
  if (usage.available === null) return "No reply limit on this workspace";
  if (usage.quotaReached) return "Quota reached: new conversations go to your team";
  if (usage.overage > 0) return `${usage.overage} from packs · ${usage.available} left`;
  return `${usage.available} left this period`;
}

function MetaRow({ label, value }: { label: string; value: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-[13px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-foreground">{value}</dd>
    </div>
  );
}

function MonoTag({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <span className="inline-block max-w-full truncate rounded-md border border-border bg-surface-2/60 px-1.5 py-0.5 align-middle font-mono text-[11px] text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
      {children}
    </span>
  );
}

function AgentCard({
  testId,
  icon,
  title,
  description,
  active,
  statusLabel,
  rows,
  onConfigure,
  onTest,
}: {
  testId: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  active: boolean;
  statusLabel: string;
  rows: { label: string; value: React.ReactNode }[];
  onConfigure: () => void;
  onTest: () => void;
}): React.JSX.Element {
  return (
    <section
      className="terminal-card terminal-card-interactive group relative isolate flex flex-col overflow-hidden rounded-2xl p-5"
      data-testid={testId}
    >
      {active && (
        <div
          aria-hidden="true"
          className="terminal-glow pointer-events-none absolute inset-x-0 top-0 -z-10 h-32"
        />
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-surface-2/80 shadow-[inset_0_1px_0_var(--card-highlight)] [&_svg]:h-4 [&_svg]:w-4",
              active
                ? "border-status-ai/35 text-status-ai shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]"
                : "border-border text-muted-foreground"
            )}
          >
            {icon}
          </span>
          <h2 className="text-[15px] font-medium tracking-[-0.01em] text-foreground">{title}</h2>
        </div>
        <Badge variant="status" dotColor={active ? "ai" : "neutral"}>
          {statusLabel}
        </Badge>
      </div>
      <p className="mt-3 text-[13px] leading-5 text-muted-foreground">{description}</p>
      <dl className="mt-3 divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <MetaRow key={row.label} label={row.label} value={row.value} />
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onConfigure}>
          <Settings2 className="h-4 w-4" />
          Configure
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onTest}
          className="text-muted-foreground hover:text-foreground"
        >
          <FlaskConical className="h-4 w-4" />
          Test in Playground
        </Button>
      </div>
    </section>
  );
}

function confidenceBadge(item: AiResponseLogItem): {
  variant: NonNullable<BadgeProps["variant"]>;
  dot: NonNullable<BadgeProps["dotColor"]>;
  label: string;
} {
  if (item.feedback === "not_helpful") {
    return { variant: "destructive", dot: "error", label: formatPercent(item.confidence) };
  }
  if (item.handoffTriggered) return { variant: "snoozed", dot: "snoozed", label: "HANDOFF" };
  return { variant: "open", dot: "open", label: formatPercent(item.confidence) };
}

function RecentActivityList({
  workspaceId,
  onNavigate,
}: {
  workspaceId: Id<"workspaces">;
  onNavigate: (tab: NavigateTarget, mode?: PlaygroundMode, prompt?: string) => void;
}): React.JSX.Element {
  const recent = useRecentAiResponses(workspaceId, "all", 5);

  if (recent === undefined) {
    return (
      <div role="status" aria-label="Loading recent activity" className="p-3">
        <SkeletonRows rows={3} className="border-0 shadow-none" />
      </div>
    );
  }
  if (recent.length === 0) {
    return (
      <div className="terminal-dot-grid flex flex-col items-center gap-3 px-5 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          No AI replies yet. Try the Playground to see how the agent answers.
        </p>
        <Button size="sm" variant="outline" onClick={() => onNavigate("playground")}>
          <FlaskConical className="h-4 w-4" />
          Open Playground
        </Button>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {recent.map((item) => {
        const badge = confidenceBadge(item);
        return (
          <li key={item._id} className="flex items-center pr-3">
            <button
              type="button"
              onClick={() => onNavigate("logs")}
              className={cn(
                "group/row flex min-w-0 flex-1 items-center gap-3 px-5 py-3 text-left text-sm transition-[background-color,box-shadow] duration-150",
                "hover:bg-status-ai/[0.03] hover:shadow-[inset_2px_0_0_rgb(var(--status-ai))]",
                "focus-visible:bg-status-ai/[0.04] focus-visible:outline-none focus-visible:shadow-[inset_2px_0_0_rgb(var(--status-ai))]"
              )}
            >
              <Badge
                variant={badge.variant}
                dotColor={badge.dot}
                className="label-mono w-[5.5rem] shrink-0 justify-center tabular-nums"
              >
                {badge.label}
              </Badge>
              <span className="min-w-0 flex-1 truncate text-foreground/90 group-hover/row:text-foreground">
                {truncate(item.query, 120)}
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {formatRelativeTime(item.createdAt)}
              </span>
              <ArrowRight
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100"
              />
            </button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-status-ai"
              aria-label="Replay in Playground"
              title="Replay in Playground"
              onClick={() => onNavigate("playground", "support", item.query)}
            >
              <FlaskConical className="h-3.5 w-3.5" />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function KnowledgeGapsList({
  workspaceId,
  onNavigate,
}: {
  workspaceId: Id<"workspaces">;
  onNavigate: (tab: NavigateTarget, mode?: PlaygroundMode, prompt?: string) => void;
}): React.JSX.Element {
  const gaps = useAiKnowledgeGaps(workspaceId);

  if (gaps === undefined) {
    return (
      <div role="status" aria-label="Loading knowledge gaps" className="p-3">
        <SkeletonRows rows={3} className="border-0 shadow-none" />
      </div>
    );
  }
  if (gaps.length === 0) {
    return (
      <p className="terminal-dot-grid px-5 py-8 text-center text-sm text-muted-foreground">
        No knowledge gaps detected in the last 30 days — your documentation is covering customer
        questions well.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {gaps.map((gap) => (
        <li key={gap.query} className="flex items-center gap-3 px-5 py-3 text-sm">
          <span className="min-w-0 flex-1 truncate text-foreground/90" title={gap.query}>
            {truncate(gap.query, 120)}
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {gap.count}× asked
          </span>
          <Badge
            variant="snoozed"
            dotColor="snoozed"
            className="label-mono hidden shrink-0 tabular-nums sm:inline-flex"
          >
            {formatPercent(gap.confidence)} conf.
          </Badge>
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0"
            title="Test this question in Playground"
            onClick={() => onNavigate("playground", "support", gap.query)}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Test
          </Button>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link href={`/articles?create=article&title=${encodeURIComponent(gap.query)}`}>
              Create article
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function AiAgentOverviewTab({
  workspaceId,
  isAdmin,
  settings,
  usage,
  analytics,
  visitorSettings,
  onNavigate,
}: AiAgentOverviewTabProps): React.JSX.Element {
  const adminOnlyHint = isAdmin ? undefined : "Visible to admins";
  const supportEnabled = settings?.enabled ?? false;
  const visitorEnabled = visitorSettings?.enabled ?? false;
  const hasFeedback = analytics
    ? analytics.helpfulFeedback + analytics.notHelpfulFeedback > 0
    : false;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Replies Used"
          glowTone="ai"
          icon={<MessageSquareText className="h-4 w-4" />}
          value={
            usage ? (
              <span className="font-mono">
                {usage.responses}
                {usage.available !== null && (
                  <span className="text-muted-foreground"> / {usage.included}</span>
                )}
              </span>
            ) : (
              "—"
            )
          }
          footerLeft={usage ? usageNote(usage) : undefined}
          footerRight={
            usage && usage.available !== null ? (
              <RatioBar
                ratio={usage.included > 0 ? usage.responses / usage.included : 0}
                tone={usage.quotaReached ? "error" : "ai"}
                label="AI replies used this period"
                valueNow={usage.responses}
                valueMax={usage.included}
              />
            ) : undefined
          }
        />
        <MetricCard
          label="Resolution Rate"
          glowTone="open"
          icon={<CheckCircle2 className="h-4 w-4" />}
          value={formatPercent(analytics?.resolutionRate)}
          hint={analytics ? undefined : adminOnlyHint}
          footerLeft={
            analytics
              ? `${analytics.resolvedByAI} of ${analytics.totalResponses} replies · 30 days`
              : undefined
          }
          footerRight={
            analytics ? <RatioBar ratio={analytics.resolutionRate} tone="open" /> : undefined
          }
        />
        <MetricCard
          label="Handoff Rate"
          glowTone="amber"
          icon={<Users className="h-4 w-4" />}
          value={formatPercent(analytics?.handoffRate)}
          hint={analytics ? undefined : adminOnlyHint}
          footerLeft={analytics ? `${analytics.handedOff} handed to your team` : undefined}
          footerRight={
            analytics ? <RatioBar ratio={analytics.handoffRate} tone="amber" /> : undefined
          }
        />
        <MetricCard
          label="Helpful Rating"
          glowTone="ai"
          icon={<ThumbsUp className="h-4 w-4" />}
          value={hasFeedback ? formatPercent(analytics?.satisfactionRate) : "—"}
          hint={analytics ? undefined : adminOnlyHint}
          footerLeft={
            analytics
              ? `${analytics.helpfulFeedback} helpful · ${analytics.notHelpfulFeedback} not helpful`
              : undefined
          }
          footerRight={
            analytics && hasFeedback ? (
              <RatioBar ratio={analytics.satisfactionRate} tone="ai" />
            ) : undefined
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AgentCard
          testId="ai-agent-support-card"
          icon={<Bot />}
          title="Support Agent"
          description="Answers customers from your knowledge base and hands off when unsure."
          active={supportEnabled}
          statusLabel={supportEnabled ? "ACTIVE" : "PAUSED"}
          rows={[
            { label: "Powered by", value: <MonoTag>{formatAiModelLabel(settings?.model)}</MonoTag> },
            {
              label: "Confidence threshold",
              value: (
                <span className="font-mono text-xs tabular-nums">
                  {formatPercent(settings?.confidenceThreshold)}
                </span>
              ),
            },
            {
              label: "Knowledge sources",
              value:
                settings && settings.knowledgeSources.length > 0 ? (
                  <span className="inline-flex flex-wrap justify-end gap-1">
                    {settings.knowledgeSources.map((source) => (
                      <MonoTag key={source}>{formatKnowledgeSource(source)}</MonoTag>
                    ))}
                  </span>
                ) : (
                  "None"
                ),
            },
          ]}
          onConfigure={() => onNavigate("support")}
          onTest={() => onNavigate("playground", "support")}
        />

        <AgentCard
          testId="ai-agent-visitor-card"
          icon={<UserRoundPlus />}
          title="Visitor Agent"
          description="Pre-sales answers for website visitors, with lead capture and booking."
          active={visitorEnabled}
          statusLabel={visitorSettings ? (visitorEnabled ? "ACTIVE" : "PAUSED") : "ADMIN ONLY"}
          rows={[
            {
              label: "Lead capture",
              value: visitorSettings ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                  <span
                    aria-hidden="true"
                    className={
                      visitorSettings.leadCaptureEnabled
                        ? "glow-dot-open"
                        : "h-1.5 w-1.5 rounded-full bg-muted-foreground/60"
                    }
                  />
                  {visitorSettings.leadCaptureEnabled ? "On" : "Off"}
                </span>
              ) : (
                "—"
              ),
            },
            {
              label: "Booking link",
              value: visitorSettings ? (
                visitorSettings.bookingUrl ? (
                  <MonoTag>{truncate(visitorSettings.bookingUrl, 32)}</MonoTag>
                ) : (
                  "Not set"
                )
              ) : (
                "—"
              ),
            },
            {
              label: "Knowledge",
              value: (
                <span className="inline-flex flex-wrap justify-end gap-1">
                  <MonoTag>Help center</MonoTag>
                  <MonoTag>Website</MonoTag>
                </span>
              ),
            },
          ]}
          onConfigure={() => onNavigate("visitor")}
          onTest={() => onNavigate("playground", "visitor")}
        />
      </div>

      <section className="terminal-card overflow-hidden rounded-2xl" data-testid="ai-knowledge-gaps">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="glow-dot-snoozed" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-medium tracking-[-0.01em] text-foreground">
                Knowledge gaps
              </h2>
              <p className="truncate text-xs text-muted-foreground">
                Questions where Claude lacked documentation over the last 30 days
              </p>
            </div>
          </div>
          <Button
            asChild
            size="sm"
            variant="ghost"
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            <Link href="/analytics?tab=ai">Full AI report →</Link>
          </Button>
        </div>
        <AiLogsBoundary
          fallback={
            <p className="px-5 py-6 text-sm text-muted-foreground">
              Knowledge gaps are temporarily unavailable.
            </p>
          }
        >
          <KnowledgeGapsList workspaceId={workspaceId} onNavigate={onNavigate} />
        </AiLogsBoundary>
      </section>

      <section
        className="terminal-card overflow-hidden rounded-2xl"
        data-testid="ai-agent-recent-activity"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="glow-dot-ai" />
            <h2 className="text-[15px] font-medium tracking-[-0.01em] text-foreground">
              Recent activity
            </h2>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onNavigate("logs")}
            className="text-muted-foreground hover:text-foreground"
          >
            View all logs
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        <AiLogsBoundary
          fallback={
            <p className="px-5 py-6 text-sm text-muted-foreground">
              AI response logs are temporarily unavailable.
            </p>
          }
        >
          <RecentActivityList workspaceId={workspaceId} onNavigate={onNavigate} />
        </AiLogsBoundary>
      </section>
    </div>
  );
}
