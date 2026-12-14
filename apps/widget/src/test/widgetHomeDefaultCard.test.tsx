import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { useQuery } from "convex/react";
import { getDefaultHomeConfig, type NormalizedHomeConfig } from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { Home } from "../components/Home";
import { WidgetLanguageProvider } from "../i18n";

/** The home is never empty: without a visible card, a "Send us a message" card shows (#89). */

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  useAction: vi.fn(),
}));

const workspaceId = "workspace_1" as Id<"workspaces">;

function mockHomeConfig(homeConfig: NormalizedHomeConfig) {
  vi.mocked(useQuery).mockImplementation(((ref: unknown) =>
    getFunctionName(ref as never) === "messengerSettings:getPublicHomeConfig"
      ? homeConfig
      : undefined) as typeof useQuery);
}

function renderHome(onStartConversation = vi.fn()) {
  render(
    <WidgetLanguageProvider language="en">
      <Home
        workspaceId={workspaceId}
        visitorId={null}
        sessionToken={null}
        isIdentified={false}
        settings={{
          primaryColor: "#000000",
          backgroundColor: "#ffffff",
          welcomeMessage: "Hi",
          teamIntroduction: null,
          logo: null,
        }}
        conversations={[]}
        onStartConversation={onStartConversation}
        onSelectConversation={vi.fn()}
        onSelectArticle={vi.fn()}
        onSearch={vi.fn()}
      />
    </WidgetLanguageProvider>
  );
  return onStartConversation;
}

describe("widget home default card", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
  });

  it("shows a send-message card when no card is visible to the visitor", () => {
    mockHomeConfig({ ...getDefaultHomeConfig(), enabled: true, cards: [] });
    const onStartConversation = renderHome();

    fireEvent.click(screen.getByRole("button", { name: /send us a message/i }));
    expect(onStartConversation).toHaveBeenCalledTimes(1);
  });

  it("does not add the default card when the home has visible cards", () => {
    mockHomeConfig({
      ...getDefaultHomeConfig(),
      enabled: true,
      cards: [{ id: "welcome-1", type: "welcome", visibleTo: "all" }],
    });
    renderHome();

    expect(screen.queryByRole("button", { name: /send us a message/i })).toBeNull();
  });
});
