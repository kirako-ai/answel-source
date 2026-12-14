import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import {
  useWebAction,
  useWebMutation,
  useWebPaginatedQuery,
  useWebQuery,
} from "@/lib/convex/hooks";
import { WebhooksSection } from "./WebhooksSection";
import type {
  WebhookDelivery,
  WebhookEndpoint,
  WebhookSettings,
} from "./hooks/useWebhooksConvex";

vi.mock("@/lib/convex/hooks", () => ({
  useWebAction: vi.fn(),
  useWebMutation: vi.fn(),
  useWebQuery: vi.fn(),
  useWebPaginatedQuery: vi.fn(),
  webActionRef: (functionName: string) => functionName,
  webMutationRef: (functionName: string) => functionName,
  webQueryRef: (functionName: string) => functionName,
}));

const workspaceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as unknown as Id<"workspaces">;

const endpoint: WebhookEndpoint = {
  object: "webhook_endpoint",
  id: "endpoint_1",
  url: "https://hooks.example.com/answel",
  description: "CRM",
  events: ["*"],
  status: "disabled",
  disabledReason: "failing",
  disabledAt: "2026-12-13T10:00:00.000Z",
  failingSince: null,
  previousSecretExpiresAt: null,
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
};

const settings: WebhookSettings = {
  endpoints: [endpoint],
  eventTypes: [
    { type: "message.received", description: "A contact writes in a conversation." },
    { type: "ticket.created", description: "A ticket is created." },
  ],
};

describe("webhooks settings", () => {
  const create = vi.fn();

  beforeEach(() => {
    create.mockReset();
    vi.mocked(useWebAction).mockReturnValue(create);
    vi.mocked(useWebMutation).mockReturnValue(vi.fn());
    vi.mocked(useWebPaginatedQuery).mockReturnValue({
      results: [],
      status: "Exhausted",
      isLoading: false,
      loadMore: vi.fn(),
    });
  });

  it("tells a member without the permission", () => {
    vi.mocked(useWebQuery).mockReturnValue(null);
    render(<WebhooksSection workspaceId={workspaceId} />);
    expect(screen.getByTestId("webhooks-denied")).toBeTruthy();
  });

  it("lists an endpoint disabled after failures", () => {
    vi.mocked(useWebQuery).mockReturnValue(settings);
    render(<WebhooksSection workspaceId={workspaceId} />);
    expect(screen.getByText(endpoint.url)).toBeTruthy();
    expect(screen.getByText(/All events · Disabled after 3 days of failed deliveries/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enable" })).toBeTruthy();
  });

  it("subscribes to the selected events and shows the secret once", async () => {
    vi.mocked(useWebQuery).mockReturnValue({ ...settings, endpoints: [] });
    create.mockResolvedValue({
      endpoint: { ...endpoint, status: "enabled", disabledReason: null },
      secret: "whsec_secret",
    });
    render(<WebhooksSection workspaceId={workspaceId} />);

    fireEvent.change(screen.getByLabelText("Endpoint URL"), {
      target: { value: " https://hooks.example.com/answel " },
    });
    fireEvent.click(screen.getByLabelText("Selected events"));
    const add = screen.getByRole("button", { name: "Add endpoint" }) as HTMLButtonElement;
    // No event chosen yet
    expect(add.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /ticket\.created/ }));
    fireEvent.click(add);

    await waitFor(() => expect(screen.getByTestId("new-webhook-secret").textContent).toBe("whsec_secret"));
    expect(create).toHaveBeenCalledWith({
      workspaceId,
      url: "https://hooks.example.com/answel",
      events: ["ticket.created"],
    });
  });

  it("offers Resend on a delivery stuck for 10 minutes, not on one still being attempted", () => {
    vi.mocked(useWebQuery).mockReturnValue(settings);
    const now = Date.now();
    const delivery = (id: string, nextAttemptAt: number): WebhookDelivery => ({
      object: "webhook_delivery",
      id,
      endpointId: endpoint.id,
      eventId: `event_${id}`,
      eventType: id === "stuck" ? "conversation.created" : "contact.deleted",
      status: "pending",
      attempts: [],
      nextAttemptAt: new Date(nextAttemptAt).toISOString(),
      canceledReason: null,
      manual: false,
      createdAt: new Date(now - 3_600_000).toISOString(),
      updatedAt: new Date(now - 3_600_000).toISOString(),
    });
    vi.mocked(useWebPaginatedQuery).mockReturnValue({
      results: [delivery("stuck", now - 11 * 60_000), delivery("waiting", now - 60_000)],
      status: "Exhausted",
      isLoading: false,
      loadMore: vi.fn(),
    });
    render(<WebhooksSection workspaceId={workspaceId} />);
    fireEvent.click(screen.getByRole("button", { name: "Delivery log" }));
    expect(screen.getAllByRole("button", { name: "Resend" })).toHaveLength(1);
    const row = screen.getByText("conversation.created").closest("li")!;
    expect(row.textContent).toContain("Resend");
  });
});
