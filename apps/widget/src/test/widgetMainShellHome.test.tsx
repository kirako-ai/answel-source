import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WidgetMainShell } from "../widgetShell/WidgetMainShell";
import { WidgetLanguageProvider } from "../i18n";
import type { MainTab } from "../hooks/useWidgetTabVisibility";

function renderShell(
  activeTab: MainTab,
  props: Partial<React.ComponentProps<typeof WidgetMainShell>> = {}
) {
  const onCloseWidget = vi.fn();
  const { container } = render(
    <WidgetLanguageProvider language="en">
      <WidgetMainShell
        title="Help Center"
        showNewConversationAction={false}
        resolvedActiveTab={activeTab}
        isTabVisible={() => true}
        onNewConversation={vi.fn()}
        onCloseWidget={onCloseWidget}
        onTabChange={vi.fn()}
        normalizedUnreadCount={0}
        availableTourCount={0}
        logo={{ url: null, name: "Lumen" }}
        teammates={[{ name: "Sarah Martin" }, { name: "Tom Roux" }]}
        {...props}
      >
        <div />
      </WidgetMainShell>
    </WidgetLanguageProvider>
  );
  return { container, onCloseWidget };
}

describe("widget main shell, home top row", () => {
  it("shows the client logo and close instead of a title bar on the home", () => {
    const { container, onCloseWidget } = renderShell("home");

    expect(container.querySelector(".answel-header")).toBeNull();
    expect(container.querySelector(".answel-home-top .answel-logo")).toHaveTextContent("L");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onCloseWidget).toHaveBeenCalledTimes(1);
  });

  it("shows the team only when showTeammateAvatars is on", () => {
    const { container } = renderShell("home", { showTeammateAvatars: true });
    expect(container.querySelector(".answel-avatar-stack")).not.toBeNull();
    expect(screen.getByTitle("Sarah Martin")).toHaveTextContent("SM");
  });

  it("hides the team when showTeammateAvatars is off", () => {
    const { container } = renderShell("home", { showTeammateAvatars: false });
    expect(container.querySelector(".answel-avatar-stack")).toBeNull();
  });

  it("keeps the title bar on the other tabs", () => {
    const { container } = renderShell("help");
    expect(container.querySelector(".answel-header-title")).toHaveTextContent("Help Center");
    expect(container.querySelector(".answel-home-top")).toBeNull();
  });
});
