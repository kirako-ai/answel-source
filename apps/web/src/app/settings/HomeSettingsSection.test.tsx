import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import { HomeSettingsSection } from "./HomeSettingsSection";

// One object for every render, as a Convex query returns: a new one would loop the effect
const { hookValue, updateHomeConfig } = vi.hoisted(() => {
  const updateHomeConfig = vi.fn();
  return {
    updateHomeConfig,
    hookValue: {
      homeConfig: {
        enabled: true,
        defaultSpace: "home",
        cards: [
          { id: "welcome-1", type: "welcome", visibleTo: "all" },
          { id: "announcements-1", type: "announcements", visibleTo: "all" },
        ],
      },
      toggleHomeEnabled: vi.fn(),
      updateHomeConfig,
    },
  };
});

vi.mock("./hooks/useSettingsSectionsConvex", () => ({
  useHomeSettingsSectionConvex: () => hookValue,
}));

describe("HomeSettingsSection (#510)", () => {
  const workspaceId = "workspace_1" as Id<"workspaces">;

  it("no longer offers the Announcements card the widget stopped rendering", () => {
    render(<HomeSettingsSection workspaceId={workspaceId} />);

    expect(screen.getAllByText("Welcome Header").length).toBeGreaterThan(0);
    expect(screen.queryByText("Announcements")).toBeNull();
    expect(screen.queryByText("announcements")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /add card/i }));
    expect(screen.queryByText("Announcements")).toBeNull();
    expect(screen.getByText("Featured Articles")).toBeTruthy();
  });

  it("drops a stored Announcements card on save", async () => {
    render(<HomeSettingsSection workspaceId={workspaceId} />);

    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await vi.waitFor(() => expect(updateHomeConfig).toHaveBeenCalled());
    const [{ homeConfig }] = updateHomeConfig.mock.calls[0];
    expect(homeConfig.cards.map((card: { type: string }) => card.type)).toEqual(["welcome"]);
  });
});
