"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  SettingGroup,
  SettingRow,
  Switch,
  Textarea,
  cn,
  toast,
} from "@answel/ui";
import {
  CalendarCheck,
  CheckCircle2,
  CircleHelp,
  Globe,
  Link2,
  Loader2,
  MousePointerClick,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { AgentMasterCard } from "@/app/ai-agent/AgentMasterCard";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import {
  useVisitorAgentConvex,
  type VisitorQuickAction,
  type VisitorQuickActionKind,
  type WebsiteSource,
} from "./hooks/useVisitorAgentConvex";

// Agent for visitors who are not customers yet (#18)

const MAX_QUICK_ACTIONS = 4;

const ACTION_LABELS: Record<VisitorQuickActionKind, string> = {
  message: "Ask a question",
  contact: "Open the contact form",
  booking: "Open the booking link",
};

type ScenarioPreset = {
  key: string;
  title: string;
  description: string;
  icon: LucideIcon;
  greeting: string;
  instructions: string;
  quickActions: Omit<VisitorQuickAction, "id">[];
};

const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    key: "lead-capture",
    title: "SaaS Lead Capture",
    description:
      "Greets visitors on pricing and features, answers questions, and offers a quick contact prompt.",
    icon: UserPlus,
    greeting: "Hi! Questions about pricing or features? Ask me, I can also pass your details to the team.",
    instructions:
      "You greet visitors on the pricing and features pages. Answer their questions briefly from the documentation. When a visitor shows buying interest, offer to take their email so the team can follow up.",
    quickActions: [
      { label: "How does pricing work?", action: "message", message: "How does pricing work?" },
      { label: "What can it do?", action: "message", message: "What are the main features?" },
      { label: "Talk to the team", action: "contact" },
    ],
  },
  {
    key: "demo-qualifier",
    title: "B2B Demo Qualifier",
    description: "Qualifies team size and use case, then offers your booking link.",
    icon: CalendarCheck,
    greeting: "Hi! Tell me about your team and I will point you to the right plan or a quick demo.",
    instructions:
      "Qualify the visitor first: ask the size of their team and their main use case, one question at a time. Then recommend a plan. For teams of 5 or more, offer to book a demo with the booking link.",
    quickActions: [
      { label: "Book a demo", action: "booking" },
      { label: "Which plan fits my team?", action: "message", message: "Which plan fits my team?" },
      { label: "Talk to the team", action: "contact" },
    ],
  },
  {
    key: "pricing-faq",
    title: "Pricing & FAQ Guide",
    description: "Transparent answers on plans, limits and security with instant doc citations.",
    icon: CircleHelp,
    greeting: "Hi! Ask me about plans, limits or security. I answer from the docs and show my sources.",
    instructions:
      "Answer questions about plans, limits and security transparently, only from the documentation and help center. Always cite the source article. If the answer is not in the sources, say so and offer to contact the team.",
    quickActions: [
      { label: "Compare the plans", action: "message", message: "Compare the plans for me." },
      { label: "What are the limits?", action: "message", message: "What are the plan limits?" },
      { label: "Is my data secure?", action: "message", message: "How is my data secured?" },
    ],
  },
  {
    key: "founder-welcome",
    title: "Solo Founder Welcome",
    description: 'Direct, personal founder voice ("Hey, I built this, ask me anything").',
    icon: UserRound,
    greeting: "Hey, I built this. Ask me anything.",
    instructions:
      "Speak as the founder, in first person, short and direct. Be honest about what the product does and does not do. Invite the visitor to ask anything and offer to book a quick call when it helps.",
    quickActions: [
      { label: "Why did you build this?", action: "message", message: "Why did you build this?" },
      { label: "What does it cost?", action: "message", message: "What does it cost?" },
      { label: "Book a quick call", action: "booking" },
    ],
  },
];

const DEFAULT_PREVIEW_GREETING = "Hi! Ask me anything about the product.";

const FIELD_CLASS =
  "rounded-lg border-border-strong/80 bg-surface-2/40 focus-visible:border-primary/60 focus-visible:ring-ring/40 focus-visible:ring-offset-0";

const SOURCE_DOT: Record<WebsiteSource["status"], string> = {
  pending: "glow-dot-snoozed",
  crawling: "glow-dot-ai animate-pulse motion-reduce:animate-none",
  ready: "glow-dot-open",
  error: "glow-dot-error",
};

