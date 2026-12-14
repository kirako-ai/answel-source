import {
  countEnabledAutomationSettings,
  resolveAutomationSettings,
  type AutomationSettingsFlags,
} from "@answel/types";

export function automationSettingsBadge(
  saved: Partial<AutomationSettingsFlags> | null | undefined
): {
  label: string;
  tone: "success" | "warning";
} {
  // Still loading: don't claim the unsaved defaults yet.
  if (saved === undefined) {
    return { label: "All disabled", tone: "warning" };
  }

  const enabledCount = countEnabledAutomationSettings(resolveAutomationSettings(saved));
  if (enabledCount > 0) {
    return { label: `${enabledCount} enabled`, tone: "success" };
  }
  return { label: "All disabled", tone: "warning" };
}
