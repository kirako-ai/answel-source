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

function renderHome(
  onStartConversation = vi.fn(),
  replyTime?: { isOpen: boolean; expectedReplyTimeMinutes?: number | null } | null
) {
  render(
    <WidgetLanguageProvider language="en">
      <Home
        workspaceId={workspaceId}
        visitorId={null}
        sessionToken={null}
        isIdentified={false}
        settings={{ welcomeMessage: "Hi", teamIntroduction: null }}
        replyTime={replyTime}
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

    expect(screen.getByText("Send us a message")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /new conversation/i }));
    expect(onStartConversation).toHaveBeenCalledTimes(1);
  });

  it("does not add the default card when the home has visible cards", () => {
    mockHomeConfig({
      ...getDefaultHomeConfig(),
      enabled: true,
      cards: [{ id: "welcome-1", type: "welcome", visibleTo: "all" }],
    });
    renderHome();

    expect(screen.queryByRole("button", { name: /new conversation/i })).toBeNull();
  });

  it("shows no announcements stub, and falls back to the send-message card", () => {
    mockHomeConfig({
      ...getDefaultHomeConfig(),
      enabled: true,
      cards: [{ id: "announcements-1", type: "announcements", visibleTo: "all" }],
    });
    renderHome();

    expect(screen.queryByText("Announcements")).toBeNull();
    expect(screen.queryByText("No announcements")).toBeNull();
    expect(screen.getByRole("button", { name: /new conversation/i })).toBeInTheDocument();
  });

  it("says how fast the team replies, or that it is offline", () => {
    mockHomeConfig({ ...getDefaultHomeConfig(), enabled: true, cards: [] });
    renderHome(vi.fn(), { isOpen: true, expectedReplyTimeMinutes: 5 });
    expect(screen.getByText("Typically replies in 5 minutes")).toBeInTheDocument();
  });

  it("says when the team is offline", () => {
    mockHomeConfig({ ...getDefaultHomeConfig(), enabled: true, cards: [] });
    renderHome(vi.fn(), { isOpen: false });
    expect(screen.getByText("We're currently offline")).toBeInTheDocument();
  });

  it("uses no inline colors: the client's color comes from the CSS variables", () => {
    mockHomeConfig(getDefaultHomeConfig());
    const { container } = render(
      <WidgetLanguageProvider language="en">
        <Home
          workspaceId={workspaceId}
          visitorId={null}
          sessionToken={null}
          isIdentified={false}
          settings={{ welcomeMessage: "Hi", teamIntroduction: "We reply fast" }}
          conversations={[]}
          onStartConversation={vi.fn()}
          onSelectConversation={vi.fn()}
          onSelectArticle={vi.fn()}
          onSearch={vi.fn()}
        />
      </WidgetLanguageProvider>
    );

    expect(container.querySelector("[style]")).toBeNull();
    expect(screen.getByText("We reply fast")).toBeInTheDocument();
  });
});