function describeSource(source: WebsiteSource): string {
  if (source.status === "pending" || source.status === "crawling") {
    return "Reading the pages...";
  }
  const pages = `${source.pageCount} page${source.pageCount === 1 ? "" : "s"}`;
  const date = source.lastCrawledAt
    ? `, read on ${new Date(source.lastCrawledAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
    : "";
  return `${pages}${date}`;
}

function WebsiteSources({ workspaceId }: { workspaceId: Id<"workspaces"> }): React.JSX.Element {
  const { sources, addSource, recrawlSource, removeSource } = useVisitorAgentConvex(workspaceId);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const add = async () => {
    setIsAdding(true);
    setError(null);
    try {
      await addSource({ workspaceId, url });
      setUrl("");
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not add this address."));
    } finally {
      setIsAdding(false);
    }
  };

  const runOnSource = async (
    action: typeof recrawlSource,
    sourceId: Id<"websiteSources">,
    fallback: string
  ) => {
    setError(null);
    try {
      await action({ workspaceId, sourceId });
    } catch (caught) {
      setError(getErrorMessage(caught, fallback));
    }
  };

  return (
    <div className="space-y-3 px-5 py-4" data-testid="visitor-agent-sources">
      <div className="space-y-1">
        <label className="text-sm font-medium text-foreground" htmlFor="visitor-agent-source-url">
          Website and documentation
        </label>
        <p className="max-w-prose text-[13px] leading-5 text-muted-foreground">
          The agent reads these pages, besides your public help center articles. Pages are read
          again every week, or by hand at most once an hour, within the site&apos;s robots.txt. Up
          to 5 addresses and 500 pages.
        </p>
      </div>
      {(sources ?? []).length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-2/30">
          {(sources ?? []).map((source) => (
            <li
              key={source._id}
              className="group flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-foreground/[0.02]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className={SOURCE_DOT[source.status]} />
                <div className="min-w-0">
                  <p className="truncate font-mono text-[13px] text-foreground">{source.url}</p>
                  <p className="text-xs text-muted-foreground">
                    {describeSource(source)}
                    {source.lastError ? ` (${source.lastError})` : ""}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  aria-label={`Read ${source.url} again`}
                  disabled={source.status === "crawling" || source.status === "pending"}
                  onClick={() =>
                    void runOnSource(
                      recrawlSource,
                      source._id,
                      "Could not read this address again."
                    )
                  }
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-status-error"
                  aria-label={`Remove ${source.url}`}
                  onClick={() =>
                    void runOnSource(removeSource, source._id, "Could not remove this address.")
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id="visitor-agent-source-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com or https://docs.example.com"
          className={cn(FIELD_CLASS, "h-9 font-mono text-[13px]")}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => void add()}
          disabled={!url.trim() || isAdding}
        >
          {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
          Add
        </Button>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ProactivePreview({
  greeting,
  quickActions,
}: {
  greeting: string;
  quickActions: VisitorQuickAction[];
}): React.JSX.Element {
  const pills = quickActions.filter((action) => action.label.trim()).slice(0, MAX_QUICK_ACTIONS);
  return (
    <div
      className="terminal-card rounded-xl p-3.5"
      data-testid="visitor-agent-bubble-preview"
      aria-label="Live proactive bubble preview"
      role="group"
    >
      <p className="label-mono mb-2.5 flex items-center gap-1.5 text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 text-status-ai" aria-hidden="true" />
        Live preview
      </p>
      <div className="max-w-xs rounded-2xl rounded-bl-md border border-border-strong/70 bg-surface-2/60 px-3.5 py-2.5 text-[13px] leading-5 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
        {greeting}
      </div>
      {pills.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {pills.map((action) => (
            <span
              key={action.id}
              className="inline-flex items-center rounded-full border border-status-ai/35 bg-status-ai/5 px-2.5 py-1 text-xs text-foreground"
            >
              {action.label}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Add conversation starters to show buttons under the greeting.
        </p>
      )}
    </div>
  );
}

export function VisitorAgentSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { settings, saveSettings } = useVisitorAgentConvex(workspaceId);
  const [enabled, setEnabled] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [previewGreeting, setPreviewGreeting] = useState(DEFAULT_PREVIEW_GREETING);
  const [quickActions, setQuickActions] = useState<VisitorQuickAction[]>([]);
  const [leadCaptureEnabled, setLeadCaptureEnabled] = useState(true);
  const [bookingUrl, setBookingUrl] = useState("");
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.enabled);
    setInstructions(settings.instructions);
    setQuickActions(settings.quickActions);
    setLeadCaptureEnabled(settings.leadCaptureEnabled);
    setBookingUrl(settings.bookingUrl ?? "");
    setPrivacyPolicyUrl(settings.privacyPolicyUrl ?? "");
  }, [settings]);

  if (!workspaceId) return null;

  const updateAction = (index: number, patch: Partial<VisitorQuickAction>) => {
    setQuickActions((current) =>
      current.map((action, i) => (i === index ? { ...action, ...patch } : action))
    );
  };

  const applyPreset = (preset: ScenarioPreset) => {
    setInstructions(preset.instructions);
    setPreviewGreeting(preset.greeting);
    setQuickActions(
      preset.quickActions.slice(0, MAX_QUICK_ACTIONS).map((action, index) => ({
        ...action,
        id: `preset-${preset.key}-${index}`,
      }))
    );
    toast.info("Scenario preset applied. Save to activate it.");
  };

  const save = async () => {
    setIsSaving(true);
    setMessage(null);
    try {
      await saveSettings({
        workspaceId,
        enabled,
        instructions,
        quickActions: quickActions.map((action) => ({
          id: action.id,
          label: action.label,
          action: action.action,
          ...(action.action === "message" && action.message ? { message: action.message } : {}),
        })),
        leadCaptureEnabled,
        bookingUrl: bookingUrl.trim() || null,
        privacyPolicyUrl: privacyPolicyUrl.trim() || null,
      });
      setMessage({ tone: "ok", text: "Visitor agent saved." });
    } catch (caught) {
      setMessage({ tone: "error", text: getErrorMessage(caught, "Could not save. Try again.") });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="visitor-agent-section">
      <AgentMasterCard
        icon={<UserPlus />}
        title="Visitor agent"
        description="Answers pre-sales questions from visitors who are not customers yet (not identified by your app), from your help center and your website. It offers quick actions, collects leads and shares your booking link. Each reply counts in your AI replies."
        toggleLabel="Enable the visitor agent"
        toggleDescription="Works even when the AI Agent for customers is off"
        checked={enabled}
        onCheckedChange={setEnabled}
      />

      <SettingGroup
        title="Knowledge"
        description="Where the visitor agent finds its answers, and how it pitches."
        icon={<Globe />}
      >
        <WebsiteSources workspaceId={workspaceId} />
        <div className="space-y-2.5 px-5 py-4" data-testid="visitor-agent-presets">
          <p className="text-sm font-medium text-foreground">Quick scenarios</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {SCENARIO_PRESETS.map((preset) => {
              const Icon = preset.icon;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="terminal-card terminal-card-interactive flex flex-col gap-1.5 rounded-xl px-3.5 py-3 text-left transition-[border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-status-ai/35 bg-surface-2/80 text-status-ai"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {preset.title}
                  </span>
                  <span className="text-[13px] leading-5 text-muted-foreground">
                    {preset.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <SettingRow
          label="Pre-sales instructions (optional)"
          htmlFor="visitor-agent-instructions"
          className="sm:flex-col sm:items-stretch sm:gap-3"
        >
          <Textarea
            id="visitor-agent-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={2000}
            placeholder="e.g., We sell to teams of 1 to 5. Suggest the yearly plan. Offer a demo for larger teams."
            className={cn(FIELD_CLASS, "min-h-[84px]")}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup
        title="Conversation starters"
        description={`Buttons shown when a visitor starts a conversation. Up to ${MAX_QUICK_ACTIONS}.`}
        icon={<MousePointerClick />}
        data-testid="visitor-agent-quick-actions"
        headerAction={
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {quickActions.length}/{MAX_QUICK_ACTIONS}
          </span>
        }
      >
        <div className="space-y-2.5 px-5 py-4">
          <ProactivePreview greeting={previewGreeting} quickActions={quickActions} />
          {quickActions.length === 0 && (
            <p className="rounded-xl border border-dashed border-border-strong/70 px-4 py-5 text-center text-[13px] text-muted-foreground">
              No quick actions yet. Visitors start with a blank message.
            </p>
          )}
          {quickActions.map((action, index) => (
            <div
              key={action.id}
              className="space-y-2 rounded-xl border border-border bg-surface-2/30 p-3 shadow-[inset_0_1px_0_var(--card-highlight)]"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 font-mono text-[11px] text-muted-foreground sm:flex">
                  {index + 1}
                </span>
                <Input
                  aria-label={`Quick action ${index + 1} label`}
                  value={action.label}
                  maxLength={60}
                  onChange={(event) => updateAction(index, { label: event.target.value })}
                  placeholder="Button label"
                  className={cn(FIELD_CLASS, "h-9")}
                />
                <div className="flex items-center gap-2">
                  <NativeSelect
                    aria-label={`Quick action ${index + 1} type`}
                    value={action.action}
                    onChange={(event) =>
                      updateAction(index, { action: event.target.value as VisitorQuickActionKind })
                    }
                    wrapperClassName="w-full sm:w-56"
                  >
                    {(Object.keys(ACTION_LABELS) as VisitorQuickActionKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {ACTION_LABELS[kind]}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0 text-muted-foreground hover:text-status-error"
                    aria-label={`Remove quick action ${index + 1}`}
                    onClick={() =>
                      setQuickActions((current) => current.filter((_, i) => i !== index))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {action.action === "message" && (
                <Input
                  aria-label={`Quick action ${index + 1} question`}
                  value={action.message ?? ""}
                  maxLength={300}
                  onChange={(event) => updateAction(index, { message: event.target.value })}
                  placeholder="Question sent to the agent (the label if empty)"
                  className={cn(FIELD_CLASS, "h-9 sm:ml-8 sm:w-[calc(100%-2rem)]")}
                />
              )}
            </div>
          ))}
          {quickActions.length < MAX_QUICK_ACTIONS && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() =>
                setQuickActions((current) => [
                  ...current,
                  { id: `action-${Date.now()}`, label: "", action: "message" },
                ])
              }
            >
              <Plus className="h-4 w-4" />
              Add a quick action
            </Button>
          )}
        </div>
      </SettingGroup>

      <SettingGroup
        title="Leads & booking"
        description="Turn interested visitors into contacts and meetings."
        icon={<Link2 />}
      >
        <SettingRow
          label="Lead capture"
          htmlFor="visitor-agent-lead-capture"
          description="Visitors can leave their email and need, prefilled from the conversation"
        >
          <Switch
            id="visitor-agent-lead-capture"
            checked={leadCaptureEnabled}
            onCheckedChange={setLeadCaptureEnabled}
            aria-label="Lead capture"
            aria-describedby="visitor-agent-lead-capture-description"
          />
        </SettingRow>

        <SettingRow
          label="Privacy policy link (optional)"
          htmlFor="visitor-agent-privacy-url"
          description="Linked under the contact form."
        >
          <Input
            id="visitor-agent-privacy-url"
            value={privacyPolicyUrl}
            onChange={(event) => setPrivacyPolicyUrl(event.target.value)}
            placeholder="https://example.com/privacy"
            aria-describedby="visitor-agent-privacy-url-description"
            className={cn(FIELD_CLASS, "h-9 w-full font-mono text-[13px] sm:w-80")}
          />
        </SettingRow>

        <SettingRow
          label="Booking link (optional)"
          htmlFor="visitor-agent-booking-url"
          description="Your scheduling page. The visitor's email and name are added when known, for Calendly and Cal.com to prefill."
        >
          <Input
            id="visitor-agent-booking-url"
            value={bookingUrl}
            onChange={(event) => setBookingUrl(event.target.value)}
            placeholder="https://cal.com/you/demo or https://calendly.com/you/demo"
            aria-describedby="visitor-agent-booking-url-description"
            className={cn(FIELD_CLASS, "h-9 w-full font-mono text-[13px] sm:w-80")}
          />
        </SettingRow>
      </SettingGroup>

      <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-border bg-surface/60 px-5 py-3 shadow-[inset_0_1px_0_var(--card-highlight)]">
        {message && (
          <p
            role="status"
            className={cn(
              "mr-auto flex items-center gap-1.5 text-sm",
              message.tone === "ok" ? "text-status-open" : "text-status-error"
            )}
          >
            {message.tone === "ok" && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            {message.text}
          </p>
        )}
        <Button onClick={() => void save()} disabled={isSaving}>
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSaving ? "Saving..." : "Save visitor agent"}
        </Button>
      </div>
    </div>
  );
}
