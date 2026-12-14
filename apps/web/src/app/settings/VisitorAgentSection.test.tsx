import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { VisitorAgentSection } from "./VisitorAgentSection";
import { useWebMutation, useWebQuery } from "@/lib/convex/hooks";

vi.mock("@/lib/convex/hooks", () => ({
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  webMutationRef: vi.fn((functionName: string) => functionName),
  webQueryRef: vi.fn((functionName: string) => functionName),
}));

const settingsFixture = {
  enabled: true,
  instructions: "Suggest the yearly plan.",
  quickActions: [{ id: "pricing", label: "Pricing", action: "message", message: "Price?" }],
  leadCaptureEnabled: true,
  bookingUrl: null,
  privacyPolicyUrl: null,
};

const sourcesFixture = [
  {
    _id: "source_1",
    url: "https://acme.example/",
    status: "ready",
    pageCount: 12,
    lastCrawledAt: Date.UTC(2026, 11, 10),
    lastError: null,
  },
];

describe("VisitorAgentSection", () => {
  const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;
  const mutations: Record<string, ReturnType<typeof vi.fn>> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    for (const name of [
      "visitorAgent:updateSettings",
      "websiteSources:add",
      "websiteSources:recrawl",
      "websiteSources:remove",
    ]) {
      mutations[name] = vi.fn().mockResolvedValue(null);
    }
    vi.mocked(useWebMutation).mockImplementation(
      ((name: string) => mutations[name]) as unknown as typeof useWebMutation
    );
    // Stable results, as Convex returns them between renders
    vi.mocked(useWebQuery).mockImplementation(((name: string) =>
      name === "visitorAgent:getSettings"
        ? settingsFixture
        : name === "websiteSources:list"
          ? sourcesFixture
          : undefined) as unknown as typeof useWebQuery);
  });

  it("shows the sources and saves the settings with a booking quick action", async () => {
    render(<VisitorAgentSection workspaceId={workspaceId} />);

    expect(screen.getByText("https://acme.example/")).toBeInTheDocument();
    expect(screen.getByText(/12 pages/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Booking link (optional)"), {
      target: { value: "https://cal.com/acme/demo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add a quick action" }));
    fireEvent.change(screen.getByLabelText("Quick action 2 label"), {
      target: { value: "Book a demo" },
    });
    fireEvent.change(screen.getByLabelText("Quick action 2 type"), {
      target: { value: "booking" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save visitor agent" }));

    await waitFor(() => expect(mutations["visitorAgent:updateSettings"]).toHaveBeenCalled());
    const saved = mutations["visitorAgent:updateSettings"].mock.calls[0][0];
    expect(saved).toMatchObject({
      workspaceId,
      enabled: true,
      instructions: "Suggest the yearly plan.",
      leadCaptureEnabled: true,
      bookingUrl: "https://cal.com/acme/demo",
      privacyPolicyUrl: null,
    });
    expect(saved.quickActions).toEqual([
      { id: "pricing", label: "Pricing", action: "message", message: "Price?" },
      expect.objectContaining({ label: "Book a demo", action: "booking" }),
    ]);
    expect(saved.quickActions[1]).not.toHaveProperty("message");
    expect(await screen.findByText("Visitor agent saved.")).toBeInTheDocument();
  });

  it("adds a website address and shows the server's refusal", async () => {
    mutations["websiteSources:add"].mockRejectedValueOnce(
      new Error("This address is already added")
    );
    render(<VisitorAgentSection workspaceId={workspaceId} />);

    fireEvent.change(screen.getByLabelText("Website and documentation"), {
      target: { value: "acme.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add$/ }));

    await waitFor(() =>
      expect(mutations["websiteSources:add"]).toHaveBeenCalledWith({
        workspaceId,
        url: "acme.example",
      })
    );
    expect(await screen.findByText(/already added/)).toBeInTheDocument();
  });

  it("shows why reading a source again or removing it failed", async () => {
    mutations["websiteSources:recrawl"].mockRejectedValueOnce(
      new Error("This address was read less than an hour ago. Try again in 40 min")
    );
    mutations["websiteSources:remove"].mockRejectedValueOnce(new Error("Network down"));
    render(<VisitorAgentSection workspaceId={workspaceId} />);

    fireEvent.click(screen.getByRole("button", { name: "Read https://acme.example/ again" }));
    expect(await screen.findByText(/read less than an hour ago/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove https://acme.example/" }));
    await waitFor(() => expect(mutations["websiteSources:remove"]).toHaveBeenCalled());
    expect(
      await screen.findByText(/Network down|Could not remove this address/)
    ).toBeInTheDocument();
  });
});
