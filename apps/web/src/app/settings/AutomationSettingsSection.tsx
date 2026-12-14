"use client";

import { useEffect, useState } from "react";
import { Badge, Button, SettingGroup, cn } from "@answel/ui";
import { resolveAutomationSettings, type AutomationSettingsFlags } from "@answel/types";
import { BookOpenText, Clock, Loader2, Mail, Star, Zap } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useAutomationSettingsSectionConvex } from "./hooks/useSettingsSectionsConvex";
import { automationSettingsBadge } from "./automationSettingsDisplay";

const TOGGLES: {
  key: keyof AutomationSettingsFlags;
  title: string;
  description: string;
  testId: string;
  icon: React.ReactNode;
}[] = [
  {
    key: "suggestArticlesEnabled",
    title: "Suggest Articles",
    description: "Show relevant help articles as visitors type their message",
    testId: "settings-suggest-articles-toggle",
    icon: <BookOpenText />,
  },
  {
    key: "showReplyTimeEnabled",
    title: "Show Reply Time",
    description: "Display expected reply time based on office hours",
    testId: "settings-show-reply-time-toggle",
    icon: <Clock />,
  },
  {
    key: "collectEmailEnabled",
    title: "Collect Email",
    description: "Prompt anonymous visitors to provide their email address",
    testId: "settings-collect-email-toggle",
    icon: <Mail />,
  },
  {
    key: "askForRatingEnabled",
    title: "Ask for Rating",
    description: "Request CSAT rating when conversations are closed",
    testId: "settings-ask-for-rating-toggle",
    icon: <Star />,
  },
];

/** Mini wireframes of what the visitor sees in the widget for each rule. */
const PREVIEWS: Record<keyof AutomationSettingsFlags, () => React.JSX.Element> = {
  suggestArticlesEnabled: () => (
    <div className="space-y-1.5">
      {["Getting started with the widget", "Connect your domain"].map((title) => (
        <div
          key={title}
          className="flex items-center gap-2 rounded-md border border-status-ai/30 bg-status-ai/5 px-2 py-1.5"
        >
          <BookOpenText className="h-3 w-3 shrink-0 text-status-ai" />
          <span className="truncate text-[11px] text-foreground">{title}</span>
        </div>
      ))}
    </div>
  ),
  showReplyTimeEnabled: () => (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-status-open/35 bg-status-open/5 px-2.5 py-1">
      <span aria-hidden="true" className="glow-dot-open" />
      <span className="text-[11px] text-foreground">Typically replies in &lt; 5m</span>
    </div>
  ),
  collectEmailEnabled: () => (
    <div className="space-y-1.5">
      <p className="text-[11px] text-muted-foreground">Enter your email to get notified</p>
      <div className="flex items-center gap-1.5">
        <div className="h-6 flex-1 rounded-md border border-border-strong bg-surface-2/60 px-2 font-mono text-[10px] leading-6 text-muted-foreground">
          you@company.com
        </div>
        <div className="h-6 rounded-md bg-primary px-2 text-[10px] leading-6 text-primary-foreground">
          Send
        </div>
      </div>
    </div>
  ),
  askForRatingEnabled: () => (
    <div className="space-y-1.5">
      <p className="text-[11px] text-muted-foreground">How was your conversation?</p>
      <div className="flex items-center gap-1">
        {[0, 1, 2, 3, 4].map((index) => (
          <Star
            key={index}
            className={cn(
              "h-4 w-4",
              index < 4 ? "fill-status-snoozed text-status-snoozed" : "text-border-strong"
            )}
          />
        ))}
      </div>
    </div>
  ),
};

/**
 * On/off control drawn like the kit's `Switch`, exposed as a toggle button (`aria-pressed`):
 * the automation tests and their callers read that state.
 */
function PressedToggle({
  pressed,
  onPressedChange,
  label,
  testId,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  label: string;
  testId: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      data-testid={testId}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-px",
        "shadow-[inset_0_1px_2px_rgb(0_0_0/0.25)] transition-[background-color,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        pressed
          ? "border-primary bg-primary shadow-[var(--glow-primary-sm)]"
          : "border-border-strong bg-surface-2"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block h-4 w-4 rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.35)]",
          "transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none",
          pressed ? "translate-x-4 bg-primary-foreground" : "translate-x-0 bg-muted-foreground"
        )}
      />
    </button>
  );
}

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

  // Counts what the switches show, unsaved changes included.
  const badge = automationSettingsBadge(automationSettings === undefined ? undefined : settings);

  return (
    <div className="space-y-5">
      <SettingGroup
        title="Automation & Self-Serve"
        description="Configure automated features to help visitors find answers faster and streamline your workflow."
        icon={<Zap />}
        headerAction={
          <Badge
            variant="status"
            dotColor={badge.tone === "success" ? "ai" : "snoozed"}
            className="uppercase"
          >
            {badge.label}
          </Badge>
        }
      >
        <div className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-2">
          {TOGGLES.map((toggle) => {
            const enabled = settings[toggle.key];
            const Preview = PREVIEWS[toggle.key];
            return (
              <div
                key={toggle.key}
                data-testid={
                  toggle.key === "askForRatingEnabled" ? "settings-ask-for-rating-row" : undefined
                }
                className={cn(
                  "terminal-card terminal-card-interactive flex flex-col gap-3 rounded-xl p-4 transition-[border-color,box-shadow] duration-200",
                  enabled && "border-status-ai/40 shadow-[var(--glow-primary-sm)]"
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex min-w-0 items-center gap-2.5 text-sm font-medium text-foreground">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-surface-2/80 transition-colors [&_svg]:h-3.5 [&_svg]:w-3.5",
                        enabled
                          ? "border-status-ai/35 text-status-ai"
                          : "border-border text-muted-foreground"
                      )}
                    >
                      {toggle.icon}
                    </span>
                    <span className="truncate">{toggle.title}</span>
                  </span>
                  <PressedToggle
                    pressed={enabled}
                    onPressedChange={(next) => setDraft({ ...settings, [toggle.key]: next })}
                    label={toggle.title}
                    testId={toggle.testId}
                  />
                </div>
                <p className="text-[13px] leading-5 text-muted-foreground">{toggle.description}</p>
                <div
                  aria-hidden="true"
                  className={cn(
                    "mt-auto rounded-lg border bg-background/60 p-3 transition-[opacity,border-color] duration-200",
                    enabled ? "border-status-ai/30 opacity-100" : "border-border opacity-50"
                  )}
                >
                  <Preview />
                </div>
              </div>
            );
          })}
        </div>
      </SettingGroup>

      <div className="flex items-center justify-end gap-3 rounded-2xl border border-border bg-surface/60 px-5 py-3 shadow-[inset_0_1px_0_var(--card-highlight)]">
        {draft !== null && (
          <span className="mr-auto font-mono text-xs text-status-snoozed">Unsaved changes</span>
        )}
        <Button
          onClick={handleSave}
          // Saving before the settings load would overwrite them with the defaults
          disabled={isSaving || automationSettings === undefined}
          data-testid="settings-automation-save"
        >
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSaving ? "Saving..." : "Save Automation Settings"}
        </Button>
      </div>
    </div>
  );
}
