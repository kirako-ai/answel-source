"use client";

import { useState, useEffect } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  SettingGroup,
  SettingRow,
  Slider,
  Switch,
  Textarea,
  cn,
  toast,
} from "@answel/ui";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Gauge,
  Languages,
  Loader2,
  MessageSquareText,
  Sparkles,
  Zap,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import type { CheckoutAnalyticsContext } from "@answel/web-shared/analytics";
import { DEFAULT_WIDGET_LANGUAGE, WIDGET_LANGUAGES, type WidgetLanguage } from "@answel/types";
import { useAuthOptional } from "@/contexts/AuthContext";
import {
  appAnalytics,
  consumePendingCheckout,
  isAppAnalyticsEnabled,
  rememberPendingCheckout,
} from "@/lib/analytics";
import { AgentMasterCard } from "@/app/ai-agent/AgentMasterCard";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { formatMediumDate, formatShortDate } from "@/lib/formatDate";
import { countryOptions } from "./BillingSettingsSection";
import { useAIAgentSectionConvex, type AIReplyPackOffer } from "./hooks/useSettingsSectionsConvex";

/**
 * True once mounted in a browser with ResizeObserver, which the Radix slider needs to measure its
 * track (jsdom has none). Every supported browser has it; the slider is then simply left out.
 */
function useCanMeasure(): boolean {
  const [canMeasure, setCanMeasure] = useState(false);
  useEffect(() => {
    setCanMeasure(typeof window.ResizeObserver !== "undefined");
  }, []);
  return canMeasure;
}

function formatUsageDate(timestamp: number): string {
  return formatShortDate(timestamp);
}

function formatPackPrice(amount: number, currency: AIReplyPackOffer["currency"]): string {
  if (currency === "eur") return `${amount} €`;
  if (currency === "usd") return `$${amount}`;
  return `${amount} € / $${amount}`;
}

const KNOWLEDGE_SOURCES = [
  { id: "articles", label: "Public Articles" },
  { id: "internalArticles", label: "Internal Articles" },
  { id: "snippets", label: "Snippets" },
] as const;

const TEAM_LANGUAGE_LABELS: Record<WidgetLanguage, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
};

const PERSONA_PRESETS = [
  {
    id: "concise-dev",
    label: "Concise Dev",
    description: "Short, direct answers with code snippets and doc links. No filler.",
    prompt:
      "Answer like a senior engineer: short, direct, technically exact. Lead with the answer, then add a minimal code snippet or the exact steps when useful. Link the relevant documentation page instead of paraphrasing it. No greetings, no filler, no apologies. If something is unclear, ask one precise question.",
  },
  {
    id: "friendly-saas",
    label: "Friendly SaaS",
    description: "Warm, clear, founder-friendly guidance with step-by-step clarity.",
    prompt:
      "Be warm, friendly and encouraging, as a helpful teammate would be. Use plain language, avoid jargon, and explain things step by step with short numbered lists. Acknowledge the customer's goal first, then guide them to it. Keep answers short and finish with a clear next step. If you are unsure, say so and offer to bring in a human.",
  },
  {
    id: "strict-technical",
    label: "Strict Technical",
    description: "High-precision answers strictly grounded in docs; hands off early when unsure.",
    prompt:
      "Answer only from the provided knowledge base. Be precise and unambiguous, and never guess, speculate or invent details, limits or prices. Quote product names, settings and values exactly as documented. If the documentation does not clearly cover the question, say so and hand off to a human agent right away instead of improvising.",
  },
  {
    id: "formal-enterprise",
    label: "Formal Enterprise",
    description: "Structured, polished, SLA-conscious tone for business teams.",
    prompt:
      "Use a formal, polished and courteous tone suited to business teams. Structure answers clearly: a one-line summary, then the details in short sections or bullet points. Be precise about scope, timelines and responsibilities, and mindful of service commitments. Never make promises you cannot confirm. For account-specific, billing or contractual questions, hand off to the team.",
  },
] as const;

