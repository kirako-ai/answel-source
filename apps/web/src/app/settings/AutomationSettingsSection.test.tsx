import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveAutomationSettings, type AutomationSettingsFlags } from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery } from "@/lib/convex/hooks";
import { AutomationSettingsSection } from "./AutomationSettingsSection";
import { automationSettingsBadge } from "./automationSettingsDisplay";

vi.mock("@/lib/convex/hooks", () => ({
  useWebAction: vi.fn(),
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webActionRef: (functionName: string) => functionName,
  webMutationRef: (functionName: string) => functionName,
  webQueryRef: (functionName: string) => functionName,
}));

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;

const TOGGLE_IDS: { key: keyof AutomationSettingsFlags; testId: string }[] = [
  { key: "suggestArticlesEnabled", testId: "settings-suggest-articles-toggle" },
  { key: "showReplyTimeEnabled", testId: "settings-show-reply-time-toggle" },
  { key: "collectEmailEnabled", testId: "settings-collect-email-toggle" },
  { key: "askForRatingEnabled", testId: "settings-ask-for-rating-toggle" },
];

function enabledToggleKeys(): (keyof AutomationSettingsFlags)[] {
  return TOGGLE_IDS.filter(
    ({ testId }) => screen.getByTestId(testId).getAttribute("aria-pressed") === "true"
  ).map(({ key }) => key);
}

function enabledKeys(settings: AutomationSettingsFlags): (keyof AutomationSettingsFlags)[] {
  return TOGGLE_IDS.map(({ key }) => key).filter((key) => settings[key]);
}

describe("automation settings on a fresh workspace", () => {
  beforeEach(() => {
    vi.mocked(useWebMutation).mockReturnValue(vi.fn());
    vi.mocked(useWebQuery).mockReturnValue(null);
  });

  it("shows the same enabled flags on the badge and the switches", () => {
    render(<AutomationSettingsSection workspaceId={workspaceId} />);

    const displayed = resolveAutomationSettings(null);
    // The widget's unsaved default: collect email on, the other three off.
    expect(displayed).toEqual({
      suggestArticlesEnabled: false,
      showReplyTimeEnabled: false,
      collectEmailEnabled: true,
      askForRatingEnabled: false,
    });

    const fromSwitches = enabledToggleKeys();
    expect(fromSwitches).toEqual(enabledKeys(displayed));

    const badge = automationSettingsBadge(null);
    const badgeCount = badge.label === "All disabled" ? 0 : Number(badge.label.split(" ")[0]);
    expect(badgeCount).toBe(fromSwitches.length);
    expect(badge).toEqual({ label: "1 enabled", tone: "success" });
  });

  it("keeps a saved all-off workspace all off", () => {
    const saved: AutomationSettingsFlags = {
      suggestArticlesEnabled: false,
      showReplyTimeEnabled: false,
      collectEmailEnabled: false,
      askForRatingEnabled: false,
    };
    vi.mocked(useWebQuery).mockReturnValue(saved);

    render(<AutomationSettingsSection workspaceId={workspaceId} />);

    expect(enabledToggleKeys()).toEqual([]);
    expect(automationSettingsBadge(saved)).toEqual({ label: "All disabled", tone: "warning" });
  });

  it("saves the displayed defaults, not a different set", () => {
    const upsert = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useWebMutation).mockReturnValue(upsert);

    render(<AutomationSettingsSection workspaceId={workspaceId} />);
    fireEvent.click(screen.getByTestId("settings-automation-save"));

    expect(upsert).toHaveBeenCalledWith({
      workspaceId,
      ...resolveAutomationSettings(null),
    });
  });
});
