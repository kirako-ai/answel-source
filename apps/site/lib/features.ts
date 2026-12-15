/*
 * What answel does, for the home page and /features. Source: docs/produit.md ("Au lancement")
 * and docs/decisions.md. Only list what ships at launch.
 */
export interface ProductArea {
  label: string;
  title: string;
  short: string;
  accent?: boolean;
  details: string[];
  docs?: string;
}

export const productAreas: ProductArea[] = [
  {
    label: "CHAT",
    title: "Widget on your site and in your app",
    short: "Speaks your visitor's language. Takes your colors.",
    accent: true,
    details: [
      "One script tag on any site, or the JavaScript, iOS, Android and React Native SDKs in your app.",
      "Speaks English, French, Spanish and German, following the visitor's browser.",
      "Takes your colors, light or dark. It shows your brand, not ours.",
      "Identify signed-in users, and sign their identity so nobody can impersonate them.",
      "Restrict the domains your widget runs on.",
    ],
    docs: "/docs/quickstart",
  },
  {
    label: "INBOX",
    title: "Shared inbox for the whole team",
    short: "Internal notes, mentions, search, bulk actions.",
    details: [
      "Chat and email conversations in one inbox.",
      "Assign conversations, snooze them, close them in bulk.",
      "Internal notes and @mentions between teammates.",
      "Search across every conversation.",
      "Web app today, iOS and Android apps with push notifications coming soon.",
    ],
  },
  {
    label: "TICKETS",
    title: "Tickets for what takes longer",
    short: "Statuses your users can follow from the widget.",
    details: [
      "Turn a conversation into a ticket when the answer needs time.",
      "Your users follow its status from the widget.",
    ],
  },
  {
    label: "HELP CENTER",
    title: "Docs on your own domain",
    short: "Multilingual, indexed by search engines, with article stats.",
    details: [
      "Publish articles on your own domain, in several languages.",
      "Indexed by search engines.",
      "See which articles are read, which ones help, and what people search for.",
      "Your articles feed the AI agent's answers.",
    ],
  },
  {
    label: "TOURS",
    title: "Product tours, tooltips, checklists",
    short: "Show new users around without a release.",
    details: [
      "Guided tours that point at the real elements of your product.",
      "Tooltips that explain a feature where it lives.",
      "Onboarding checklists that track what each user has done.",
    ],
  },
  {
    label: "SURVEYS",
    title: "Surveys inside your product",
    short: "Ask at the right moment, read the answers next to the user.",
    details: [
      "Show a survey to the right users at the right moment.",
      "Read each answer, and the totals in reports.",
    ],
  },
  {
    label: "OUTBOUND",
    title: "In-app messages and email campaigns",
    short: "Announce, onboard, follow up, by segment.",
    details: [
      "In-app messages for announcements and onboarding.",
      "Email campaigns and automated series, sent to a segment of your users.",
    ],
  },
  {
    label: "AI AGENT",
    title: "Answers first, hands off to you",
    short: "500 AI replies a month included.",
    accent: true,
    details: [
      "Answers your users from your help center and documentation, and shows its sources.",
      "Hands the conversation to your team when it should, or when the user asks.",
      "On your website, talks to visitors before they sign up: answers pre-sales questions, captures the lead, offers a meeting link and sends everything to your CRM by webhook.",
      "Translates conversations both ways, at no extra cost and outside the quota.",
      "The AI key is ours: nothing to configure.",
    ],
  },
];

export const developerFeatures: ProductArea[] = [
  {
    label: "REST API",
    title: "A public REST API",
    short: "Conversations, contacts, messages and more.",
    details: [
      "Read and write your workspace data from your own code.",
      "Keys scoped to one workspace.",
    ],
    docs: "/docs/api",
  },
  {
    label: "WEBHOOKS",
    title: "Webhooks for every event",
    short: "Signed, retried, documented.",
    details: [
      "Get a signed request when a conversation starts, a message arrives or a lead is captured.",
    ],
    docs: "/docs/webhooks",
  },
  {
    label: "MCP",
    title: "An MCP server",
    short: "Claude, Cursor, ChatGPT or any MCP client.",
    details: [
      "Let your agents read conversations, reply, triage tickets and update the help center.",
    ],
    docs: "/docs/mcp",
  },
  {
    label: "YOUR DATA",
    title: "Export and delete",
    short: "Per visitor or for the whole workspace.",
    details: [
      "Export a visitor's data or your whole workspace as JSON, or delete it, from the app.",
    ],
  },
];
