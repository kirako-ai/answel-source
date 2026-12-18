import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import type { BillingStatus } from "./hooks/useSettingsSectionsConvex";

const { billingStatusRef, aiUsageRef, createCheckoutSessionMock, searchParamsRef } = vi.hoisted(
  () => ({
    // Never resolves: the test does not follow the redirect to Stripe
    createCheckoutSessionMock: vi.fn(() => new Promise<{ url: string }>(() => {})),
    billingStatusRef: { current: undefined as BillingStatus | undefined },
    searchParamsRef: { current: new URLSearchParams() },
    aiUsageRef: {
      current: undefined as
        | {
            periodStart: number;
            periodEnd: number;
            responses: number;
            included: number;
            overage: number;
            packCredits: number;
            packCreditsExpireAt: number | null;
            available: number | null;
            quotaReached: boolean;
          }
        | undefined,
    },
  })
);

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParamsRef.current,
}));

vi.mock("./hooks/useSettingsSectionsConvex", () => ({
  useBillingSettingsSectionConvex: () => ({
    aiUsage: aiUsageRef.current,
    billingStatus: billingStatusRef.current,
    createCheckoutSession: createCheckoutSessionMock,
    createPortalSession: vi.fn(),
  }),
}));

import { BillingSettingsSection } from "./BillingSettingsSection";

const WORKSPACE_ID = "workspace_1" as Id<"workspaces">;

function makeBilling(overrides: Partial<BillingStatus> = {}): BillingStatus {
  return {
    status: "active",
    access: "full",
    enforced: true,
    configured: true,
    canManage: true,
    trialEndsAt: null,
    billingInterval: "month",
    currency: "eur",
    currentPeriodEnd: Date.UTC(2026, 11, 28, 12, 0, 0),
    subscriptionTrialing: false,
    cancelAtPeriodEnd: false,
    hasBillingAccount: true,
    readOnlySince: null,
    dataDeletionAt: null,
    euroBillingCountries: ["FR", "DE"],
    seats: {
      members: 4,
      pendingInvitations: 0,
      included: 3,
      paid: 1,
    },
    founder: {
      current: true,
      atCheckout: false,
      endsAt: Date.UTC(2027, 0, 1, 0, 0, 0),
    },
    ...overrides,
  };
}

