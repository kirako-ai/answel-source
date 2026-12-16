import { afterEach, describe, expect, it } from "vitest";
import {
  brandColor,
  readableOn,
  renderMemberEmail,
  renderVisitorEmail,
} from "../convex/lib/emailLayout";
import {
  buildInvitationEmail,
  buildSignInCodeEmail,
  buildWorkspaceAddedEmail,
  emailFrom,
} from "../convex/email";
import {
  buildAIUsageAlertEmail,
  buildEmailUsageAlertEmail,
  buildReminderEmail,
  buildTrialEndingEmail,
} from "../convex/billing/reminders";
import { buildEndpointDisabledEmail } from "../convex/webhooks/delivery";
import {
  buildAssignmentEmail,
  buildMentionEmail,
  buildNewVisitorMessageEmail,
  buildSupportReplyEmail,
} from "../convex/notifications/emails";

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

describe("member layout (direction A)", () => {
  const email = renderMemberEmail({
    subject: "Subject",
    preheader: "Preview line",
    label: "Billing",
    title: "Title <b>",
    blocks: [
      { type: "paragraph", content: ["Hello ", { strong: "<Acme>" }] },
      { type: "code", label: "Verification code", code: "123456" },
      { type: "facts", rows: [{ label: "Price", value: "19", was: "29" }] },
      { type: "button", label: "Open", url: "https://app.example.com/x?a=1&b=2" },
      { type: "button", label: "Bad", url: "javascript:alert(1)" },
    ],
    footer: [["Footer ", { link: "Settings", href: "https://app.example.com/settings" }]],
  });

  it("is dark first, with a light fallback and colors on every cell", () => {
    expect(email.html).toContain('<meta name="color-scheme" content="dark light">');
    expect(email.html).toContain("@media (prefers-color-scheme: light)");
    expect(email.html).toContain('bgcolor="#050506"');
    expect(email.html).toContain('bgcolor="#0D0E10"');
    expect(email.html).toContain("max-width:600px");
    // Outlook for Windows gets a VML button
    expect(email.html).toContain("v:roundrect");
    // The wordmark is live text, readable whatever the background
    expect(email.html).toMatch(/>answel<\/td>/);
  });

  it("escapes what it is given and drops links that are not http(s)", () => {
    expect(email.html).toContain("Title &lt;b&gt;");
    expect(email.html).toContain("&lt;Acme&gt;");
    expect(email.html).not.toContain("<Acme>");
    expect(email.html).toContain('href="https://app.example.com/x?a=1&amp;b=2"');
    expect(email.html).not.toContain("javascript:");
  });

  it("has a plain-text version with the same content", () => {
    expect(email.text).toContain("Title <b>");
    expect(email.text).toContain("Hello <Acme>");
    expect(email.text).toContain("Verification code: 123456");
    expect(email.text).toContain("Price: 19 (instead of 29)");
    expect(email.text).toContain("Open: https://app.example.com/x?a=1&b=2");
    expect(email.text).toContain("Settings (https://app.example.com/settings)");
    expect(email.text).toContain("answel.com");
    expect(email.text).not.toContain("rue Vivienne");
    expect(email.text).not.toContain("<td");
  });

  it("hides the preheader", () => {
    expect(email.html).toMatch(/display:none;[^"]*">Preview line/);
  });
});

describe("visitor layout", () => {
  const email = renderVisitorEmail({
    subject: "New message from Lumen",
    preheader: "Yes, SSO is included.",
    brand: { name: "Lumen", color: "#e8590c" },
    blocks: [
      { type: "paragraph", content: "You have a new reply." },
      {
        type: "messages",
        items: [{ author: "Tom", time: "Dec 15, 14:32 UTC", text: "Yes, SSO is included.", fromTeam: true }],
      },
      { type: "button", label: "Continue the conversation", url: "https://lumen.app/pricing" },
    ],
    footer: [["You started a conversation on ", { link: "lumen.app", href: "https://lumen.app" }]],
  });

  it("carries the customer's name and color, and nothing of answel", () => {
    expect(email.html).toContain("Lumen");
    expect(email.html).toContain("#E8590C");
    expect(email.html.toLowerCase()).not.toContain("answel");
    expect(email.text.toLowerCase()).not.toContain("answel");
    expect(email.html).toContain('<meta name="color-scheme" content="light dark">');
  });

  it("falls back to a neutral color and picks a readable text color", () => {
    expect(brandColor("not-a-color")).toBe("#1F1F1F");
    expect(brandColor("#abc")).toBe("#AABBCC");
    expect(readableOn("#FFFF00")).toBe("#111111");
    expect(readableOn("#1F1F1F")).toBe("#FFFFFF");
  });
});

describe("sender", () => {
  const previous = process.env.EMAIL_FROM;
  afterEach(() => {
    if (previous === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previous;
  });

  it("keeps the address and replaces the display name", () => {
    process.env.EMAIL_FROM = "answel <noreply@answel.com>";
    expect(emailFrom()).toBe("answel <noreply@answel.com>");
    expect(emailFrom('Lumen "Support"\r\nBcc: x')).toBe('"Lumen SupportBcc: x" <noreply@answel.com>');
    delete process.env.EMAIL_FROM;
    expect(emailFrom("Lumen")).toBe('"Lumen" <noreply@answel.com>');
  });
});

describe("every member e-mail uses the layout and has a text version", () => {
  const thread = [
    { author: "Sarah", time: "Dec 15, 14:32 UTC", text: "Is SSO included?", fromTeam: false, isNew: true },
  ];
  const emails = {
    signIn: buildSignInCodeEmail("482913"),
    invitation: buildInvitationEmail("Lumen", "Tom", "https://app.example.com/invite/accept?invitation=x"),
    added: buildWorkspaceAddedEmail("Lumen", "Tom", "https://app.example.com"),
    readOnly: buildReminderEmail("first", "Lumen", NOW + 90 * DAY, "https://app.example.com/settings"),
    deletion: buildReminderEmail("second", "Lumen", NOW + 30 * DAY, "https://app.example.com/settings"),
    aiLow: buildAIUsageAlertEmail("low", "Lumen", 50, "https://app.example.com/ai-agent"),
    aiOut: buildAIUsageAlertEmail("exhausted", "Lumen", 50, "https://app.example.com/ai-agent"),
    mailLow: buildEmailUsageAlertEmail("low", "Lumen", 1000, "https://app.example.com/settings"),
    mailOut: buildEmailUsageAlertEmail("exhausted", "Lumen", 1000, "https://app.example.com/settings"),
    webhook: buildEndpointDisabledEmail("Lumen", "https://hooks.example.com/answel", null),
    mention: buildMentionEmail({
      workspaceName: "Lumen",
      authorName: "Tom",
      where: "conversation",
      note: "@Sarah can you check?",
      link: "https://app.example.com/inbox?conversationId=1",
      settingsUrl: "https://app.example.com/settings?section=notifications",
    }),
    conversationAssignment: buildAssignmentEmail({
      workspaceName: "Lumen",
      where: "conversation",
      assignerName: "Tom",
      contactName: "Sarah",
      preview: "Is SSO included?",
      link: "https://app.answel.com/inbox?conversationId=1",
      settingsUrl: "https://app.answel.com/settings?section=notifications",
    }),
    ticketAssignment: buildAssignmentEmail({
      workspaceName: "Lumen",
      where: "ticket",
      assignerName: "Tom",
      contactName: "Sarah",
      preview: "Broken checkout flow",
      link: "https://app.answel.com/tickets/1",
      settingsUrl: "https://app.answel.com/settings?section=notifications",
    }),
    newMessage: buildNewVisitorMessageEmail({
      workspaceName: "Lumen",
      senderName: "Sarah",
      senderEmail: "sarah@example.com",
      channel: "chat",
      pageUrl: "https://lumen.app/pricing",
      newCount: 1,
      thread,
      inboxUrl: "https://app.example.com/inbox?conversationId=1",
      settingsUrl: null,
    }),
    trialEnding: buildTrialEndingEmail({
      workspaceName: "Lumen",
      trialEndsAt: NOW + 3 * DAY,
      founderAtCheckout: true,
      billingUrl: "https://app.example.com/settings?section=billing",
      now: NOW,
    }),
  };

  it.each(Object.entries(emails))("%s", (_name, email) => {
    expect(email.subject.length).toBeGreaterThan(0);
    expect(email.html).toContain('bgcolor="#050506"');
    expect(email.html).not.toContain("rue Vivienne");
    // The old copied layout is gone
    expect(email.html).not.toContain("max-width: 480px");
    expect(email.text.length).toBeGreaterThan(40);
  });

  it("drops the technical identifiers from the new message alert", () => {
    expect(emails.newMessage.html).not.toMatch(/Conversation ID|Visitor ID/);
    expect(emails.newMessage.subject).toBe("New message from Sarah");
    expect(emails.newMessage.text).toContain("Is SSO included?");
    expect(emails.newMessage.text).toContain("Reply in answel: https://app.example.com/inbox");
  });
});

describe("visitor reply notification", () => {
  it("is sent in the customer's name", () => {
    const email = buildSupportReplyEmail({
      brand: { name: "Lumen", color: "#E8590C" },
      newCount: 2,
      thread: [
        { author: "You", text: "Is SSO included?", fromTeam: false },
        { author: "Tom", text: "Yes.", fromTeam: true, isNew: true },
        { author: "Tom", text: "Here is the guide.", fromTeam: true, isNew: true },
      ],
      websiteUrl: "https://lumen.app/pricing",
    });
    expect(email.subject).toBe("2 new messages from Lumen");
    expect(email.html.toLowerCase()).not.toContain("answel");
    expect(email.text.toLowerCase()).not.toContain("answel");
    expect(email.text).toContain("lumen.app (https://lumen.app/)");
  });
});

describe("trial ending e-mail", () => {
  it("gives the end date, the read-only consequence and the founder price", () => {
    const email = buildTrialEndingEmail({
      workspaceName: "Lumen",
      trialEndsAt: NOW + 3 * DAY,
      founderAtCheckout: true,
      billingUrl: "https://app.example.com/settings?section=billing",
      now: NOW,
    });
    expect(email.subject).toBe("Your answel trial ends in 3 days");
    expect(email.text).toContain("ends on Friday, December 18, 2026");
    expect(email.text).toContain("read-only");
    expect(email.text).toContain("Founder price: 19 / month excl. taxes (instead of 29)");
    expect(email.text).toContain("Subscribe by: December 31, 2026, 23:59 UTC");
    expect(email.text).toContain("19 instead of 29 per month (or 190 instead of 290 per year)");
    expect(email.text).toContain("Subscribe: https://app.example.com/settings?section=billing");
    // More than 49 hours left: subscribing keeps the rest of the trial
    expect(email.text).toContain("nothing is charged before December 18, 2026");
  });

  it("says nothing of the founder price once the offer is closed", () => {
    const email = buildTrialEndingEmail({
      workspaceName: "Lumen",
      trialEndsAt: NOW + 2 * DAY,
      founderAtCheckout: false,
      billingUrl: "https://app.example.com/settings?section=billing",
      now: NOW,
    });
    expect(email.subject).toBe("Your answel trial ends in 2 days");
    expect(email.text).not.toMatch(/founder/i);
    expect(email.text).toContain("Price: 29 / month excl. taxes");
    // Less than 49 hours left: Stripe would charge at once, so no promise
    expect(email.text).not.toContain("nothing is charged");
  });
});
