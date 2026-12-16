/** Engagement content of the product demo workspace (#417). Pure data, see appleDemoCatalog.ts. */

export const DEMO_TOURS: Array<{
  name: string;
  description: string;
  status: "active" | "draft";
  pageUrl?: string;
  steps: Array<{
    type: "post" | "pointer";
    title: string;
    content: string;
    selector?: string;
  }>;
}> = [
  {
    name: "Set up your new iPhone",
    description: "Guides new owners through the first steps after unboxing",
    status: "active",
    pageUrl: "*/setup*",
    steps: [
      {
        type: "post",
        title: "Welcome to your new iPhone",
        content: "Let's get you set up in a few minutes. We will cover transferring your data, signing in and protecting your device.",
      },
      {
        type: "pointer",
        title: "Bring your data with Quick Start",
        content: "Keep your old iPhone close. Quick Start moves your apps, photos and settings in one go.",
        selector: "#setup-quick-start",
      },
      {
        type: "pointer",
        title: "Sign in with your Apple Account",
        content: "Your account keeps your purchases, iCloud and Find My connected to this device.",
        selector: "#setup-apple-account",
      },
      {
        type: "pointer",
        title: "Turn on iCloud backup",
        content: "A backup means a lost or broken iPhone never costs you your photos and messages.",
        selector: "#setup-icloud",
      },
      {
        type: "post",
        title: "You are all set",
        content: "Need a hand? Open the chat and ask us anything, in your language.",
      },
    ],
  },
  {
    name: "Find My walkthrough",
    description: "Explains how to locate and protect a lost device",
    status: "draft",
    steps: [
      {
        type: "post",
        title: "Never lose track of your devices",
        content: "Find My shows your iPhone, iPad, Mac, Apple Watch and AirPods on one map.",
      },
      {
        type: "pointer",
        title: "Mark as Lost",
        content: "Lock the device and show a message with a phone number on the screen.",
        selector: "#findmy-mark-lost",
      },
    ],
  },
];

export const DEMO_CHECKLIST = {
  name: "Set up your new Mac",
  description: "Five steps to a Mac that is ready for everyday use",
  tasks: [
    { id: "mac_1", title: "Update macOS", description: "Open System Settings > General > Software Update" },
    { id: "mac_2", title: "Sign in with your Apple Account", description: "Turn on iCloud for photos, files and passwords" },
    { id: "mac_3", title: "Transfer your data", description: "Use Migration Assistant from your old Mac or a backup" },
    { id: "mac_4", title: "Set up Time Machine", description: "Connect an external drive and start your first backup" },
    { id: "mac_5", title: "Turn on Find My Mac", description: "Locate and lock your Mac if it is ever lost" },
  ],
};

export const DEMO_TOOLTIP = {
  name: "Find My tip",
  selector: "#find-my-link",
  content: "Lost a device? Find My shows it on a map and can lock it remotely.",
};

export const DEMO_OUTBOUND: Array<{
  name: string;
  type: "chat" | "post" | "banner";
  status: "active" | "paused";
  text?: string;
  title?: string;
  body?: string;
  button?: string;
  articleKey?: string;
}> = [
  // Only one message is active at a time, so the widget never shows a banner, a post and the
  // messenger together. The banner and the post stay paused, ready to switch on for a demo.
  {
    name: "Welcome chat",
    type: "chat",
    status: "active",
    text: "Hi, need a hand with a device or a subscription? Ask us here, in your language.",
  },
  {
    name: "Repair booking banner",
    type: "banner",
    status: "paused",
    text: "Book a repair online and skip the queue at the store.",
    button: "Book a repair",
    articleKey: "book-repair",
  },
  {
    name: "iCloud storage tips",
    type: "post",
    status: "paused",
    title: "Running out of iCloud storage?",
    body: "Check what takes space and free it up in a minute, or pick a plan that fits your photos.",
    button: "See how",
    articleKey: "icloud-full",
  },
];

/** Names of earlier versions of this seed, still removed on a re-run. */
export const LEGACY_OUTBOUND_NAMES = ["Check in after repair"];

