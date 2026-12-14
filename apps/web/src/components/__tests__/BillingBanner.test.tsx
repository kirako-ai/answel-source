import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import type { BillingBannerStatus } from "../hooks/useBillingBannerConvex";

const billingRef: { current: BillingBannerStatus | undefined } = { current: undefined };

vi.mock("../hooks/useBillingBannerConvex", () => ({
  useBillingBannerConvex: () => billingRef.current,
}));

import { BILLING_SETTINGS_HREF, BillingBanner, getBillingBannerContent } from "../BillingBanner";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 12);
const WORKSPACE_ID = "workspace_1" as Id<"workspaces">;

function status(overrides: Partial<BillingBannerStatus>): BillingBannerStatus {
  return {
    status: "active",
    access: "full",
    enforced: true,
    readOnlySince: null,
    dataDeletionAt: null,
    ...overrides,
  };
}

function readOnly(statusValue: BillingBannerStatus["status"]): BillingBannerStatus {
  const readOnlySince = NOW - DAY_MS;
  return status({
    status: statusValue,
    access: "read_only",
    readOnlySince,
    dataDeletionAt: readOnlySince + 90 * DAY_MS,
  });
}

function formatted(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

describe("getBillingBannerContent", () => {
  it("shows nothing while loading, when billing is not enforced, or with full access", () => {
    expect(getBillingBannerContent(undefined, NOW)).toBeNull();
    expect(getBillingBannerContent({ ...readOnly("canceled"), enforced: false }, NOW)).toBeNull();
    expect(getBillingBannerContent(status({ status: "active" }), NOW)).toBeNull();
    expect(
      getBillingBannerContent(status({ status: "trialing", readOnlySince: null }), NOW)
    ).toBeNull();
  });

  it("explains an ended trial with the deletion date", () => {
    for (const value of ["trialing", "trial_expired"] as const) {
      const billing = readOnly(value);
      const content = getBillingBannerContent(billing, NOW);
      expect(content?.kind).toBe("trial_ended");
      expect(content?.message).toContain("free trial has ended");
      expect(content?.message).toContain(formatted(billing.dataDeletionAt!));
      expect(content?.linkLabel).toBe("Subscribe");
    }
  });

  it("explains a failed payment once the workspace is read-only", () => {
    const billing = readOnly("past_due");
    const content = getBillingBannerContent(billing, NOW);
    expect(content?.kind).toBe("payment_failed");
    expect(content?.message).toContain("last payment failed");
    expect(content?.message).toContain("read-only");
    expect(content?.message).toContain(formatted(billing.dataDeletionAt!));
    expect(content?.linkLabel).toBe("Update payment method");
  });

  it("explains an ended subscription", () => {
    const content = getBillingBannerContent(readOnly("canceled"), NOW);
    expect(content?.kind).toBe("subscription_ended");
    expect(content?.message).toContain("subscription has ended");
  });

  it("reminds during the 7-day retry period after a failed payment", () => {
    const readOnlySince = NOW + 5 * DAY_MS;
    const content = getBillingBannerContent(
      status({ status: "past_due", access: "full", readOnlySince }),
      NOW
    );
    expect(content?.kind).toBe("payment_retrying");
    expect(content?.message).toContain(formatted(readOnlySince));
    expect(content?.message).not.toContain("deleted");
  });

  it("disappears once the workspace pays", () => {
    expect(
      getBillingBannerContent(status({ status: "active", access: "full" }), NOW)
    ).toBeNull();
  });

  it("reminds trialing admins about the Founder price deadline while open", () => {
    const endsAt = Date.UTC(2027, 0, 1, 0, 0, 0);
    const content = getBillingBannerContent(
      status({
        status: "trialing",
        access: "full",
        canManage: true,
        founder: { current: false, atCheckout: true, endsAt },
      }),
      NOW
    );
    expect(content?.kind).toBe("trial_founder_promo");
    expect(content?.message).toContain("December 31, 2026");
    expect(content?.message).toContain("$0 charged until your free trial ends");
    expect(content?.linkLabel).toBe("Lock Founder price");

    // Hidden for non-admins or after deadline
    expect(
      getBillingBannerContent(
        status({
          status: "trialing",
          access: "full",
          canManage: false,
          founder: { current: false, atCheckout: true, endsAt },
        }),
        NOW
      )
    ).toBeNull();
    expect(
      getBillingBannerContent(
        status({
          status: "trialing",
          access: "full",
          canManage: true,
          founder: { current: false, atCheckout: true, endsAt },
        }),
        endsAt
      )
    ).toBeNull();
  });
});

describe("BillingBanner", () => {
  beforeEach(() => {
    billingRef.current = undefined;
  });

  it("renders the Founder price promo banner for trialing admins", () => {
    billingRef.current = status({
      status: "trialing",
      access: "full",
      canManage: true,
      founder: { current: false, atCheckout: true, endsAt: Date.now() + 10 * DAY_MS },
    });
    render(<BillingBanner workspaceId={WORKSPACE_ID} />);

    const banner = screen.getByTestId("billing-banner");
    expect(banner).toHaveAttribute("role", "status");
    expect(banner).toHaveAttribute("data-kind", "trial_founder_promo");
    expect(screen.getByRole("link", { name: "Lock Founder price" })).toHaveAttribute(
      "href",
      BILLING_SETTINGS_HREF
    );
  });

  it("renders the read-only banner with a link to billing settings", () => {
    billingRef.current = readOnly("past_due");
    render(<BillingBanner workspaceId={WORKSPACE_ID} />);

    const banner = screen.getByTestId("billing-banner");
    expect(banner).toHaveAttribute("role", "alert");
    expect(banner).toHaveAttribute("data-kind", "payment_failed");
    expect(screen.getByRole("link", { name: "Update payment method" })).toHaveAttribute(
      "href",
      BILLING_SETTINGS_HREF
    );
  });

  it("renders the retry reminder as a status", () => {
    billingRef.current = status({
      status: "past_due",
      access: "full",
      readOnlySince: Date.now() + 3 * DAY_MS,
    });
    render(<BillingBanner workspaceId={WORKSPACE_ID} />);

    const banner = screen.getByTestId("billing-banner");
    expect(banner).toHaveAttribute("role", "status");
    expect(banner).toHaveAttribute("data-kind", "payment_retrying");
  });

  it("goes away when the billing status becomes active", () => {
    billingRef.current = readOnly("trial_expired");
    const { rerender } = render(<BillingBanner workspaceId={WORKSPACE_ID} />);
    expect(screen.getByTestId("billing-banner")).toBeInTheDocument();

    billingRef.current = status({ status: "active", access: "full" });
    rerender(<BillingBanner workspaceId={WORKSPACE_ID} />);
    expect(screen.queryByTestId("billing-banner")).not.toBeInTheDocument();
  });
});
