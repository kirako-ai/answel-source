import { describe, expect, it } from "vitest";
import type { BillingStatus } from "./hooks/useSettingsSectionsConvex";
import { paidSeatWarning } from "./useTeamMembersSettings";

function billing(overrides: Partial<BillingStatus>): BillingStatus {
  return {
    status: "active",
    access: "full",
    enforced: true,
    configured: true,
    canManage: true,
    trialEndsAt: null,
    billingInterval: "month",
    currency: "eur",
    currentPeriodEnd: null,
    subscriptionTrialing: false,
    cancelAtPeriodEnd: false,
    hasBillingAccount: true,
    readOnlySince: null,
    dataDeletionAt: null,
    euroBillingCountries: [],
    seats: { members: 2, pendingInvitations: 0, included: 3, paid: 0 },
    founder: { current: false, atCheckout: false, endsAt: null },
    ...overrides,
  };
}

describe("paidSeatWarning", () => {
  it("stays silent while an included seat is free", () => {
    expect(paidSeatWarning(billing({}))).toBeNull();
    expect(paidSeatWarning(undefined)).toBeNull();
  });

  it("warns before the 4th seat, counting pending invitations", () => {
    const warning = paidSeatWarning(
      billing({ seats: { members: 2, pendingInvitations: 1, included: 3, paid: 0 } })
    );
    expect(warning).toContain("9 € per month");
    expect(warning).toContain("prorated");
  });

  it("announces no charge before the end of a subscription's trial", () => {
    const warning = paidSeatWarning(
      billing({
        subscriptionTrialing: true,
        currentPeriodEnd: Date.UTC(2026, 11, 23, 12),
        seats: { members: 3, pendingInvitations: 0, included: 3, paid: 0 },
      })
    );
    expect(warning).toContain("nothing is charged now");
    expect(warning).toContain("first payment on December 23, 2026");
    expect(warning).not.toContain("prorated");
  });

  it("explains the seat is billed at subscription during the trial", () => {
    const warning = paidSeatWarning(
      billing({
        status: "trialing",
        currency: null,
        seats: { members: 3, pendingInvitations: 0, included: 3, paid: 0 },
      })
    );
    expect(warning).toContain("When you subscribe");
  });

  it("does not warn where billing is not enforced", () => {
    expect(
      paidSeatWarning(
        billing({ enforced: false, seats: { members: 5, pendingInvitations: 0, included: 3, paid: 2 } })
      )
    ).toBeNull();
  });
});