/** Prepaid packs of AI replies beyond the included quota (#49). */
function AIReplyPacks({
  workspaceId,
  offer,
  buy,
}: {
  workspaceId: Id<"workspaces">;
  offer: AIReplyPackOffer;
  buy: (args: {
    workspaceId: Id<"workspaces">;
    packKey: string;
    billingCountry?: string;
    analytics?: CheckoutAnalyticsContext;
  }) => Promise<{ url: string }>;
}): React.JSX.Element {
  const [billingCountry, setBillingCountry] = useState("");
  const [pendingPack, setPendingPack] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsCountry = offer.currency === null;

  const purchase = async (packKey: string) => {
    setPendingPack(packKey);
    setError(null);
    try {
      const selectedPack = offer.packs.find((pack) => pack.key === packKey);
      if (selectedPack) {
        const currency =
          offer.currency?.toUpperCase() ??
          (offer.euroBillingCountries.includes(billingCountry.trim().toUpperCase())
            ? "EUR"
            : "USD");
        const items = [
          {
            item_id: `ai_pack_${selectedPack.key}`,
            item_name: `answel AI Reply Pack (${selectedPack.responses.toLocaleString("en-US")} replies)`,
            price: selectedPack.amount,
            quantity: 1,
            item_category: "pack",
          },
        ];
        appAnalytics.trackBeginCheckout({ currency, value: selectedPack.amount, items });
        rememberPendingCheckout({ kind: "ai_pack", currency, value: selectedPack.amount, items });
      }
      const analytics = isAppAnalyticsEnabled
        ? appAnalytics.getCheckoutAnalyticsContext()
        : undefined;
      const { url } = await buy({
        workspaceId,
        packKey,
        billingCountry: needsCountry ? billingCountry : undefined,
        ...(analytics ? { analytics } : {}),
      });
      window.location.href = url;
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not open the payment page. Try again."));
      setPendingPack(null);
    }
  };

  return (
    <div className="space-y-3 px-5 py-4" data-testid="ai-reply-packs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">Buy AI replies</p>
          <p className="text-[13px] leading-5 text-muted-foreground">
            Prepaid, used once the included replies run out, valid {offer.validityMonths} months.
          </p>
        </div>
        {needsCountry && (
          <NativeSelect
            aria-label="Billing country"
            value={billingCountry}
            onChange={(event) => setBillingCountry(event.target.value)}
            wrapperClassName="w-full sm:w-64"
          >
            <option value="">Select your billing country</option>
            {countryOptions(offer.euroBillingCountries).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {offer.packs.map((pack) => (
          <Button
            key={pack.key}
            variant="outline"
            size="sm"
            className="rounded-full font-mono text-xs tabular-nums hover:border-status-ai/60 hover:text-foreground hover:shadow-[inset_0_1px_0_var(--card-highlight),var(--glow-ai)]"
            disabled={pendingPack !== null || (needsCountry && !billingCountry)}
            onClick={() => void purchase(pack.key)}
          >
            {pendingPack === pack.key ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5 text-status-ai" />
            )}
            {pack.responses.toLocaleString("en-US")} replies,{" "}
            {formatPackPrice(pack.amount, offer.currency)}
          </Button>
        ))}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function AIAgentSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { aiSettings, aiUsage, packOffer, createAIPackCheckout, isSaving, saveSettings } =
    useAIAgentSectionConvex(workspaceId);
  const auth = useAuthOptional();
  const searchParams = useSearchParams();
  const packResult = searchParams.get("pack");
  const packSessionId = searchParams.get("session_id");
  const canMeasure = useCanMeasure();

  useEffect(() => {
    if (packResult !== "success" || !packSessionId) {
      return;
    }
    const pending = consumePendingCheckout("ai_pack");
    if (!pending) {
      return;
    }
    void appAnalytics.trackPurchase({
      transactionId: packSessionId,
      value: pending.value,
      currency: pending.currency,
      items: pending.items,
      email: auth?.user?.email,
    });
  }, [auth?.user?.email, packResult, packSessionId]);

  const [enabled, setEnabled] = useState(false);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.6);
  const [knowledgeSources, setKnowledgeSources] = useState<string[]>(["articles"]);
  const [personality, setPersonality] = useState("");
  const [handoffMessage, setHandoffMessage] = useState("");
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(false);
  const [translationEnabled, setTranslationEnabled] = useState(true);
  const [teamLanguage, setTeamLanguage] = useState<string>(DEFAULT_WIDGET_LANGUAGE);
  useEffect(() => {
    if (aiSettings) {
      setEnabled(aiSettings.enabled);
      setConfidenceThreshold(aiSettings.confidenceThreshold);
      setKnowledgeSources(aiSettings.knowledgeSources as string[]);
      setPersonality(aiSettings.personality ?? "");
      setHandoffMessage(aiSettings.handoffMessage ?? "");
      setSuggestionsEnabled(aiSettings.suggestionsEnabled ?? false);
      setTranslationEnabled(aiSettings.translationEnabled ?? true);
      setTeamLanguage(aiSettings.teamLanguage ?? DEFAULT_WIDGET_LANGUAGE);
    }
  }, [aiSettings]);

  const handleSave = async () => {
    if (!workspaceId) return;
    await saveSettings({
      workspaceId,
      enabled,
      confidenceThreshold,
      knowledgeSources: knowledgeSources as ("articles" | "internalArticles" | "snippets")[],
      personality,
      handoffMessage,
      suggestionsEnabled,
      translationEnabled,
      teamLanguage,
    });
  };

  const applyPersonaPreset = (prompt: string) => {
    setPersonality(prompt);
    toast.info("Persona preset applied — save to activate");
  };

  const toggleKnowledgeSource = (source: string) => {
    if (knowledgeSources.includes(source)) {
      setKnowledgeSources(knowledgeSources.filter((s) => s !== source));
    } else {
      setKnowledgeSources([...knowledgeSources, source]);
    }
  };

  if (!workspaceId) return null;

  const usageRatio =
    aiUsage && aiUsage.included > 0 ? Math.min(aiUsage.responses / aiUsage.included, 1) : 0;
  const thresholdPercent = Math.round(confidenceThreshold * 100);

  return (
    <div className="space-y-5">
      <AgentMasterCard
        icon={<Bot />}
        title="AI Agent"
        badge={<Badge variant="ai">Beta</Badge>}
        description="Enable an AI-powered agent to automatically respond to customer messages using your knowledge base."
        toggleLabel="Enable AI Agent"
        toggleDescription="Automatically respond to visitor messages"
        checked={enabled}
        onCheckedChange={setEnabled}
      />

      {aiSettings?.lastConfigError && (
        <Alert variant="warning" data-testid="ai-config-diagnostic">
          <AlertTriangle />
          <AlertTitle>Runtime configuration issue detected</AlertTitle>
          <AlertDescription>
            <p>
              {/convex|anthropic|haiku|sonnet|opus|openai/i.test(aiSettings.lastConfigError.message)
                ? "AI generation is temporarily unavailable due to a configuration issue."
                : aiSettings.lastConfigError.message}
            </p>
            <p className="mt-1.5 font-mono text-xs text-muted-foreground/80">
              Code: {aiSettings.lastConfigError.code}
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* AI replies of the running period (#44) */}
      {aiUsage && (
        <SettingGroup
          title="Usage"
          description="Replies sent by the AI agent during the current billing period."
          icon={<Gauge />}
          data-testid="ai-usage"
          headerAction={
            aiUsage.quotaReached ? (
              <Badge variant="destructive" dotColor="error" className="label-mono">
                QUOTA REACHED
              </Badge>
            ) : (
              <Badge variant="status" dotColor="ai">
                {Math.round(usageRatio * 100)}% USED
              </Badge>
            )
          }
        >
          <div className="space-y-3 px-5 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium tabular-nums text-foreground">
                AI replies this period: {aiUsage.responses} / {aiUsage.included} included
              </p>
              <span className="font-mono text-xs text-muted-foreground">
                Resets {formatUsageDate(aiUsage.periodEnd)}
              </span>
            </div>
            {aiUsage.available !== null && (
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2 shadow-[inset_0_0_0_1px_rgb(var(--border))]"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={aiUsage.included}
                aria-valuenow={aiUsage.responses}
                aria-label="AI replies used this period"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
                    aiUsage.quotaReached
                      ? "bg-status-error shadow-[var(--glow-error)]"
                      : "bg-status-ai shadow-[var(--glow-range)]"
                  )}
                  style={{ width: `${usageRatio * 100}%` }}
                />
              </div>
            )}
            <p className="text-[13px] leading-5 text-muted-foreground">
              Resets on {formatUsageDate(aiUsage.periodEnd)}.
              {aiUsage.packCredits > 0 && aiUsage.packCreditsExpireAt !== null
                ? ` ${aiUsage.packCredits.toLocaleString("en-US")} prepaid replies left, the first ones expire on ${formatMediumDate(aiUsage.packCreditsExpireAt)}.`
                : aiUsage.available === null
                  ? ""
                  : ` Beyond ${aiUsage.included}, new conversations go to your team unless you buy a pack of replies.`}
            </p>
            {packResult === "success" && (
              <Alert variant="success">
                <CheckCircle2 />
                <AlertDescription>
                  Thank you. Your replies are added as soon as the payment is confirmed.
                </AlertDescription>
              </Alert>
            )}
            {aiUsage.quotaReached && (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertDescription>
                  No AI replies left: new conversations go to your team until{" "}
                  {formatUsageDate(aiUsage.periodEnd)}, or until you buy a pack.
                </AlertDescription>
              </Alert>
            )}
          </div>
          {packOffer?.canBuy && (
            <AIReplyPacks workspaceId={workspaceId} offer={packOffer} buy={createAIPackCheckout} />
          )}
        </SettingGroup>
      )}

      {enabled && (
        <>
          <SettingGroup
            title="Model & knowledge"
            description="What the agent runs on and the content it is allowed to answer from."
            icon={<BookOpen />}
          >
            {/* Model: fixed, supplied by answel */}
            <SettingRow
              label="AI Engine"
              description="Powered by Claude, provided by answel. No API key needed."
            >
              <Badge variant="status" dotColor="ai">
                CLAUDE
              </Badge>
            </SettingRow>

            <SettingRow
              label="Knowledge Sources"
              description="Select which content sources the AI can use to answer questions."
            >
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Knowledge Sources">
                {KNOWLEDGE_SOURCES.map((source) => {
                  const active = knowledgeSources.includes(source.id);
                  return (
                    <button
                      key={source.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleKnowledgeSource(source.id)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                        active
                          ? "border-status-ai/45 bg-status-ai/[0.08] text-status-ai shadow-[var(--glow-ai)]"
                          : "border-border-strong/80 bg-surface-2/40 text-muted-foreground hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          active ? "glow-dot-ai" : "h-1.5 w-1.5 rounded-full bg-muted-foreground/50"
                        )}
                      />
                      {source.label}
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow
              label="Confidence threshold"
              description="Hand off to human agents when AI confidence is below this threshold."
            >
              <div className="flex w-full items-center gap-3 sm:w-72">
                {canMeasure && (
                  <Slider
                    min={0}
                    max={100}
                    step={1}
                    value={[thresholdPercent]}
                    onValueChange={([next]) => setConfidenceThreshold((next ?? 0) / 100)}
                    thumbLabel="Confidence threshold"
                  />
                )}
                <span className="min-w-[3.25rem] rounded-full border border-status-ai/35 bg-status-ai/[0.08] px-2 py-0.5 text-center font-mono text-xs tabular-nums text-status-ai shadow-[var(--glow-ai)]">
                  {thresholdPercent}%
                </span>
              </div>
            </SettingRow>
          </SettingGroup>

          <SettingGroup
            title="Behavior"
            description="How the agent speaks and how it hands a conversation over."
            icon={<MessageSquareText />}
          >
            <SettingRow
              label="AI Personality (Optional)"
              htmlFor="ai-personality"
              description="Customize how the AI communicates with customers."
              className="sm:flex-col sm:items-stretch sm:gap-3"
            >
              <div className="space-y-2.5">
                <div
                  role="group"
                  aria-label="Quick persona presets"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                >
                  {PERSONA_PRESETS.map((preset) => {
                    const selected = personality.trim() === preset.prompt;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        data-testid={`persona-preset-${preset.id}`}
                        onClick={() => applyPersonaPreset(preset.prompt)}
                        className={cn(
                          "terminal-card terminal-card-interactive flex flex-col gap-1 rounded-xl px-3.5 py-3 text-left transition-[border-color,box-shadow] duration-150",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                          selected && "border-status-ai/60 shadow-[var(--glow-ai)]"
                        )}
                      >
                        <span className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                          <span
                            aria-hidden="true"
                            className={
                              selected
                                ? "glow-dot-ai"
                                : "h-1.5 w-1.5 rounded-full bg-muted-foreground/50"
                            }
                          />
                          {preset.label}
                        </span>
                        <span className="text-xs leading-5 text-muted-foreground">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              <Textarea
                id="ai-personality"
                value={personality}
                onChange={(e) => setPersonality(e.target.value)}
                placeholder="e.g., Be friendly and professional. Use simple language."
                aria-describedby="ai-personality-description"
                className="min-h-[84px] rounded-lg border-border-strong/80 bg-surface-2/40 focus-visible:border-primary/60 focus-visible:ring-ring/40 focus-visible:ring-offset-0"
              />
              </div>
            </SettingRow>

            <SettingRow
              label="Handoff Message"
              htmlFor="ai-handoff-message"
              description="Message shown when transferring to a human agent. Leave the default to show it in the visitor's language; a message you write is translated like your replies."
              className="sm:flex-col sm:items-stretch sm:gap-3"
            >
              <Input
                id="ai-handoff-message"
                value={handoffMessage}
                onChange={(e) => setHandoffMessage(e.target.value)}
                placeholder="Let me connect you with a human agent..."
                aria-describedby="ai-handoff-message-description"
                className="rounded-lg border-border-strong/80 bg-surface-2/40 focus-visible:border-primary/60 focus-visible:ring-ring/40 focus-visible:ring-offset-0"
              />
            </SettingRow>

            <SettingRow
              label="AI Article Suggestions"
              htmlFor="ai-suggestions-enabled"
              description="Show AI-powered content suggestions in the inbox"
            >
              <Switch
                id="ai-suggestions-enabled"
                checked={suggestionsEnabled}
                onCheckedChange={setSuggestionsEnabled}
                aria-describedby="ai-suggestions-enabled-description"
              />
            </SettingRow>
          </SettingGroup>
        </>
      )}

      {/* Automatic translation (#69): independent of the AI agent */}
      <SettingGroup
        title="Translation"
        description="Independent of the AI agent: applies to every conversation."
        icon={<Languages />}
        data-testid="translation-settings"
      >
        <SettingRow
          label="Automatic translation"
          htmlFor="ai-translation-enabled"
          description="Read visitors in your team's language and reply in theirs. Your replies are translated before they reach the visitor."
        >
          <Switch
            id="ai-translation-enabled"
            checked={translationEnabled}
            onCheckedChange={setTranslationEnabled}
            aria-label="Automatic translation"
            aria-describedby="ai-translation-enabled-description"
          />
        </SettingRow>

        {translationEnabled && (
          <SettingRow
            label="Team language"
            htmlFor="team-language"
            description="The language your team reads and writes in. Messages in another language are translated into it."
          >
            <NativeSelect
              id="team-language"
              value={teamLanguage}
              onChange={(e) => setTeamLanguage(e.target.value)}
              aria-describedby="team-language-description"
              wrapperClassName="w-full sm:w-48"
            >
              {WIDGET_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {TEAM_LANGUAGE_LABELS[language]}
                </option>
              ))}
            </NativeSelect>
          </SettingRow>
        )}
      </SettingGroup>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface/60 px-5 py-3 shadow-[inset_0_1px_0_var(--card-highlight)]">
        <p className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
          <Sparkles className="h-3.5 w-3.5 text-status-ai" aria-hidden="true" />
          Changes apply to new conversations once saved.
        </p>
        <Button onClick={handleSave} disabled={isSaving} className="ml-auto">
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSaving ? "Saving..." : "Save AI Settings"}
        </Button>
      </div>
    </div>
  );
}