export const DEMO_SURVEY_NAME = "Support NPS";

export const DEMO_NPS_COMMENTS: Record<"promoter" | "passive" | "detractor", string[]> = {
  promoter: [
    "Answered in under a minute and the steps worked.",
    "The assistant understood my question the first time.",
    "I got a repair appointment on the same day.",
    "Clear instructions, and a person took over when I needed one.",
    "Support in my own language made a real difference.",
    "Refund handled without me having to explain twice.",
  ],
  passive: [
    "Good answer, but I had to wait a few minutes for a person.",
    "It solved the problem. The steps could have been shorter.",
    "Fine overall. I would like to see the repair status without asking.",
  ],
  detractor: [
    "I had to repeat my problem when the conversation changed hands.",
    "Account recovery takes too long when you lose your phone.",
    "The article I was sent did not match my device.",
    "I wanted a phone call and could only chat.",
  ],
};

export const DEMO_CAMPAIGNS: Array<{
  name: string;
  subject: string;
  previewText: string;
  content: string;
  status: "sent" | "draft";
  segment?: string;
  stats?: {
    pending: number;
    sent: number;
    delivered: number;
    opened: number;
    clicked: number;
    bounced: number;
    unsubscribed: number;
  };
}> = [
  {
    name: "Holiday trade-in reminder",
    subject: "Trade in your old iPhone before the holidays",
    previewText: "Get credit toward your next device in a few minutes.",
    content:
      "<h1>Trade in your old iPhone</h1><p>Your previous iPhone can be worth more than you think. Check the estimated value in a few minutes and get credit toward your next device.</p><p>Before you hand it over, make a backup and turn off Find My. Our guide shows you how.</p>",
    status: "sent",
    segment: "iPhone owners",
    stats: {
      pending: 0,
      sent: 1180,
      delivered: 1151,
      opened: 702,
      clicked: 241,
      bounced: 29,
      unsubscribed: 4,
    },
  },
  {
    name: "Repair status updates by message",
    subject: "Follow your repair without calling us",
    previewText: "Status updates now arrive in the chat and by e-mail.",
    content:
      "<h1>Follow your repair step by step</h1><p>From now on, you receive a message each time your repair moves forward: received, in progress, ready for pickup.</p><p>You can also write to us in the chat at any time, in your language.</p>",
    status: "draft",
    segment: "AppleCare+ customers",
  },
];

type SeriesBlockConfig = {
  type: "email" | "wait" | "tag";
  config: {
    subject?: string;
    body?: string;
    waitType?: "duration";
    waitDuration?: number;
    waitUnit?: "days";
    tagAction?: "add";
    tagName?: string;
  };
};

export const DEMO_SERIES: Array<{
  name: string;
  description: string;
  eventName: string;
  blocks: SeriesBlockConfig[];
}> = [
  {
    name: "New device onboarding",
    description: "Three messages after a customer registers a new device",
    eventName: "device_registered",
    blocks: [
      {
        type: "email",
        config: {
          subject: "Welcome, here are three tips for your new device",
          body: "<p>Congratulations on your new device. Start with a backup, turn on Find My and explore the help center for quick answers.</p>",
        },
      },
      { type: "wait", config: { waitType: "duration", waitDuration: 3, waitUnit: "days" } },
      {
        type: "email",
        config: {
          subject: "Keep your photos safe with iCloud",
          body: "<p>Turn on iCloud Photos so your memories are backed up and available on all your devices.</p>",
        },
      },
      { type: "tag", config: { tagAction: "add", tagName: "onboarded" } },
    ],
  },
];

export const DEMO_SEARCHES: Array<{ query: string; zero: boolean }> = [
  { query: "icloud storage full", zero: false },
  { query: "reset password", zero: false },
  { query: "airpods not connecting", zero: false },
  { query: "refund", zero: false },
  { query: "cancel subscription", zero: false },
  { query: "battery replacement", zero: false },
  { query: "live translation", zero: true },
  { query: "ipad screen mirroring", zero: true },
];
