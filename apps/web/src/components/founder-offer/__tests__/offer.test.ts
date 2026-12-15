import { describe, expect, it } from "vitest";
import type { BillingBannerStatus } from "../../hooks/useBillingBannerConvex";
import {
  canShowReplyMoment,
  EMPTY_PROMPT_STATE,
  getFounderOfferEndsAt,
  localDay,
  markShown,
  pickOpeningMoment,
  remainingUntil,
} from "../offer";

const DAY_MS = 24 * 60 * 60 * 1000;
const ENDS_AT = Date.UTC(2027, 0, 1);
const NOW = new Date(2026, 11, 15, 12).getTime();

function trialAdmin(overrides: Partial<BillingBannerStatus> = {}): BillingBannerStatus {
  return {
    status: "trialing",
    access: "full",
    enforced: true,
    canManage: true,
    readOnlySince: null,
    dataDeletionAt: null,
    trialEndsAt: NOW + 7 * DAY_MS,
    founder: { current: false, atCheckout: true, endsAt: ENDS_AT },
    ...overrides,
  };
}

describe("getFounderOfferEndsAt", () => {
  it("shows to owners and admins of a workspace in trial while the offer is open", () => {
    expect(getFounderOfferEndsAt(trialAdmin(), NOW)).toBe(ENDS_AT);
    // A workspace without a subscription row yet
    expect(getFounderOfferEndsAt(trialAdmin({ status: "none" }), NOW)).toBe(ENDS_AT);
  });

  it("hides from agents (no billing permission)", () => {
    expect(getFounderOfferEndsAt(trialAdmin({ canManage: false }), NOW)).toBeNull();
    expect(getFounderOfferEndsAt(trialAdmin({ canManage: undefined }), NOW)).toBeNull();
  });

  it("hides once the workspace has subscribed, at the founder price or not", () => {
    expect(
      getFounderOfferEndsAt(
        trialAdmin({
          status: "active",
          founder: { current: true, atCheckout: false, endsAt: ENDS_AT },
        }),
        NOW
      )
    ).toBeNull();
    expect(
      getFounderOfferEndsAt(
        trialAdmin({ founder: { current: true, atCheckout: true, endsAt: ENDS_AT } }),
        NOW
      )
    ).toBeNull();
    expect(getFounderOfferEndsAt(trialAdmin({ status: "active" }), NOW)).toBeNull();
    expect(getFounderOfferEndsAt(trialAdmin({ status: "past_due" }), NOW)).toBeNull();
  });

  it("disappears at the deadline", () => {
    expect(getFounderOfferEndsAt(trialAdmin(), ENDS_AT - 1)).toBe(ENDS_AT);
    expect(getFounderOfferEndsAt(trialAdmin(), ENDS_AT)).toBeNull();
    expect(getFounderOfferEndsAt(trialAdmin(), ENDS_AT + DAY_MS)).toBeNull();
  });

  it("hides when billing is off, read-only, loading, or the next checkout would not get it", () => {
    expect(getFounderOfferEndsAt(undefined, NOW)).toBeNull();
    expect(getFounderOfferEndsAt(trialAdmin({ enforced: false }), NOW)).toBeNull();
    expect(
      getFounderOfferEndsAt(trialAdmin({ access: "read_only", status: "trial_expired" }), NOW)
    ).toBeNull();
    expect(
      getFounderOfferEndsAt(
        trialAdmin({ founder: { current: false, atCheckout: false, endsAt: ENDS_AT } }),
        NOW
      )
    ).toBeNull();
    expect(
      getFounderOfferEndsAt(
        trialAdmin({ founder: { current: false, atCheckout: true, endsAt: null } }),
        NOW
      )
    ).toBeNull();
  });
});

describe("remainingUntil", () => {
  it("counts down to the deadline and stops at zero", () => {
    expect(remainingUntil(ENDS_AT, ENDS_AT - (2 * DAY_MS + 3_600_000 + 61_000))).toEqual({
      done: false,
      days: 2,
      hours: 1,
      minutes: 1,
      seconds: 1,
    });
    expect(remainingUntil(ENDS_AT, ENDS_AT + 5000)).toEqual({
      done: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });
  });
});

describe("key moments", () => {
  const trialEndsAt = NOW + 7 * DAY_MS;

  it("opens on the first visit of the day, at most once a day", () => {
    expect(pickOpeningMoment(EMPTY_PROMPT_STATE, NOW, trialEndsAt)).toBe("daily");
    const shown = markShown(EMPTY_PROMPT_STATE, "daily", NOW);
    expect(pickOpeningMoment(shown, NOW + 3_600_000, trialEndsAt)).toBeNull();
    expect(pickOpeningMoment(shown, NOW + DAY_MS, trialEndsAt)).toBe("daily");
  });

  it("stays quiet on the first day of the trial", () => {
    const firstDayEnd = NOW + 14 * DAY_MS;
    expect(pickOpeningMoment(EMPTY_PROMPT_STATE, NOW, firstDayEnd)).toBeNull();
    expect(pickOpeningMoment(EMPTY_PROMPT_STATE, NOW + DAY_MS, firstDayEnd)).toBe("daily");
  });

  it("shows the 3-days-left screen once, in place of the daily one", () => {
    const soon = NOW + 3 * DAY_MS - 60_000;
    expect(pickOpeningMoment(EMPTY_PROMPT_STATE, NOW, soon)).toBe("trial_3_days");
    const shown = markShown(EMPTY_PROMPT_STATE, "trial_3_days", NOW);
    expect(pickOpeningMoment(shown, NOW + DAY_MS, soon)).toBe("daily");
    // Not after the trial has ended
    expect(pickOpeningMoment(EMPTY_PROMPT_STATE, soon + 1, soon)).toBe("daily");
  });

  it("opens on a conversation answered once, and not on a day the screen already showed", () => {
    expect(canShowReplyMoment(EMPTY_PROMPT_STATE, NOW)).toBe(true);
    const dailyShown = markShown(EMPTY_PROMPT_STATE, "daily", NOW);
    expect(canShowReplyMoment(dailyShown, NOW)).toBe(false);
    expect(canShowReplyMoment(dailyShown, NOW + DAY_MS)).toBe(true);
    const replyShown = markShown(EMPTY_PROMPT_STATE, "first_reply", NOW);
    expect(canShowReplyMoment(replyShown, NOW + DAY_MS)).toBe(false);
  });

  it("records the day in local time", () => {
    expect(localDay(new Date(2026, 11, 31, 23, 59).getTime())).toBe("2026-12-31");
  });
});
