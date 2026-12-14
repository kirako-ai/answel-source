export interface AutomationSettingsFlags {
  suggestArticlesEnabled: boolean;
  showReplyTimeEnabled: boolean;
  collectEmailEnabled: boolean;
  askForRatingEnabled: boolean;
}

// What the widget applies on a workspace with no saved row (automationSettings.getOrCreate).
export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettingsFlags = {
  suggestArticlesEnabled: false,
  showReplyTimeEnabled: false,
  collectEmailEnabled: true,
  askForRatingEnabled: false,
};

export function resolveAutomationSettings(
  saved: Partial<AutomationSettingsFlags> | null
): AutomationSettingsFlags {
  if (saved === null) {
    return { ...DEFAULT_AUTOMATION_SETTINGS };
  }

  return {
    suggestArticlesEnabled:
      saved.suggestArticlesEnabled ?? DEFAULT_AUTOMATION_SETTINGS.suggestArticlesEnabled,
    showReplyTimeEnabled:
      saved.showReplyTimeEnabled ?? DEFAULT_AUTOMATION_SETTINGS.showReplyTimeEnabled,
    collectEmailEnabled:
      saved.collectEmailEnabled ?? DEFAULT_AUTOMATION_SETTINGS.collectEmailEnabled,
    askForRatingEnabled:
      saved.askForRatingEnabled ?? DEFAULT_AUTOMATION_SETTINGS.askForRatingEnabled,
  };
}

export function countEnabledAutomationSettings(settings: AutomationSettingsFlags): number {
  return [
    settings.suggestArticlesEnabled,
    settings.showReplyTimeEnabled,
    settings.collectEmailEnabled,
    settings.askForRatingEnabled,
  ].filter(Boolean).length;
}
