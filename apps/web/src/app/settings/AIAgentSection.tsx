"use client";

import { useState, useEffect } from "react";
import { Button, Card, Input } from "@answel/ui";
import { AlertTriangle, Bot } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { DEFAULT_WIDGET_LANGUAGE, WIDGET_LANGUAGES, type WidgetLanguage } from "@answel/types";
import { countryOptions } from "./BillingSettingsSection";
import {
  useAIAgentSectionConvex,
  type AIReplyPackOffer,
} from "./hooks/useSettingsSectionsConvex";

function formatUsageDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatPackPrice(amount: number, currency: AIReplyPackOffer["currency"]): string {
  if (currency === "eur") return `${amount} €`;
  if (currency === "usd") return `$${amount}`;
  return `${amount} € / $${amount}`;
}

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
      const { url } = await buy({
        workspaceId,
        packKey,
        billingCountry: needsCountry ? billingCountry : undefined,
      });
      window.location.href = url;
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not open the payment page. Try again."));
      setPendingPack(null);
    }
  };

  return (
    <div className="space-y-2 pt-2" data-testid="ai-reply-packs">
      <p className="text-sm font-medium">Buy AI replies</p>
      <p className="text-xs text-muted-foreground">
        Prepaid, used once the included replies run out, valid {offer.validityMonths} months.
      </p>
      {needsCountry && (
        <select
          aria-label="Billing country"
          value={billingCountry}
          onChange={(event) => setBillingCountry(event.target.value)}
          className="block px-3 py-2 border rounded-md text-sm bg-background"
        >
          <option value="">Select your billing country</option>
          {countryOptions(offer.euroBillingCountries).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        {offer.packs.map((pack) => (
          <Button
            key={pack.key}
            variant="outline"
            disabled={pendingPack !== null || (needsCountry && !billingCountry)}
            onClick={() => void purchase(pack.key)}
          >
            {pack.responses.toLocaleString("en-US")} replies, {formatPackPrice(pack.amount, offer.currency)}
          </Button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

const TEAM_LANGUAGE_LABELS: Record<WidgetLanguage, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
};

export function AIAgentSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { aiSettings, aiUsage, packOffer, createAIPackCheckout, isSaving, saveSettings } =
    useAIAgentSectionConvex(workspaceId);
  const packResult = useSearchParams().get("pack");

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

  const toggleKnowledgeSource = (source: string) => {
    if (knowledgeSources.includes(source)) {
      setKnowledgeSources(knowledgeSources.filter((s) => s !== source));
    } else {
      setKnowledgeSources([...knowledgeSources, source]);
    }
  };

  if (!workspaceId) return null;

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-4">
        <Bot className="h-5 w-5" />
        <h2 className="text-base font-medium">AI Agent</h2>
        <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">Beta</span>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Enable an AI-powered agent to automatically respond to customer messages using your
        knowledge base.
      </p>

      {aiSettings?.lastConfigError && (
        <div
          className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900"
          data-testid="ai-config-diagnostic"
        >
          <p className="text-sm font-medium flex items-center gap-1">
            <AlertTriangle className="h-4 w-4" />
            Runtime configuration issue detected
          </p>
          <p className="mt-1 text-sm">{aiSettings.lastConfigError.message}</p>
          <p className="mt-1 text-xs text-amber-800/80">
            Code: {aiSettings.lastConfigError.code}
            {aiSettings.lastConfigError.provider
              ? ` • Provider: ${aiSettings.lastConfigError.provider}`
              : ""}
            {aiSettings.lastConfigError.model
              ? ` • Model: ${aiSettings.lastConfigError.model}`
              : ""}
          </p>
        </div>
      )}

      <div className="space-y-4">
        {/* Enable Toggle */}
        <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
          <div>
            <p className="font-medium">Enable AI Agent</p>
            <p className="text-sm text-muted-foreground">
              Automatically respond to visitor messages
            </p>
          </div>
          <button
            onClick={() => setEnabled(!enabled)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              enabled ? "bg-primary" : "bg-gray-300"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${
                enabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {/* AI replies of the running period (#44) */}
        {aiUsage && (
          <div className="space-y-1 rounded-lg border p-3" data-testid="ai-usage">
            <p className="text-sm font-medium">
              AI replies this period: {aiUsage.responses} / {aiUsage.included} included
            </p>
            <p className="text-xs text-muted-foreground">
              Resets on {formatUsageDate(aiUsage.periodEnd)}.
              {aiUsage.packCredits > 0 && aiUsage.packCreditsExpireAt !== null
                ? ` ${aiUsage.packCredits.toLocaleString("en-US")} prepaid replies left, the first ones expire on ${formatUsageDate(aiUsage.packCreditsExpireAt)}.`
                : aiUsage.available === null
                  ? ""
                  : ` Beyond ${aiUsage.included}, new conversations go to your team unless you buy a pack of replies.`}
            </p>
            {packResult === "success" && (
              <p className="text-sm text-green-700">
                Thank you. Your replies are added as soon as Stripe confirms the payment.
              </p>
            )}
            {aiUsage.quotaReached && (
              <p className="text-sm text-amber-700 flex items-center gap-1">
                <AlertTriangle className="h-4 w-4" />
                No AI replies left: new conversations go to your team until{" "}
                {formatUsageDate(aiUsage.periodEnd)}, or until you buy a pack.
              </p>
            )}
            {workspaceId && packOffer?.canBuy && (
              <AIReplyPacks workspaceId={workspaceId} offer={packOffer} buy={createAIPackCheckout} />
            )}
          </div>
        )}

        {enabled && (
          <>
            {/* Model: fixed, supplied by answel */}
            <div className="space-y-1">
              <p className="text-sm font-medium">AI Model</p>
              <p className="text-sm text-muted-foreground">
                Claude Haiku 5.5 (Anthropic), provided by answel. No API key needed.
              </p>
            </div>

            {/* Knowledge Sources */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Knowledge Sources</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "articles", label: "Public Articles" },
                  { id: "internalArticles", label: "Internal Articles" },
                  { id: "snippets", label: "Snippets" },
                ].map((source) => (
                  <button
                    key={source.id}
                    onClick={() => toggleKnowledgeSource(source.id)}
                    className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
                      knowledgeSources.includes(source.id)
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-gray-300 hover:border-gray-400"
                    }`}
                  >
                    {source.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Select which content sources the AI can use to answer questions.
              </p>
            </div>

            {/* Confidence Threshold */}
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Confidence Threshold: {Math.round(confidenceThreshold * 100)}%
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={confidenceThreshold * 100}
                onChange={(e) => setConfidenceThreshold(Number(e.target.value) / 100)}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">
                Hand off to human agents when AI confidence is below this threshold.
              </p>
            </div>

            {/* Personality */}
            <div className="space-y-2">
              <label className="text-sm font-medium">AI Personality (Optional)</label>
              <textarea
                value={personality}
                onChange={(e) => setPersonality(e.target.value)}
                placeholder="e.g., Be friendly and professional. Use simple language."
                className="w-full px-3 py-2 border rounded-md text-sm min-h-[60px] bg-background"
              />
              <p className="text-xs text-muted-foreground">
                Customize how the AI communicates with customers.
              </p>
            </div>

            {/* Handoff Message */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Handoff Message</label>
              <Input
                value={handoffMessage}
                onChange={(e) => setHandoffMessage(e.target.value)}
                placeholder="Let me connect you with a human agent..."
              />
              <p className="text-xs text-muted-foreground">
                Message shown when transferring to a human agent. Leave the default to show it in
                the visitor&apos;s language; a message you write is translated like your replies.
              </p>
            </div>

            {/* AI Suggestions */}
            <div className="border-t pt-4 mt-4">
              <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                <div>
                  <p className="font-medium">AI Article Suggestions</p>
                  <p className="text-sm text-muted-foreground">
                    Show AI-powered content suggestions in the inbox
                  </p>
                </div>
                <button
                  onClick={() => setSuggestionsEnabled(!suggestionsEnabled)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    suggestionsEnabled ? "bg-primary" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${
                      suggestionsEnabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          </>
        )}

        {/* Automatic translation (#69): independent of the AI agent */}
        <div className="border-t pt-4 mt-4" data-testid="translation-settings">
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <div>
              <p className="font-medium">Automatic translation</p>
              <p className="text-sm text-muted-foreground">
                Read visitors in your team&apos;s language and reply in theirs. Your replies are
                translated before they reach the visitor.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={translationEnabled}
              aria-label="Automatic translation"
              onClick={() => setTranslationEnabled(!translationEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                translationEnabled ? "bg-primary" : "bg-gray-300"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${
                  translationEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {translationEnabled && (
            <div className="mt-3 space-y-2">
              <label htmlFor="team-language" className="text-sm font-medium">
                Team language
              </label>
              <select
                id="team-language"
                value={teamLanguage}
                onChange={(e) => setTeamLanguage(e.target.value)}
                className="w-full px-3 py-2 border rounded-md text-sm bg-background"
              >
                {WIDGET_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {TEAM_LANGUAGE_LABELS[language]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                The language your team reads and writes in. Messages in another language are
                translated into it.
              </p>
            </div>
          )}
        </div>

        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? "Saving..." : "Save AI Settings"}
        </Button>
      </div>
    </Card>
  );
}
