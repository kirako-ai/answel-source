import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

import { FOUNDER_CHECKOUT_HREF, FounderOffer } from "../FounderOffer";
import { notifyConversationReplied } from "../offer";

const DAY_MS = 24 * 60 * 60 * 1000;
const ENDS_AT = Date.UTC(2027, 0, 1);
const NOW = new Date(2026, 11, 15, 12).getTime();
const KEY = "answel:founder-offer:test";

function renderOffer(trialEndsAt: number | null = NOW + 7 * DAY_MS) {
  return render(
    <FounderOffer endsAt={ENDS_AT} currency="$" trialEndsAt={trialEndsAt} storageKey={KEY} />
  );
}

describe("FounderOffer", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    window.localStorage.clear();
    push.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the banner with the real time left and the $29 from Jan 1 wording", () => {
    renderOffer();
    const banner = screen.getByTestId("founder-banner");
    expect(banner).toHaveTextContent("16d");
    expect(banner).toHaveTextContent("Lock $19/mo");
    expect(banner).toHaveTextContent("$29 on Jan 1");
  });

  it("opens the screen on the first visit of the day, once", () => {
    const { unmount } = renderOffer();
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("founder-modal")).toHaveTextContent("$29/mo from Jan 1");
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
    unmount();

    // Same day: no second screen
    renderOffer();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
  });

  it("waits while the member is typing", () => {
    const input = document.createElement("textarea");
    document.body.appendChild(input);
    input.value = "Hello, thanks for";
    input.focus();
    renderOffer();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
    input.value = "";
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByTestId("founder-modal")).toBeInTheDocument();
    input.remove();
  });

  it("opens after a conversation is answered on the first day of the trial", () => {
    renderOffer(NOW + 14 * DAY_MS);
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
    act(() => notifyConversationReplied());
    expect(screen.getByTestId("founder-modal")).toHaveTextContent("You just answered a conversation");
  });

  it("opens the subscription flow from the screen", () => {
    renderOffer();
    act(() => vi.advanceTimersByTime(2000));
    fireEvent.click(screen.getByRole("button", { name: "Lock $19/mo, add my card" }));
    expect(push).toHaveBeenCalledWith(FOUNDER_CHECKOUT_HREF);
  });

  it("disappears when the deadline is reached", () => {
    vi.setSystemTime(ENDS_AT - 1500);
    renderOffer();
    expect(screen.getByTestId("founder-banner")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("founder-banner")).not.toBeInTheDocument();
    expect(screen.queryByTestId("founder-modal")).not.toBeInTheDocument();
  });
});
