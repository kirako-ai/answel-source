import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "@answel/convex/dataModel";
import { OutboundOverlay, localizeButtonText } from "../OutboundOverlay";
import { WidgetLanguageProvider, createTranslator } from "../i18n";

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock("@answel/convex", () => ({
  api: {
    outboundMessages: {
      getEligible: "outboundMessages.getEligible",
      trackImpression: "outboundMessages.trackImpression",
    },
  },
}));

describe("OutboundOverlay", () => {
  const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Id<"workspaces">;
  const visitorId = "visitor_1" as Id<"visitors">;

  function setupEligibleMessages(messages: unknown[]) {
    const trackImpressionMock = vi.fn().mockResolvedValue(undefined);
    const mockedUseQuery = useQuery as unknown as ReturnType<typeof vi.fn>;
    const mockedUseMutation = useMutation as unknown as ReturnType<typeof vi.fn>;

    mockedUseQuery.mockReturnValue(messages);
    mockedUseMutation.mockImplementation(() => trackImpressionMock);

    return { trackImpressionMock };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders immediate outbound chat once visitor session is booted", async () => {
    const { trackImpressionMock } = setupEligibleMessages([
      {
        _id: "msg_1" as Id<"outboundMessages">,
        type: "chat",
        name: "pre-open-chat",
        content: {
          text: "Pre-open outbound message",
        },
        triggers: {
          type: "immediate",
        },
      },
    ]);

    render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Pre-open outbound message")).toBeVisible();
    });

    expect(trackImpressionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "shown",
        sessionId: "session_1",
      })
    );
  });

  it("executes configured post CTA action and uses configured labels", async () => {
    const onStartConversation = vi.fn();
    const onOpenMessenger = vi.fn();

    setupEligibleMessages([
      {
        _id: "post_1" as Id<"outboundMessages">,
        type: "post",
        name: "post-cta",
        content: {
          title: "Important update",
          body: "Please review this update",
          clickAction: {
            type: "open_messenger",
          },
          buttons: [
            {
              text: "Book demo",
              action: "open_new_conversation",
              prefillMessage: "I want a demo",
            },
            {
              text: "Not now",
              action: "dismiss",
            },
          ],
        },
        triggers: {
          type: "immediate",
        },
      },
    ]);

    render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        onStartConversation={onStartConversation}
        onOpenMessenger={onOpenMessenger}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Book demo")).toBeVisible();
      expect(screen.getByText("Not now")).toBeVisible();
    });

    fireEvent.click(screen.getByText("Book demo"));

    expect(onStartConversation).toHaveBeenCalledWith("I want a demo");
    expect(onOpenMessenger).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.queryByText("Book demo")).not.toBeInTheDocument();
    });
  });

  it("post dismiss button only dismisses and does not run content click action", async () => {
    const onOpenMessenger = vi.fn();

    setupEligibleMessages([
      {
        _id: "post_2" as Id<"outboundMessages">,
        type: "post",
        name: "post-dismiss",
        content: {
          title: "Release notes",
          body: "Read what changed",
          clickAction: {
            type: "open_messenger",
          },
          buttons: [
            {
              text: "Dismiss update",
              action: "dismiss",
            },
          ],
        },
        triggers: {
          type: "immediate",
        },
      },
    ]);

    render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        onOpenMessenger={onOpenMessenger}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Dismiss update")).toBeVisible();
    });

    fireEvent.click(screen.getByText("Dismiss update"));

    expect(onOpenMessenger).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.queryByText("Dismiss update")).not.toBeInTheDocument();
    });
  });

  function postMessage(buttons: Array<{ text: string; action: string }>) {
    return {
      _id: "post_a11y" as Id<"outboundMessages">,
      type: "post",
      name: "post-a11y",
      content: { title: "What's new", body: "A new feature", buttons },
      triggers: { type: "immediate" },
    };
  }

  it("focuses the post, keeps Tab inside it and dismisses it with Escape (#516)", async () => {
    const { trackImpressionMock } = setupEligibleMessages([
      postMessage([{ text: "Got it", action: "dismiss" }]),
    ]);
    render(
      <>
        <button type="button">Page button</button>
        <OutboundOverlay
          workspaceId={workspaceId}
          visitorId={visitorId}
          sessionToken="wst_test"
          sessionId="session_1"
          currentUrl="http://localhost:4000/"
        />
      </>
    );

    const dialog = await screen.findByRole("dialog", { name: "What's new" });
    await waitFor(() => expect(dialog).toHaveFocus());

    // Tab from the last control comes back to the first one
    const gotIt = screen.getByRole("button", { name: "Got it" });
    gotIt.focus();
    fireEvent.keyDown(gotIt, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Dismiss" })).toHaveFocus();

    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    // Handled: the widget window under the post stays open
    expect(escape.defaultPrevented).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trackImpressionMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "dismissed" })
    );
  });

  it("shows the default button labels in the visitor's language without overwriting custom labels (#481)", async () => {
    expect(localizeButtonText("Learn More", createTranslator("fr"))).toBe("En savoir plus");
    expect(localizeButtonText("  learn more  ", createTranslator("es"))).toBe("Más información");
    expect(localizeButtonText("Learn More", createTranslator("de"))).toBe("Mehr erfahren");
    expect(localizeButtonText("Dismiss", createTranslator("fr"))).toBe("Fermer");
    expect(localizeButtonText("Dismiss", createTranslator("es"))).toBe("Cerrar");
    expect(localizeButtonText("Dismiss", createTranslator("de"))).toBe("Schließen");
    expect(localizeButtonText("Learn More", createTranslator("en"))).toBe("Learn more");
    expect(localizeButtonText("Book a demo", createTranslator("fr"))).toBe("Book a demo");
    expect(localizeButtonText("Pas maintenant", createTranslator("de"))).toBe("Pas maintenant");

    setupEligibleMessages([
      postMessage([
        { text: "Learn More", action: "open_new_conversation" },
        { text: "Dismiss", action: "dismiss" },
      ]),
      {
        _id: "banner_i18n" as Id<"outboundMessages">,
        type: "banner",
        name: "banner-i18n",
        content: {
          text: "Banner announcement",
          style: "floating",
          buttons: [
            { text: "Learn More", action: "url", url: "https://example.com" },
            { text: "Voir la démo", action: "open_new_conversation" },
          ],
        },
        triggers: { type: "immediate" },
      },
      {
        _id: "chat_i18n" as Id<"outboundMessages">,
        type: "chat",
        name: "chat-i18n",
        content: {
          text: "Chat announcement",
          buttons: [
            { text: "Custom CTA", action: "open_new_conversation" },
            { text: "Dismiss", action: "dismiss" },
          ],
        },
        triggers: { type: "immediate" },
      },
    ]);
    render(
      <WidgetLanguageProvider language="fr">
        <OutboundOverlay
          workspaceId={workspaceId}
          visitorId={visitorId}
          sessionToken="wst_test"
          sessionId="session_1"
          currentUrl="http://localhost:4000/"
        />
      </WidgetLanguageProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("En savoir plus")).toHaveLength(2);
      expect(screen.getAllByText("Fermer")).toHaveLength(2);
    });
    expect(screen.getByText("Voir la démo")).toBeVisible();
    expect(screen.getByText("Custom CTA")).toBeVisible();
    expect(screen.queryByText("Learn More")).not.toBeInTheDocument();
    expect(screen.queryByText("Dismiss")).not.toBeInTheDocument();
  });

  it("defers blocking post until the scheduler allows it", async () => {
    const onBlockingStateChange = vi.fn();

    setupEligibleMessages([
      {
        _id: "post_queued" as Id<"outboundMessages">,
        type: "post",
        name: "queued-post",
        content: {
          title: "Queued post",
          body: "Waits for active blocker to finish",
          buttons: [{ text: "Dismiss", action: "dismiss" }],
        },
        triggers: {
          type: "immediate",
        },
      },
    ]);

    const { rerender } = render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        allowBlockingPost={false}
        onBlockingStateChange={onBlockingStateChange}
      />
    );

    await waitFor(() => {
      expect(onBlockingStateChange).toHaveBeenCalledWith({
        hasPendingPost: true,
        hasActivePost: false,
        hasResolved: true,
      });
    });
    expect(screen.queryByText("Queued post")).not.toBeInTheDocument();

    rerender(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        allowBlockingPost
        onBlockingStateChange={onBlockingStateChange}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Queued post")).toBeVisible();
    });
  });

  it("defers outbound chat while allowChat is false and shows it once allowed (#479)", async () => {
    const { trackImpressionMock } = setupEligibleMessages([
      {
        _id: "chat_queued" as Id<"outboundMessages">,
        type: "chat",
        name: "queued-chat",
        content: {
          text: "Need a hand?",
        },
        triggers: {
          type: "immediate",
        },
      },
    ]);

    const { rerender } = render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        allowChat={false}
      />
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Need a hand?")).not.toBeInTheDocument();
    expect(trackImpressionMock).not.toHaveBeenCalled();

    rerender(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        allowChat
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Need a hand?")).toBeVisible();
    });
    expect(trackImpressionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: "chat_queued",
        action: "shown",
      })
    );
  });

  it("reports hasResolved=false while eligible messages are still loading", async () => {
    const onBlockingStateChange = vi.fn();
    const mockedUseQuery = useQuery as unknown as ReturnType<typeof vi.fn>;
    const mockedUseMutation = useMutation as unknown as ReturnType<typeof vi.fn>;
    mockedUseQuery.mockReturnValue(undefined);
    mockedUseMutation.mockImplementation(() => vi.fn().mockResolvedValue(undefined));

    render(
      <OutboundOverlay
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        sessionId="session_1"
        currentUrl="http://localhost:4000/"
        allowBlockingPost={false}
        onBlockingStateChange={onBlockingStateChange}
      />
    );

    await waitFor(() => {
      expect(onBlockingStateChange).toHaveBeenCalledWith({
        hasPendingPost: false,
        hasActivePost: false,
        hasResolved: false,
      });
    });
  });

  describe("inline banner", () => {
    let bannerHeight = 48;
    let resizeCallbacks: Array<() => void> = [];
    let heightSpy: ReturnType<typeof vi.spyOn>;

    function bannerMessage(style: "inline" | "floating") {
      return {
        _id: "banner_1" as Id<"outboundMessages">,
        type: "banner",
        name: "banner",
        content: { text: "Banner text", style, dismissible: true },
        triggers: { type: "immediate" },
      };
    }

    function renderOverlay() {
      return render(
        <OutboundOverlay
          workspaceId={workspaceId}
          visitorId={visitorId}
          sessionToken="wst_test"
          sessionId="session_1"
          currentUrl="http://localhost:4000/"
        />
      );
    }

    beforeEach(() => {
      bannerHeight = 48;
      resizeCallbacks = [];
      heightSpy = vi
        .spyOn(HTMLElement.prototype, "offsetHeight", "get")
        .mockImplementation(() => bannerHeight);
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            resizeCallbacks.push(callback);
          }
          observe() {}
          disconnect() {}
        }
      );
      document.body.style.cssText = "";
    });

    afterEach(() => {
      heightSpy.mockRestore();
      vi.unstubAllGlobals();
      document.body.style.cssText = "";
    });

    it("reserves the banner height on the host body, on top of its own padding", async () => {
      document.body.style.paddingTop = "10px";
      setupEligibleMessages([bannerMessage("inline")]);

      renderOverlay();

      await waitFor(() => {
        expect(document.body.style.paddingTop).toBe("58px");
      });

      bannerHeight = 72;
      resizeCallbacks.forEach((callback) => callback());
      expect(document.body.style.paddingTop).toBe("82px");
    });

    it("restores the original padding when the banner is dismissed", async () => {
      document.body.style.paddingTop = "10px";
      setupEligibleMessages([bannerMessage("inline")]);

      renderOverlay();
      await waitFor(() => {
        expect(document.body.style.paddingTop).toBe("58px");
      });

      fireEvent.click(screen.getByLabelText("Dismiss"));

      await waitFor(() => {
        expect(document.body.style.paddingTop).toBe("10px");
      });
    });

    it("removes the padding it added when the widget unmounts", async () => {
      setupEligibleMessages([bannerMessage("inline")]);

      const { unmount } = renderOverlay();
      await waitFor(() => {
        expect(document.body.style.paddingTop).toBe("48px");
      });

      unmount();

      expect(document.body.style.paddingTop).toBe("");
    });

    it("leaves the page alone for a floating banner", async () => {
      setupEligibleMessages([bannerMessage("floating")]);

      renderOverlay();

      await waitFor(() => {
        expect(screen.getByText("Banner text")).toBeVisible();
      });
      expect(document.body.style.paddingTop).toBe("");
    });
  });
});
