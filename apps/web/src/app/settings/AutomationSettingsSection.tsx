"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@answel/ui";
import { resolveAutomationSettings, type AutomationSettingsFlags } from "@answel/types";
import { Zap } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useAutomationSettingsSectionConvex } from "./hooks/useSettingsSectionsConvex";

const TOGGLES: {
  key: keyof AutomationSettingsFlags;
  title: string;
  description: string;
  testId: string;
}[] = [
  {
    key: "suggestArticlesEnabled",
    title: "Suggest Articles",
    description: "Show relevant help articles as visitors type their message",
    testId: "settings-suggest-articles-toggle",
  },
  {
    key: "showReplyTimeEnabled",
    title: "Show Reply Time",
    description: "Display expected reply time based on office hours",
    testId: "settings-show-reply-time-toggle",
  },
  {
    key: "collectEmailEnabled",
    title: "Collect Email",
    description: "Prompt anonymous visitors to provide their email address",
    testId: "settings-collect-email-toggle",
  },
  {
    key: "askForRatingEnabled",
    title: "Ask for Rating",
    description: "Request CSAT rating when conversations are closed",
    testId: "settings-ask-for-rating-toggle",
  },
];

export function AutomationSettingsSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { automationSettings, upsertSettings } = useAutomationSettingsSectionConvex(workspaceId);

  const [draft, setDraft] = useState<AutomationSettingsFlags | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(null);
  }, [automationSettings]);

  const settings =
    draft ??
    (automationSettings === undefined
      ? resolveAutomationSettings(null)
      : resolveAutomationSettings(automationSettings));

  const handleSave = async () => {
    if (!workspaceId) return;
    setIsSaving(true);
    try {
      await upsertSettings({
        workspaceId,
        suggestArticlesEnabled: settings.suggestArticlesEnabled,
        showReplyTimeEnabled: settings.showReplyTimeEnabled,
        collectEmailEnabled: settings.collectEmailEnabled,
        askForRatingEnabled: settings.askForRatingEnabled,
      });
    } catch (error) {
      console.error("Failed to save automation settings:", error);
    } finally {
      setIsSaving(false);
    }
  };

  if (!workspaceId) return null;

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2 mb-4">
        <Zap className="h-5 w-5" />
        <h2 className="text-base font-medium">Automation & Self-Serve</h2>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Configure automated features to help visitors find answers faster and streamline your
        workflow.
      </p>

      <div className="space-y-4">
        {TOGGLES.map((toggle) => {
          const enabled = settings[toggle.key];
          return (
            <div
              key={toggle.key}
              className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
              data-testid={
                toggle.key === "askForRatingEnabled" ? "settings-ask-for-rating-row" : undefined
              }
            >
              <div>
                <p className="font-medium">{toggle.title}</p>
                <p className="text-sm text-muted-foreground">{toggle.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setDraft({ ...settings, [toggle.key]: !enabled })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  enabled ? "bg-primary" : "bg-gray-300"
                }`}
                aria-pressed={enabled}
                data-testid={toggle.testId}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${
                    enabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          );
        })}

        <Button
          onClick={handleSave}
          // Saving before the settings load would overwrite them with the defaults
          disabled={isSaving || automationSettings === undefined}
          className="w-full"
          data-testid="settings-automation-save"
        >
          {isSaving ? "Saving..." : "Save Automation Settings"}
        </Button>
      </div>
    </Card>
  );
}
