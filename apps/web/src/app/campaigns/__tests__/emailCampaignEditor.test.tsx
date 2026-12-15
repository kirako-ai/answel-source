import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";
import type { EmailCampaignSendPreview } from "../hooks/useEmailCampaignEditorConvex";

const { hookState, pushMock, sendCampaignMock, updateCampaignMock } = vi.hoisted(() => ({
  hookState: {
    campaign: null as Record<string, unknown> | null,
    emailSettings: {
      sender: { fromName: "Acme", fromEmail: "hello@acme.test", verified: true },
    } as { sender: { fromName: string; fromEmail: string; verified: boolean } | null },
    sendPreview: undefined as EmailCampaignSendPreview | undefined,
    stats: undefined as Record<string, unknown> | undefined,
  },
  pushMock: vi.fn(),
  sendCampaignMock: vi.fn(),
  updateCampaignMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "campaign_1" }),
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1", name: "Acme" } }),
}));

vi.mock("@/components/hooks/useAudienceRuleBuilderConvex", () => ({
  useAudienceRuleBuilderConvex: () => ({
    preview: undefined,
    segments: [{ _id: "segment_1", name: "Pro Customers" }],
  }),
}));

vi.mock("../hooks/useEmailCampaignEditorConvex", () => ({
  useEmailCampaignEditorConvex: () => ({
    campaign: hookState.campaign,
    eventNames: ["signed_up"],
    sendCampaign: sendCampaignMock,
    pauseCampaign: vi.fn(),
    resumeCampaign: vi.fn(),
    emailSettings: hookState.emailSettings,
    sendPreview: hookState.sendPreview,
    stats: hookState.stats,
    updateCampaign: updateCampaignMock,
  }),
}));

import EmailCampaignPage from "../email/[id]/page";

describe("EmailCampaignEditor (#402)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookState.campaign = {
      _id: "campaign_1",
      name: "Campagne FR",
      subject: "Bonjour {{user.name}}, nos nouveautés",
      previewText: "Découvrez les nouveautés",
      content: "<p>Bonjour {{user.name|ami}}, merci pour votre confiance.</p>",
      status: "draft",
      targeting: null,
    };
    hookState.sendPreview = {
      recipientCount: 42,
      truncated: false,
      sender: { fromName: "Acme", fromEmail: "hello@acme.test", verified: true },
      credits: {
        remaining: 500,
        included: 500,
        used: 0,
        packCredits: 0,
        cap: 100_000,
      },
    };
    hookState.stats = undefined;
    updateCampaignMock.mockResolvedValue("campaign_1");
    sendCampaignMock.mockResolvedValue({ recipientCount: 42, preparing: false });
  });

  it("documents the variable fallback syntax and previews the footer in the detected campaign language", () => {
    render(<EmailCampaignPage />);

    expect(screen.getByText("{{user.name|there}}")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /preview/i }));
    expect(screen.getByText(/Vous avez reçu cet e-mail de Acme\./)).toBeTruthy();
    expect(screen.getByText("Se désinscrire")).toBeTruthy();
  });

  it("shows recipient count, sender and e-mail credits in the send confirmation dialog", async () => {
    render(<EmailCampaignPage />);

    fireEvent.click(screen.getByRole("button", { name: /send campaign/i }));

    expect(screen.getByTestId("send-confirm-recipients").textContent).toContain("42 recipients");
    expect(screen.getByTestId("send-confirm-sender").textContent).toContain(
      "Acme <hello@acme.test>"
    );
    expect(screen.getByTestId("send-confirm-credits").textContent).toContain("42 credits used");
    expect(screen.getByText(/458 of 500 available credits remaining after send/)).toBeTruthy();

    const sendButtons = screen.getAllByRole("button", { name: /send campaign/i });
    fireEvent.click(sendButtons[sendButtons.length - 1]);

    await waitFor(() => {
      expect(updateCampaignMock).toHaveBeenCalledTimes(1);
      expect(sendCampaignMock).toHaveBeenCalledWith({ id: "campaign_1" });
      expect(pushMock).toHaveBeenCalledWith("/campaigns");
    });
  });

  it("shows the audience rule read-only on a sent campaign instead of a disabled toggle", () => {
    const targeting: AudienceRule = {
      type: "group",
      operator: "and",
      conditions: [
        {
          type: "condition",
          property: { source: "custom", key: "plan" },
          operator: "equals",
          value: "pro",
        },
      ],
    };
    hookState.campaign = {
      _id: "campaign_1",
      name: "Sent Launch",
      subject: "Hello",
      content: "<p>Hello world</p>",
      status: "sent",
      targeting,
    };

    render(<EmailCampaignPage />);

    expect(screen.queryByText("Enable audience targeting")).toBeNull();
    const readonlyBlock = screen.getByTestId("audience-targeting-readonly");
    expect(readonlyBlock.textContent).toContain('Custom attribute "plan" equals "pro"');
  });
});
