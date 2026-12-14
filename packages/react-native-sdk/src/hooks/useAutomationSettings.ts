import { DEFAULT_AUTOMATION_SETTINGS, type AutomationSettingsFlags } from "@answel/types";
import { sdkQueryRef, useSdkQuery } from "../internal/convex";
import { useSdkResolvedWorkspaceId } from "../internal/answelContext";

export type AutomationSettings = AutomationSettingsFlags;

const DEFAULT_SETTINGS: AutomationSettings = DEFAULT_AUTOMATION_SETTINGS;

const AUTOMATION_SETTINGS_REF = sdkQueryRef("automationSettings:get");

export function useAutomationSettings() {
  const workspaceId = useSdkResolvedWorkspaceId();

  const settings = useSdkQuery<AutomationSettings>(
    AUTOMATION_SETTINGS_REF,
    workspaceId ? { workspaceId } : "skip"
  );

  return settings ?? DEFAULT_SETTINGS;
}
