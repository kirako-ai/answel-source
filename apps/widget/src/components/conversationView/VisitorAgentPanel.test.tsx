import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LEAD_MESSAGE_SENDER_ID,
  VisitorAgentPanel,
  buildBookingUrl,
  buildNeedPrefill,
  type PublicVisitorAgentSettings,
} from "./VisitorAgentPanel";
import type { ConversationMessage } from "./types";

/** Visitor agent in the widget (#18): quick actions, lead form, booking link. */

const SETTINGS: PublicVisitorAgentSettings = {
  enabled: true,
  quickActions: [
    { id: "pricing", label: "Pricing", action: "message", message: "How much is it?" },
    { id: "contact", label: "Talk to sales", action: "contact" },
    { id: "book", label: "Book a demo", action: "booking" },
  ],
  leadCaptureEnabled: true,
  bookingUrl: "https://cal.com/acme/demo",
  privacyPolicyUrl: "https://acme.example/privacy",
  companyName: "Acme",
  linkHosts: ["acme.example", "cal.com"],
};

function message(
  senderType: string,
  content: string,
  senderId = senderType === "bot" ? "ai-agent" : "visitor-1"
): ConversationMessage {
  return { _id: `${senderType}-${content}`, _creationTime: 1, senderType, senderId, content };
}

function renderPanel(overrides: Partial<React.ComponentProps<typeof VisitorAgentPanel>> = {}) {
  const props = {
    settings: SETTINGS,
    messages: [] as ConversationMessage[],
    isAiTyping: false,
    onSendQuickMessage: vi.fn(),
    onSubmitLead: vi.fn().mockResolvedValue(undefined),
    onBookingOpened: vi.fn(),
    ...overrides,
  };
  render(<VisitorAgentPanel {...props} />);
  return props;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VisitorAgentPanel", () => {
  it("shows the quick actions before the first message and sends a quick question", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Pricing" }));
    expect(props.onSendQuickMessage).toHaveBeenCalledWith("How much is it?");
  });

  it("hides the booking and contact actions it cannot honor", () => {
    renderPanel({
      settings: { ...SETTINGS, bookingUrl: null, leadCaptureEnabled: false },
    });
    expect(screen.getByRole("button", { name: "Pricing" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Talk to sales" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Book a demo" })).toBeNull();
  });

  it("offers the next steps after an AI reply and opens a prefilled lead form", async () => {
    const props = renderPanel({
      messages: [
        message("visitor", "Do you integrate with Stripe?"),
        message("bot", "Yes, Stripe is supported."),
        message("visitor", "And   for 3 shops?"),
        message("bot", "Yes, up to 5 shops."),
      ],
      knownEmail: "jane@example.com",
    });
    expect(screen.queryByRole("button", { name: "Pricing" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave my details" }));

    const form = screen.getByTestId("widget-lead-form");
    expect(form).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("jane@example.com");
    expect(screen.getByLabelText("Your need")).toHaveValue(
      "Do you integrate with Stripe?\nAnd for 3 shops?"
    );
    expect(screen.getByRole("link", { name: "Privacy policy" })).toHaveAttribute(
      "href",
      "https://acme.example/privacy"
    );

    fireEvent.change(screen.getByLabelText("Name (optional)"), { target: { value: "Jane" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(props.onSubmitLead).toHaveBeenCalledWith({
        email: "jane@example.com",
        name: "Jane",
        need: "Do you integrate with Stripe?\nAnd for 3 shops?",
      })
    );
    await waitFor(() => expect(screen.queryByTestId("widget-lead-form")).toBeNull());
    // Details left: only the booking link stays
    expect(screen.queryByRole("button", { name: "Leave my details" })).toBeNull();
    expect(screen.getByRole("button", { name: "Book a meeting" })).toBeInTheDocument();
  });

  it("refuses an invalid email without sending", () => {
    const props = renderPanel({ messages: [message("visitor", "Hi"), message("bot", "Hello")] });
    fireEvent.click(screen.getByRole("button", { name: "Leave my details" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane" } });
    fireEvent.submit(screen.getByTestId("widget-lead-form"));
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(props.onSubmitLead).not.toHaveBeenCalled();
  });

  it("opens the booking link prefilled with the known email and records the click", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const props = renderPanel({
      messages: [message("visitor", "Demo?"), message("bot", "Sure.")],
      knownEmail: "jane@example.com",
    });
    fireEvent.click(screen.getByRole("button", { name: "Book a meeting" }));
    expect(open).toHaveBeenCalledWith(
      "https://cal.com/acme/demo?email=jane%40example.com",
      "_blank",
      "noopener,noreferrer"
    );
    expect(props.onBookingOpened).toHaveBeenCalled();
  });

  it("shows nothing while the AI is typing or after a human reply", () => {
    const { container } = render(
      <VisitorAgentPanel
        settings={SETTINGS}
        messages={[message("visitor", "Hi"), message("agent", "Hello, Sam here", "user-1")]}
        isAiTyping={false}
        onSendQuickMessage={vi.fn()}
        onSubmitLead={vi.fn()}
        onBookingOpened={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("does not offer the form again once a lead is recorded in the conversation", () => {
    renderPanel({
      messages: [
        message("visitor", "Hi"),
        message("bot", "Details received", LEAD_MESSAGE_SENDER_ID),
        message("bot", "Anything else?"),
      ],
    });
    expect(screen.queryByRole("button", { name: "Leave my details" })).toBeNull();
    expect(screen.getByRole("button", { name: "Book a meeting" })).toBeInTheDocument();
  });
});

describe("visitor agent helpers", () => {
  it("prefills the need from the last three visitor messages", () => {
    const messages = ["one", "two", "three", "four"].map((text) => message("visitor", text));
    expect(buildNeedPrefill(messages)).toBe("two\nthree\nfour");
    expect(buildNeedPrefill(undefined)).toBe("");
  });

  it("builds a booking address only for https, without overriding its own parameters", () => {
    expect(buildBookingUrl("http://cal.com/acme", { email: "a@b.c" })).toBeNull();
    expect(
      buildBookingUrl("https://calendly.com/acme/demo?email=x@y.z", {
        email: "a@b.c",
        name: "Ann",
      })
    ).toBe("https://calendly.com/acme/demo?email=x%40y.z&name=Ann");
  });

  it("names the company the details are sent to, under the form", () => {
    renderPanel({ messages: [message("visitor", "Hello"), message("bot", "Hi!")] });
    fireEvent.click(screen.getByRole("button", { name: "Leave my details" }));
    expect(
      screen.getByText(/Your details are sent to Acme to answer your request\./)
    ).toBeInTheDocument();
  });

  it("falls back to a neutral notice without a company name", () => {
    renderPanel({
      settings: { ...SETTINGS, companyName: null },
      messages: [message("visitor", "Hello"), message("bot", "Hi!")],
    });
    fireEvent.click(screen.getByRole("button", { name: "Leave my details" }));
    expect(screen.getByText(/sent to the company to answer your request/)).toBeInTheDocument();
  });
});
