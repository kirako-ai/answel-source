import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SettingsSectionNav } from "./SettingsSectionNav";
import { SETTINGS_SECTION_CONFIG, resolveSettingsLocation } from "./settingsSections";

describe("settingsSections automation & CSAT placement (#387)", () => {
  it.each(["automation", "messenger-automation", "rating", "csat"])(
    "resolves %s to the Messenger & Home automation block",
    (alias) => {
      expect(resolveSettingsLocation(alias)).toEqual({
        kind: "section",
        sectionId: "messenger",
        scrollId: "messenger-automation",
      });
    }
  );

  it.each(["rating", "CSAT", "collect email", "automation"])(
    "surfaces Messenger & Home when searching for %s",
    (query) => {
      render(
        <SettingsSectionNav
          sections={SETTINGS_SECTION_CONFIG}
          expandedSectionId="workspace"
          onOpenSection={vi.fn()}
        />
      );

      fireEvent.change(screen.getByRole("searchbox", { name: /search settings/i }), {
        target: { value: query },
      });

      expect(screen.getByTestId("settings-nav-link-messenger")).toBeInTheDocument();
    }
  );
});
