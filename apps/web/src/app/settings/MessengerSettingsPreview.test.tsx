import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { useBackend } from "@/contexts/BackendContext";
import {
  MessengerSettingsPreview,
  WIDGET_SCRIPT_URL,
  buildPreviewDocument,
} from "./MessengerSettingsPreview";
import { createMessengerSettingsFormState } from "./messengerSettingsForm";

vi.mock("@/contexts/BackendContext", () => ({
  useBackend: vi.fn(),
}));

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Id<"workspaces">;
const convexUrl = "https://example.convex.cloud";

function mockBackend(url: string | null, isLoading = false) {
  vi.mocked(useBackend).mockReturnValue({ activeBackend: null, convexUrl: url, isLoading });
}

/** Loads the iframe with a widget API in it (none: the bundle did not load). */
function loadFrame(widgetApi?: Record<string, unknown>) {
  const frame = screen.getByTestId("messenger-preview-frame");
  Object.defineProperty(frame, "contentWindow", {
    configurable: true,
    value: { AnswelWidget: widgetApi },
  });
  fireEvent.load(frame);
}

describe("MessengerSettingsPreview (#517)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockBackend(convexUrl);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("loads the widget bundle in an isolated document", () => {
    render(
      <MessengerSettingsPreview
        formState={createMessengerSettingsFormState()}
        workspaceId={workspaceId}
      />
    );

    const frame = screen.getByTestId("messenger-preview-frame");
    expect(frame.getAttribute("srcdoc")).toContain(`<script src="${WIDGET_SCRIPT_URL}">`);
    expect(buildPreviewDocument('https://x.test/w.js?a=1&b="2"')).toContain(
      'src="https://x.test/w.js?a=1&amp;b=&quot;2&quot;"'
    );
  });

  it("starts the widget in preview mode and sends each edit", () => {
    const init = vi.fn();
    const updatePreviewSettings = vi.fn();
    const formState = { ...createMessengerSettingsFormState(), primaryColor: "#ff5500" };
    const { rerender } = render(
      <MessengerSettingsPreview formState={formState} workspaceId={workspaceId} />
    );

    loadFrame({ init, updatePreviewSettings });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0][0]).toMatchObject({
      convexUrl,
      workspaceId,
      previewSettings: { primaryColor: "#ff5500" },
    });

    rerender(
      <MessengerSettingsPreview
        formState={{ ...formState, primaryColor: "#00aa55", launcherPosition: "left" }}
        workspaceId={workspaceId}
      />
    );
    expect(updatePreviewSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ primaryColor: "#00aa55", launcherPosition: "left" })
    );
    expect(init).toHaveBeenCalledTimes(1);
  });

  it("waits for the widget runtime behind the CDN loader", () => {
    const loaderQueue = { init: vi.fn(), q: [] };
    render(
      <MessengerSettingsPreview
        formState={createMessengerSettingsFormState()}
        workspaceId={workspaceId}
      />
    );

    loadFrame(loaderQueue);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(loaderQueue.init).not.toHaveBeenCalled();
    expect(screen.getByTestId("messenger-preview-loading")).toBeInTheDocument();
  });

  it("falls back to a message when the widget does not load", () => {
    render(
      <MessengerSettingsPreview
        formState={createMessengerSettingsFormState()}
        workspaceId={workspaceId}
      />
    );

    loadFrame(undefined);
    act(() => {
      vi.advanceTimersByTime(16_000);
    });

    expect(screen.getByTestId("messenger-preview-unavailable")).toHaveTextContent(
      "Preview unavailable"
    );
    expect(screen.getByRole("link", { name: /live widget preview/i })).toHaveAttribute(
      "href",
      "/widget-preview"
    );
  });

  it("falls back to a message without a backend", () => {
    mockBackend(null);
    render(
      <MessengerSettingsPreview
        formState={createMessengerSettingsFormState()}
        workspaceId={workspaceId}
      />
    );

    expect(screen.getByTestId("messenger-preview-unavailable")).toBeInTheDocument();
  });
});