describe("BillingSettingsSection", () => {
  beforeEach(() => {
    searchParamsRef.current = new URLSearchParams();
    billingStatusRef.current = makeBilling();
    aiUsageRef.current = {
      periodStart: Date.UTC(2026, 11, 1, 0, 0, 0),
      periodEnd: Date.UTC(2027, 0, 1, 0, 0, 0),
      responses: 0,
      included: 500,
      overage: 0,
      packCredits: 1000,
      packCreditsExpireAt: Date.UTC(2027, 11, 15, 0, 0, 0),
      available: 1500,
      quotaReached: false,
    };
  });

  it("formats renewal dates in English (en-US) regardless of browser locale", () => {
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    expect(screen.getByText(/Renews on December 28, 2026\./)).toBeInTheDocument();
  });

  it("shows AI pack balance on the AI replies card when packs are credited", () => {
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    expect(screen.getByText("0 / 500 this month")).toBeInTheDocument();
    expect(screen.getByText("+ 1,000 from packs")).toBeInTheDocument();
  });

  it("hides AI pack balance when no pack credits remain", () => {
    aiUsageRef.current = { ...aiUsageRef.current!, packCredits: 0, available: 500 };
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    expect(screen.getByText("0 / 500 this month")).toBeInTheDocument();
    expect(screen.queryByText(/from packs/i)).not.toBeInTheDocument();
  });

  it("keeps the regular primary accent color on the Seats meter even with paid seats", () => {
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    const seatsMeter = screen.getByRole("meter", { name: "Seats" });
    const seatsBar = seatsMeter.firstElementChild;
    expect(seatsBar?.className).toContain("bg-primary");
    expect(seatsBar?.className).not.toContain("bg-status-snoozed");
  });

  it("uses warning color on the AI replies meter only when quota is reached", () => {
    const { rerender } = render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);
    const aiBarOk = screen.getByRole("meter", { name: "AI replies" }).firstElementChild;
    expect(aiBarOk?.className).toContain("bg-primary");

    aiUsageRef.current = {
      ...aiUsageRef.current!,
      responses: 500,
      packCredits: 0,
      available: 0,
      quotaReached: true,
    };
    rerender(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);
    const aiBarExhausted = screen.getByRole("meter", { name: "AI replies" }).firstElementChild;
    expect(aiBarExhausted?.className).toContain("bg-status-snoozed");
  });

  it("places Seats and AI replies side by side above a full-width Plan card", () => {
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    const overview = screen.getByTestId("billing-usage-overview");
    expect(overview.className).toContain("sm:grid-cols-2");
    expect(overview.children[2]?.className).toContain("sm:col-span-2");
  });

  it("opens Checkout with the promotion code option only when the box is checked", () => {
    billingStatusRef.current = makeBilling({
      status: "trialing",
      trialEndsAt: Date.now() + 10 * 24 * 60 * 60 * 1000,
      hasBillingAccount: false,
      founder: { current: false, atCheckout: true, endsAt: Date.UTC(2027, 0, 1, 0, 0, 0) },
    });
    createCheckoutSessionMock.mockClear();
    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    expect(screen.queryByText(/Enter it on the payment page/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("billing-promotion-code"));
    expect(screen.getByText(/Enter it on the payment page/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Billing country"), { target: { value: "FR" } });
    fireEvent.click(screen.getByRole("button", { name: "Subscribe monthly" }));
    expect(createCheckoutSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WORKSPACE_ID,
        interval: "month",
        billingCountry: "FR",
        withPromotionCode: true,
      })
    );
  });

  it("keeps the checkout confirmation banner until the subscription is active", () => {
    searchParamsRef.current = new URLSearchParams("checkout=success");
    // The free trial is "trialing" before the Stripe webhook confirms the subscription.
    billingStatusRef.current = makeBilling({ status: "trialing" });

    const { rerender } = render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);
    expect(screen.getByText(/Your payment is being confirmed/)).toBeInTheDocument();

    billingStatusRef.current = makeBilling({ status: "active" });
    rerender(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);
    expect(screen.queryByText(/Your payment is being confirmed/)).not.toBeInTheDocument();
  });

  it("links to Terms of Service, DPA, and Privacy Policy on Settings > Billing", () => {
    billingStatusRef.current = makeBilling({
      status: "trialing",
      trialEndsAt: Date.now() + 10 * 24 * 60 * 60 * 1000,
      hasBillingAccount: false,
    });

    render(<BillingSettingsSection workspaceId={WORKSPACE_ID} />);

    const termsLink = screen.getByRole("link", { name: "Terms of Service" });
    expect(termsLink).toHaveAttribute("href", "https://answel.com/terms");
    expect(termsLink).toHaveAttribute("target", "_blank");
    expect(termsLink).toHaveAttribute("rel", "noopener noreferrer");

    const dpaLink = screen.getByRole("link", { name: "Data Processing Agreement (DPA)" });
    expect(dpaLink).toHaveAttribute("href", "https://answel.com/dpa");
    expect(dpaLink).toHaveAttribute("target", "_blank");
    expect(dpaLink).toHaveAttribute("rel", "noopener noreferrer");

    const privacyLink = screen.getByRole("link", { name: "Privacy Policy" });
    expect(privacyLink).toHaveAttribute("href", "https://answel.com/privacy");
    expect(privacyLink).toHaveAttribute("target", "_blank");
    expect(privacyLink).toHaveAttribute("rel", "noopener noreferrer");
  });
});
