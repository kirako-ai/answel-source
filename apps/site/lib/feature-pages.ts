import type { BundledLanguage } from "shiki";
import { formatCount, formatPrice, pricing } from "./pricing";

/*
 * Single source of truth for the Features navigation mega-menu, /features index,
 * and every /features/[slug] page.
 *
 * Product facts are verified against docs/produit.md, docs/decisions/*,
 * apps/site/content/docs/*, packages/convex and docs/api/openapi.json.
 * Competitor facts were verified on official public pages on December 17, 2026.
 */

export const FEATURE_COMPARE_CHECKED_ON = "December 17, 2026";

export const COMPETITOR_SOURCES = {
  intercomPricing: { label: "Intercom Pricing", url: "https://www.intercom.com/pricing" },
  intercomDocs: { label: "Intercom Developers", url: "https://developers.intercom.com/" },
  crispPricing: { label: "Crisp Pricing", url: "https://crisp.chat/en/pricing/" },
  crispDocs: { label: "Crisp Docs", url: "https://docs.crisp.chat/" },
  chatwootPricing: { label: "Chatwoot Pricing", url: "https://www.chatwoot.com/pricing" },
  chatwootDocs: { label: "Chatwoot Docs", url: "https://www.chatwoot.com/docs" },
} as const;

export type CompetitorSourceKey = keyof typeof COMPETITOR_SOURCES;

export type FeatureGroupId = "support" | "engage" | "mobile" | "platform";

export interface FeatureGroup {
  id: FeatureGroupId;
  label: string;
  description: string;
}

export const featureGroups: FeatureGroup[] = [
  {
    id: "support",
    label: "Support",
    description: "Answer customers over chat, email, AI, docs and tickets from one workspace.",
  },
  {
    id: "engage",
    label: "Engage",
    description: "Onboard new users, collect feedback and send targeted campaigns without extra tools.",
  },
  {
    id: "mobile",
    label: "Mobile",
    description: "Native SDKs inside your iOS, Android and React Native apps, plus mobile admin apps.",
  },
  {
    id: "platform",
    label: "Platform",
    description: "Drive your workspace from code or AI agents, with audited open-source transparency.",
  },
];

export type FeatureSlug =
  | "shared-inbox"
  | "chat-widget"
  | "ai-agent"
  | "help-center"
  | "tickets"
  | "product-tours"
  | "checklists"
  | "surveys"
  | "outbound"
  | "mobile-sdks"
  | "mobile-app"
  | "api-mcp"
  | "open-source";

export type FeatureIconId =
  | "inbox"
  | "chat"
  | "ai"
  | "book"
  | "ticket"
  | "cursor"
  | "checklist"
  | "gauge"
  | "send"
  | "devices"
  | "smartphone"
  | "mcp"
  | "shield";

export interface FeatureComparisonRow {
  criterion: string;
  answel: string;
  intercom: string;
  crisp: string;
  chatwoot: string;
}

export interface FeatureHowStep {
  title: string;
  body: string;
}

export interface FeatureExample {
  kicker: string;
  title: string;
  scenario: string;
  file: string;
  lang: BundledLanguage | "text";
  code: string;
  caption: string;
  docsHref: string;
  docsLabel: string;
}

export interface FeatureFaqItem {
  q: string;
  a: string;
}

export interface FeatureDocLink {
  href: string;
  label: string;
  description: string;
}

export interface FeaturePageData {
  slug: FeatureSlug;
  group: FeatureGroupId;
  icon: FeatureIconId;
  name: string;
  menuDescription: string;
  comingSoon?: boolean;
  /** Short uppercase mono label shown above the H1 and in OG images. */
  eyebrow: string;
  /** Literal, short headline (displayed as H1). */
  headline: string;
  /** Optional dim second clause of H1, matching the homepage gradient pattern. */
  headlineDim?: string;
  /** One-sentence hero summary. */
  summary: string;
  /** Primary docs route for the hero CTA. */
  primaryDocsHref: string;
  primaryDocsLabel: string;
  /** Three compact factual highlights shown on the index card and hero proof strip. */
  highlights: [string, string, string];
  /** SEO metadata. */
  seoTitle: string;
  seoDescription: string;
  ogSubtitle: string;
  /** Section title and lead for the "See it" product demonstration. */
  visualTitle: string;
  visualLead: string;
  /** 3-4 concrete steps explaining how the feature works in practice. */
  howTitle: string;
  howLead: string;
  howSteps: FeatureHowStep[];
  /** Concrete realistic developer/founder scenario + verified code snippet. */
  example: FeatureExample;
  /** Objective comparison with Intercom, Crisp and Chatwoot. */
  compareTitle: string;
  compareLead: string;
  compareRows: FeatureComparisonRow[];
  compareSources: CompetitorSourceKey[];
  /** Feature-specific factual FAQ (rendered with <details> and FAQPage JSON-LD). */
  faq: FeatureFaqItem[];
  /** 3 closely related feature slugs for internal linking. */
  related: [FeatureSlug, FeatureSlug, FeatureSlug];
  /** Documentation pages to explore next. */
  docs: FeatureDocLink[];
}

const usd = (n: number) => formatPrice(n, "usd");
const planFlat = `${usd(pricing.plan.month)}/mo (${usd(pricing.founder.month)}/mo founder until Dec 31, 2026)`;

export const featurePages: FeaturePageData[] = [
  /* ======================================================================== */
  /* SUPPORT                                                                  */
  /* ======================================================================== */
  {
    slug: "shared-inbox",
    group: "support",
    icon: "inbox",
    name: "Shared Inbox",
    menuDescription: "Chat and support email in one workspace, with notes, @mentions and AI drafts.",
    eyebrow: "SUPPORT · SHARED INBOX",
    headline: "Chat and email in one shared inbox.",
    headlineDim: "Zero per-seat tax.",
    summary:
      "Forward your support email, answer live widget chats, leave internal notes with @mentions and close threads faster—with 3 seats included in one flat plan.",
    primaryDocsHref: "/docs/guides/email-channel",
    primaryDocsLabel: "Email channel docs",
    highlights: [
      `${pricing.includedSeats} seats included (${usd(pricing.extraSeat.month)}/mo extra)`,
      "Unlimited inbox emails & auto-translation",
      "Internal notes, @mentions, / snippets & AI drafts",
    ],
    seoTitle: "Shared Inbox for Chat & Support Email | Open-Source Intercom Alternative",
    seoDescription:
      "Unified shared inbox for live chat and support email with internal notes, @mentions, slash snippets, snooze, bulk actions and 1-click AI drafts. 3 seats included in one flat plan.",
    ogSubtitle: "Unified chat and email inbox with 3 seats included, internal notes and AI drafts.",
    visualTitle: "Every conversation in one calm three-column workspace.",
    visualLead:
      "Filter by open, assigned or snoozed threads, inspect contact attributes alongside the thread, and switch between public replies and dashed internal notes without leaving the keyboard.",
    howTitle: "Built for small teams answering real users.",
    howLead: "No queues to configure for two days. Forward your support address and start replying.",
    howSteps: [
      {
        title: "Forward your support email once",
        body: "Each workspace gets a dedicated forwarding address on mail.answel.com. Incoming emails thread by In-Reply-To and References headers, and replies go out from your verified custom domain.",
      },
      {
        title: "Collaborate privately inside the thread",
        body: "Switch the composer to Note mode for internal discussion with @mentions. Notes stay invisible to contacts and never trigger outbound emails.",
      },
      {
        title: "Move fast with /, snooze and AI drafts",
        body: "Type / to insert saved replies, schedule snooze with automatic reopen, run bulk assign or close actions, or generate a 1-click reply draft grounded in your help center.",
      },
      {
        title: "Reply in any language without extra cost",
        body: "Two-way automatic AI translation translates incoming messages into your team language and sends replies back in the customer's language, outside your AI reply quota.",
      },
    ],
    example: {
      kicker: "REAL WORKFLOW",
      title: "Reply to an email thread from your inbox or your backend.",
      scenario:
        "A customer emails support@yourapp.com about a refund. Their message arrives in the shared inbox alongside widget chats, and a teammate—or an automated billing workflow via the REST API—replies in the exact same email thread.",
      file: "reply-to-conversation.sh",
      lang: "bash",
      code: `curl -X POST https://api.answel.com/v1/conversations/CONVERSATION_ID/messages \\
  -H "Authorization: Bearer $ANSWEL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "body": "Your refund is on the way. You will see it on your statement in 5 to 10 days."
  }'`,
      caption: "Replies on an email conversation keep the original thread headers and send from your verified domain.",
      docsHref: "/docs/guides/email-channel",
      docsLabel: "Read email channel guide",
    },
    compareTitle: "Shared inbox compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of seat pricing, email channel, collaboration tools and open-source availability.",
    compareRows: [
      {
        criterion: "Pricing model",
        answel: `Flat workspace: ${planFlat}`,
        intercom: "Per seat: Essential $29, Advanced $85, Expert $132/seat/mo (annual)",
        crisp: "Flat workspace: Free $0 (2 seats), Mini $45 (4), Essentials $95 (10), Plus $295 (20)",
        chatwoot: "Per agent: Hacker $0 (2), Startups $19, Business $39, Enterprise $99/agent/mo",
      },
      {
        criterion: "Unified chat + support email",
        answel: "Included on single plan",
        intercom: "Included from Essential ($29/seat/mo annual)",
        crisp: "Included from Mini ($45/mo)",
        chatwoot: "Included from Startups ($19/agent/mo) & Community self-hosted",
      },
      {
        criterion: "Custom sending email domain",
        answel: "Included (SPF/DKIM/DMARC)",
        intercom: "Included from Essential",
        crisp: "Included from Mini ($45/mo)",
        chatwoot: "Included from Startups",
      },
      {
        criterion: "Internal notes, @mentions & saved replies",
        answel: "Included",
        intercom: "Included",
        crisp: "Included from Mini ($45/mo)",
        chatwoot: "Included",
      },
      {
        criterion: "AI reply drafts in composer",
        answel: "Included on single plan",
        intercom: "Copilot add-on: $29/teammate/mo annual (10 free convs/agent/mo)",
        crisp: "Hugo AI credits from Mini ($5) / Essentials ($25)",
        chatwoot: "Captain AI credits (300–800/mo on paid plans)",
      },
      {
        criterion: "Open source / self-hostable",
        answel: "Yes (GNU AGPL-3.0, exact deployed code on GitHub)",
        intercom: "No (closed source)",
        crisp: "No (closed source)",
        chatwoot: "MIT Community core; paid license for Enterprise & Captain AI",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Do inbox email replies count toward the campaign email quota?",
        a: "No. Replies sent from the shared inbox to customer email threads are unlimited and do not count toward your 10,000 monthly campaign emails.",
      },
      {
        q: "Can we send replies from our own support@yourdomain.com address?",
        a: "Yes. Verify your domain in Settings > Email Domains with three DKIM CNAME records and DMARC, then pick an address on that domain as your inbox reply address.",
      },
      {
        q: "How much do additional teammates cost beyond 3 seats?",
        a: `Every workspace includes ${pricing.includedSeats} seats. Extra seats cost ${usd(pricing.extraSeat.month)}/month (${pricing.extraSeat.month} € in Europe) or ${usd(pricing.extraSeat.year)}/year.`,
      },
    ],
    related: ["chat-widget", "ai-agent", "tickets"],
    docs: [
      {
        href: "/docs/guides/email-channel",
        label: "Email channel",
        description: "Forward your support address and reply from your verified domain.",
      },
      {
        href: "/docs/guides/translation",
        label: "Translation and languages",
        description: "Automatic two-way translation across chat and email threads.",
      },
      {
        href: "/docs/api",
        label: "REST API",
        description: "List, search, assign, tag and reply to conversations programmatically.",
      },
    ],
  },

  {
    slug: "chat-widget",
    group: "support",
    icon: "chat",
    name: "Chat Widget",
    menuDescription: "One script tag in a shadow DOM. Your brand colors, 4 languages and HMAC identity.",
    eyebrow: "SUPPORT · CHAT WIDGET",
    headline: "One script tag. Your colors.",
    headlineDim: "Zero CSS leaks.",
    summary:
      "Embed a fast chat widget rendered in a shadow DOM that matches your product palette, speaks your visitor's language, and verifies signed-in users with HMAC-SHA256.",
    primaryDocsHref: "/docs/quickstart",
    primaryDocsLabel: "Quickstart guide",
    highlights: [
      "Shadow DOM isolation · on-demand realtime connection",
      "Your colors & light/dark theme (never answel cyan)",
      "Auto EN, FR, ES, DE + HMAC-SHA256 user identity",
    ],
    seoTitle: "Embeddable Chat Widget with HMAC Verification & Shadow DOM",
    seoDescription:
      "Lightweight customer chat widget for SaaS and web apps. Shadow DOM isolation, custom colors, 4 languages, real-time AI translation, HMAC-SHA256 identity verification and allowed origins.",
    ogSubtitle: "Shadow DOM chat widget in your brand colors, with 4 languages and HMAC identity.",
    visualTitle: "Looks like part of your app, not a third-party overlay.",
    visualLead:
      "The widget adopts your primary color and light or dark mode—never answel's brand accent. It loads via a tiny CDN loader and opens its realtime socket only when needed.",
    howTitle: "Install in two minutes, lock down for production.",
    howLead: "Works on plain HTML, Next.js, React, Vue, Nuxt, Astro, SvelteKit or any web stack.",
    howSteps: [
      {
        title: "Drop in one script tag from cdn.answel.com",
        body: "Add the loader with your workspaceId and backend URL. Because it mounts inside a shadow DOM, your CSS never leaks into the widget and its styles never touch your app.",
      },
      {
        title: "Match your brand and visitor language",
        body: "Set your primary color and light, dark or system theme. The widget automatically speaks English, French, Spanish or German based on the visitor's browser.",
      },
      {
        title: "Identify and verify signed-in users",
        body: "Pass userId, email, name and customAttributes alongside a server-computed HMAC-SHA256 userHash so no one can spoof another customer's conversation history.",
      },
      {
        title: "Restrict allowed origins and track events",
        body: "Lock the widget to your exact production domains in Settings > Allowed Origins, and call AnswelWidget.trackEvent() to trigger surveys, tours or checklist items.",
      },
    ],
    example: {
      kicker: "IDENTIFY & VERIFY",
      title: "Install the widget and verify signed-in users with HMAC-SHA256.",
      scenario:
        "Your Next.js or React app loads the widget once, computes an HMAC-SHA256 digest of the user ID on the server, and calls AnswelWidget.identify() after login so conversations follow the user across devices.",
      file: "after-login.ts",
      lang: "ts",
      code: `// Server: compute lowercase hex HMAC-SHA256 of user.id with your workspace secret
// Client: identify the signed-in user once the session is ready
window.AnswelWidget?.identify({
  userId: user.id,
  email: user.email,
  name: user.name,
  company: user.companyName,
  userHash: user.answelHash,
  customAttributes: {
    plan: user.plan,
    seats: user.seats,
  },
});`,
      caption: "Calls to identify() made while the loader is still booting are queued and replayed automatically.",
      docsHref: "/docs/guides/identify-contacts",
      docsLabel: "Read identity verification guide",
    },
    compareTitle: "Chat widget compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of branding, identity security, language support and pricing tier requirements.",
    compareRows: [
      {
        criterion: "Website chat widget & custom colors",
        answel: "Included on single plan",
        intercom: "Included from Essential ($29/seat/mo annual)",
        crisp: "Included from Free ($0, 2 seats)",
        chatwoot: "Included from Hacker ($0) & Community self-hosted",
      },
      {
        criterion: "Remove forced vendor branding",
        answel: "Included (your colors; AGPL Source link only)",
        intercom: "Expert plan ($132/seat/mo annual)",
        crisp: "Plus plan ($295/mo)",
        chatwoot: "Enterprise plan ($99/agent/mo)",
      },
      {
        criterion: "HMAC-SHA256 identity verification",
        answel: "Included",
        intercom: "Included (Identity Verification)",
        crisp: "Included (Identity Verification)",
        chatwoot: "Included (HMAC Identity Validation)",
      },
      {
        criterion: "Real-time two-way AI translation",
        answel: "Included, outside AI reply quota",
        intercom: "Higher plans / Fin translation",
        crisp: "Included from Essentials ($95/mo)",
        chatwoot: "Captain AI credits on paid plans",
      },
      {
        criterion: "Allowed origins / domain allowlist",
        answel: "Included",
        intercom: "Included",
        crisp: "Included",
        chatwoot: "Included",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Does the widget slow down page load or open a WebSocket for every passive visitor?",
        a: "No. The loader fetches a lightweight bundle from Cloudflare R2 (cdn.answel.com) and uses a plain request on load to check for active tours, messages or surveys. The realtime connection opens on demand when the visitor opens the chat or has an active thread.",
      },
      {
        q: "Can I use my own Content Security Policy (CSP)?",
        a: "Yes. The quickstart lists the exact script-src, connect-src and style-src directives required for the widget and its shadow DOM stylesheet.",
      },
      {
        q: "Which languages does the widget interface support?",
        a: "The widget UI speaks English, French, Spanish and German automatically based on the browser language, or you can force a locale via data-answel-language. Automatic conversation translation translates messages in any language.",
      },
    ],
    related: ["ai-agent", "shared-inbox", "mobile-sdks"],
    docs: [
      {
        href: "/docs/quickstart",
        label: "Quickstart",
        description: "Script tag attributes, Next.js/React/Vue setup and CSP rules.",
      },
      {
        href: "/docs/guides/identify-contacts",
        label: "Identify contacts",
        description: "Server-side HMAC-SHA256 generation in Node.js and Python.",
      },
      {
        href: "/docs/guides/translation",
        label: "Translation and languages",
        description: "Configure widget locales and automatic message translation.",
      },
    ],
  },

  {
    slug: "ai-agent",
    group: "support",
    icon: "ai",
    name: "AI Agent",
    menuDescription: "Answers from your docs with sources, hands off to humans and captures pre-sales leads.",
    eyebrow: "SUPPORT · AI AGENT & VISITOR AGENT",
    headline: "Answers from your docs.",
    headlineDim: "Hands off when it should.",
    summary:
      "An AI support agent that cites your Help Center articles, plus a pre-sales Visitor Agent that answers website prospects, captures leads and sends them to your CRM by webhook—500 replies/month included.",
    primaryDocsHref: "/docs/guides/ai-agent",
    primaryDocsLabel: "AI agent docs",
    highlights: [
      `${formatCount(pricing.includedAiReplies)} AI replies/mo included (packs from ${usd(pricing.aiPacks[0].price)} / ${formatCount(pricing.aiPacks[0].replies)})`,
      "Support agent + pre-sales Visitor Agent included",
      "Source citations, confidence threshold & deterministic handoff",
    ],
    seoTitle: "AI Support Agent & Pre-Sales Visitor Agent | No $0.99 Per-Resolution Fee",
    seoDescription:
      "AI customer support agent grounded in your Help Center with source links, deterministic human handoff, AI playground, knowledge gaps and pre-sales lead capture. 500 AI replies/month included.",
    ogSubtitle: "Grounded answers with sources, human handoff and pre-sales lead capture. 500 replies/mo included.",
    visualTitle: "Grounded replies with sources, plus pre-sales lead capture.",
    visualLead:
      "Signed-in customers talk to the support agent trained on your help center and snippets. Anonymous website visitors talk to the Visitor Agent, which crawls up to 5 public URLs, offers quick actions, captures leads and prefills Calendly or Cal.com booking links.",
    howTitle: "Transparent AI with no runaway per-outcome bills.",
    howLead: "answel supplies the model and API key. Nothing to configure or bill separately.",
    howSteps: [
      {
        title: "Choose your knowledge sources",
        body: "Ground the support agent on Public Articles, Internal Articles and Snippets. For the Visitor Agent, add up to 5 public website or docs URLs (up to 500 pages, crawled weekly while respecting robots.txt).",
      },
      {
        title: "Cite sources and enforce confidence",
        body: "Every reply draws from the top matching sources and displays clickable Help Center citations plus a Was this helpful? check. Below your confidence threshold (60% default), it hands off instead of guessing.",
      },
      {
        title: "Deterministic handoff on sensitive topics",
        body: "Billing, refunds, cancellations, account deletion, legal questions, or any request for a human immediately escalate to your team and emit a conversation.ai_handoff webhook. Handoffs never consume an AI reply.",
      },
      {
        title: "Capture prospects and send to your CRM",
        body: "On your marketing site, the Visitor Agent collects email, name and summarized need, opens your booking link prefilled with email and name, and posts a signed lead.captured webhook with the transcript.",
      },
    ],
    example: {
      kicker: "PRE-SALES WEBHOOK",
      title: "Send captured prospects and transcripts straight to your CRM.",
      scenario:
        "A prospect asks pricing and compliance questions on your marketing site. The Visitor Agent answers from your docs, collects their details, and posts a signed Standard Webhook to your backend.",
      file: "lead-captured-payload.json",
      lang: "json",
      code: `{
  "object": "webhook_event",
  "id": "evt_01j9x...",
  "type": "lead.captured",
  "createdAt": "2026-12-17T10:00:00.000Z",
  "apiVersion": "v1",
  "data": {
    "object": {
      "id": "lead_01j9x...",
      "email": "alex@acme.dev",
      "name": "Alex Rivera",
      "need": "Needs HMAC identity verification and SOC/DPA review for a 4-person SaaS team.",
      "bookingClickedAt": null
    },
    "transcript": {
      "truncated": false,
      "messages": [
        { "authorType": "visitor", "body": "Do you support HMAC identity verification?" },
        { "authorType": "bot", "body": "Yes—enable HMAC-SHA256 in Settings > Security..." }
      ]
    }
  }
}`,
      caption: "Treat lead.captured and lead.booking_clicked as upserts on data.object.id.",
      docsHref: "/docs/guides/visitor-agent",
      docsLabel: "Read visitor agent guide",
    },
    compareTitle: "AI agent compared with Intercom Fin, Crisp Hugo and Chatwoot Captain.",
    compareLead:
      "Objective comparison of included monthly AI allowance, overage pricing and pre-sales capabilities.",
    compareRows: [
      {
        criterion: "AI included in base plan",
        answel: `${formatCount(pricing.includedAiReplies)} AI replies/month included in ${planFlat}`,
        intercom: "Fin billed separately: $0.99 per outcome on every plan",
        crisp: "$5 AI credits on Mini ($45/mo), $25 on Essentials ($95/mo), $75 on Plus ($295/mo)",
        chatwoot: "Captain AI: 300 credits (Startups $19/agent), 500 (Business), 800 (Enterprise)",
      },
      {
        criterion: "Extra AI usage pricing",
        answel: `Prepaid packs (valid ${pricing.aiPackValidityMonths} mo): ${usd(pricing.aiPacks[0].price)} / 1,000 replies, ${usd(pricing.aiPacks[1].price)} / 5,000, ${usd(pricing.aiPacks[2].price)} / 20,000`,
        intercom: "$0.99 per text outcome ($990 per 1,000 outcomes); $1.99 per voice outcome",
        crisp: "Pay-as-you-go overage or higher workspace tier",
        chatwoot: "$20 per 1,000 extra Captain AI credits",
      },
      {
        criterion: "Grounded answers with citations",
        answel: "Included (Help Center, internal articles, snippets, public URLs)",
        intercom: "Included with Fin ($0.99/outcome)",
        crisp: "Available on Essentials ($95/mo) and above",
        chatwoot: "Included with Captain AI on paid plans",
      },
      {
        criterion: "Pre-sales Visitor Agent + CRM webhook",
        answel: "Included (same 500-reply quota, lead form, booking link, lead.captured webhook)",
        intercom: "Fin + Workflows",
        crisp: "Workflows / Hugo AI on Essentials ($95/mo)",
        chatwoot: "Not listed as dedicated pre-sales agent on pricing page",
      },
      {
        criterion: "AI Playground & Knowledge Gaps",
        answel: "Included on single plan",
        intercom: "Fin preview included; advanced optimization on Pro add-on (from $100/mo)",
        crisp: "Available on Essentials ($95/mo) and above",
        chatwoot: "Content gap identification in Captain AI (paid plans)",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Do I need to bring my own OpenAI or Anthropic API key?",
        a: "No. answel supplies the AI model and API key directly, and embeddings for indexing your help center are covered outside your reply quota.",
      },
      {
        q: "What happens if my workspace hits 500 AI replies in a month?",
        a: `Admins receive email alerts at 100 replies left and at zero. You can buy prepaid packs starting at ${usd(pricing.aiPacks[0].price)} for ${formatCount(pricing.aiPacks[0].replies)} replies (valid ${pricing.aiPackValidityMonths} months, never auto-renewed). Without a pack, new chats simply hand off cleanly to your team until the next billing period.`,
      },
      {
        q: "Does a handoff to a human count as an AI reply?",
        a: "No. Only replies actually sent by the support agent or visitor agent count. Handoffs—even when a draft was generated internally—never count toward your quota.",
      },
    ],
    related: ["help-center", "chat-widget", "api-mcp"],
    docs: [
      {
        href: "/docs/guides/ai-agent",
        label: "AI agent guide",
        description: "Knowledge sources, confidence threshold, handoff rules and quotas.",
      },
      {
        href: "/docs/guides/visitor-agent",
        label: "Visitor agent guide",
        description: "Website crawling, quick actions, lead capture and booking links.",
      },
      {
        href: "/docs/webhooks",
        label: "Webhooks",
        description: "Subscribe to conversation.ai_handoff and lead.captured events.",
      },
    ],
  },

  {
    slug: "help-center",
    group: "support",
    icon: "book",
    name: "Help Center",
    menuDescription: "Multilingual docs on your custom domain, indexed by search engines and feeding the AI.",
    eyebrow: "SUPPORT · HELP CENTER",
    headline: "Docs on your own domain.",
    headlineDim: "Fuel for your AI agent.",
    summary:
      "Publish a fast, SEO-indexed help center on help.yourdomain.com in multiple languages, keep internal articles private for your team and AI, and track what readers search for.",
    primaryDocsHref: "/docs/api",
    primaryDocsLabel: "Articles API docs",
    highlights: [
      "Custom domain (help.yourdomain.com) + SEO indexing",
      "Multilingual translations & nested collections",
      "Public, internal-only & signed-in-only access",
    ],
    seoTitle: "Custom-Domain Multilingual Help Center & Knowledge Base",
    seoDescription:
      "Host a multilingual, search-engine-indexed Help Center on your custom domain. Nested collections, internal team docs, signed-in restriction, failed-search analytics and automatic AI indexing.",
    ogSubtitle: "Multilingual help center on your custom domain, indexed by Google and your AI agent.",
    visualTitle: "A clean public knowledge base hosted on your domain.",
    visualLead:
      "Your help center stays light and neutral to match your product—never forcing answel's brand. Every published article is searchable in the widget, indexed by Google and embedded for the AI agent.",
    howTitle: "Write once, answer customers everywhere.",
    howLead: "Public docs, widget search and AI agent answers stay synchronized automatically.",
    howSteps: [
      {
        title: "Connect help.yourdomain.com",
        body: "Point a single CNAME record to host your public knowledge base on your own domain, with automatic TLS and clean semantic HTML for search engines.",
      },
      {
        title: "Organize collections and translations",
        body: "Group articles into nested collections and publish translations per language. Visitors using the widget or mobile SDKs automatically see articles matching their locale.",
      },
      {
        title: "Separate public, restricted and internal docs",
        body: "Keep sensitive runbooks as internal team-only articles that can privately inform AI drafts, or restrict your entire help center to signed-in users.",
      },
      {
        title: "Measure views, votes and failed searches",
        body: "Track article reads, helpfulness votes and zero-result searches—and let your coding or support agents publish updates directly through the REST API or MCP server.",
      },
    ],
    example: {
      kicker: "DOCS AS CODE",
      title: "Create and publish a help article from CI or your MCP agent.",
      scenario:
        "When you ship a new API feature, publish or update the corresponding Help Center article through the REST API (or ask Claude/Cursor via MCP) so both your public portal and AI agent are up to date immediately.",
      file: "publish-article.sh",
      lang: "bash",
      code: `# 1. Create an article in a collection
curl -X POST https://api.answel.com/v1/articles \\
  -H "Authorization: Bearer $ANSWEL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Verify webhook signatures",
    "slug": "verify-webhook-signatures",
    "collectionId": "col_01j9x...",
    "body": "Verify the Standard Webhooks header against the raw request body..."
  }'

# 2. Publish it to your custom domain and AI index
curl -X POST https://api.answel.com/v1/articles/ARTICLE_ID/publish \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
      caption: "Article publication also emits an article.published webhook per language.",
      docsHref: "/docs/api",
      docsLabel: "Explore the Articles API",
    },
    compareTitle: "Help center compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of custom domain, multilingual support, internal docs and plan availability.",
    compareRows: [
      {
        criterion: "Public Help Center",
        answel: `Included in ${planFlat}`,
        intercom: "Included from Essential ($29/seat/mo annual)",
        crisp: "Included from Essentials ($95/mo)",
        chatwoot: "Included from Startups ($19/agent/mo) & Community self-hosted",
      },
      {
        criterion: "Custom domain (help.yourdomain.com)",
        answel: "Included",
        intercom: "Included from Essential",
        crisp: "Included from Essentials ($95/mo)",
        chatwoot: "Included from Startups",
      },
      {
        criterion: "Multilingual articles",
        answel: "Included",
        intercom: "Advanced plan ($85/seat/mo annual)",
        crisp: "Included from Essentials ($95/mo)",
        chatwoot: "Included from Startups",
      },
      {
        criterion: "Internal team-only articles",
        answel: "Included",
        intercom: "Advanced plan ($85/seat/mo annual)",
        crisp: "Included from Essentials ($95/mo)",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "API & MCP article management",
        answel: "Included (REST API + MCP create/update/publish/translate)",
        intercom: "Included (REST API + MCP)",
        crisp: "Included (REST API)",
        chatwoot: "REST API included",
      },
    ],
    compareSources: ["intercomPricing", "intercomDocs", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Does publishing an article automatically train the AI agent?",
        a: "Yes. Published articles are embedded automatically so the AI support agent—and the Visitor Agent for public articles—can retrieve and cite them right away.",
      },
      {
        q: "Can my help center appear inside the chat widget and mobile SDKs?",
        a: "Yes. Both the web widget and the iOS, Android and React Native SDKs include a built-in Help Center tab so users can search and read articles without leaving your app.",
      },
      {
        q: "Do we pay extra for embeddings or search indexing?",
        a: "No. Article embeddings and indexing are included in your workspace plan and never count against your 500 monthly AI replies.",
      },
    ],
    related: ["ai-agent", "chat-widget", "api-mcp"],
    docs: [
      {
        href: "/docs/api",
        label: "API overview",
        description: "Manage collections, articles, translations and stats via REST.",
      },
      {
        href: "/docs/mcp",
        label: "MCP server",
        description: "Let Claude or Cursor search, draft and publish Help Center articles.",
      },
      {
        href: "/docs/guides/ai-agent",
        label: "AI agent",
        description: "See how your articles power grounded answers with source citations.",
      },
    ],
  },

  {
    slug: "tickets",
    group: "support",
    icon: "ticket",
    name: "Tickets",
    menuDescription: "Custom ticket forms in the widget, Kanban and list views, and customer status tracking.",
    eyebrow: "SUPPORT · TICKETS",
    headline: "Tickets for what takes longer.",
    headlineDim: "Tracked by you and your users.",
    summary:
      "Turn any chat into a tracked ticket or collect structured bug and billing requests via custom widget forms—managed in Kanban or list views with full REST API and MCP access.",
    primaryDocsHref: "/docs/api",
    primaryDocsLabel: "Tickets API docs",
    highlights: [
      "Kanban board + list views with priority & status filters",
      "Custom ticket forms inside the web widget & mobile SDKs",
      "Customer-visible ticket statuses & webhook events",
    ],
    seoTitle: "Customer Support Ticketing with Kanban Board & Widget Forms",
    seoDescription:
      "Support ticketing built into your shared inbox and chat widget. Custom ticket forms, Kanban board and list views, priority filters, customer status tracking, webhooks, REST API and MCP.",
    ogSubtitle: "Kanban & list ticket tracking, custom widget forms and live status updates for users.",
    visualTitle: "Structured issue tracking without bolting on a second helpdesk.",
    visualLead:
      "When a chat question requires an engineering investigation or billing fix, escalate it into a ticket with structured fields. Your team works in Kanban or list view while the customer follows progress directly inside the widget.",
    howTitle: "From live chat to structured resolution.",
    howLead: "Collect the fields you need up front and keep customers informed automatically.",
    howSteps: [
      {
        title: "Publish custom ticket forms in the widget",
        body: "Build forms for bug reports, domain setup or billing issues and expose them in the Tickets tab of the web widget and mobile SDKs.",
      },
      {
        title: "Convert any conversation into a ticket",
        body: "Escalating a chat links the conversation and ticket together so teammates have the full context, internal notes and contact metadata in one place.",
      },
      {
        title: "Triage with Kanban board or list views",
        body: "Filter by status, priority and assignee. Add internal comments or public updates that notify the customer immediately.",
      },
      {
        title: "Sync status with your engineering stack",
        body: "Subscribe to ticket.created, ticket.status_changed, ticket.assigned and ticket.commented webhooks, or let agents triage tickets through the REST API and MCP server.",
      },
    ],
    example: {
      kicker: "TICKET AUTOMATION",
      title: "Create or update tickets through the REST API.",
      scenario:
        "Your monitoring alert or backend workflow opens a tracked support ticket linked to a customer contact, then your team or MCP agent adds comments and updates status as the fix rolls out.",
      file: "create-ticket.sh",
      lang: "bash",
      code: `curl -X POST https://api.answel.com/v1/tickets \\
  -H "Authorization: Bearer $ANSWEL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Custom domain SSL verification pending",
    "description": "CNAME points to help.answel.com; certificate issuance requested.",
    "contactId": "ctc_01j9x...",
    "priority": "high"
  }'`,
      caption: "Every ticket mutation emits Standard Webhooks (ticket.created, ticket.status_changed, ticket.commented).",
      docsHref: "/docs/webhooks",
      docsLabel: "Inspect ticket webhook events",
    },
    compareTitle: "Ticketing compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of ticket plan requirements, custom forms and API/webhook support.",
    compareRows: [
      {
        criterion: "Dedicated support ticketing",
        answel: `Included in ${planFlat}`,
        intercom: "Included from Essential ($29/seat/mo annual)",
        crisp: "Plus plan ($295/mo)",
        chatwoot: "Conversations-based inbox (external issue trackers via integrations)",
      },
      {
        criterion: "Custom ticket forms in widget",
        answel: "Included (web widget + iOS, Android, React Native SDKs)",
        intercom: "Included from Essential",
        crisp: "Plus plan ($295/mo)",
        chatwoot: "Not listed as dedicated ticketing on pricing page",
      },
      {
        criterion: "Customer-facing ticket status tab",
        answel: "Included",
        intercom: "Included",
        crisp: "Plus plan ($295/mo)",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "REST API, Webhooks & MCP",
        answel: "Included (tickets CRUD + 4 ticket webhooks + 7 MCP tools)",
        intercom: "Included (REST API + Webhooks + MCP)",
        crisp: "REST API & Webhooks (ticketing on Plus)",
        chatwoot: "REST API & Webhooks for conversations",
      },
    ],
    compareSources: ["intercomPricing", "intercomDocs", "crispPricing", "chatwootPricing", "chatwootDocs"],
    faq: [
      {
        q: "Can customers check their ticket status inside our web or mobile app?",
        a: "Yes. Both the web widget and the iOS, Android and React Native SDKs include a Tickets view where identified users can submit forms and follow status updates.",
      },
      {
        q: "Can AI coding agents like Claude Code or Cursor triage tickets?",
        a: "Yes. The answel MCP server exposes list_tickets, get_ticket, create_ticket, update_ticket, list_ticket_comments, add_ticket_comment and list_ticket_forms.",
      },
      {
        q: "Are tickets an add-on or limited to a higher tier?",
        a: "No. Ticketing, custom forms, Kanban views and ticket webhooks are all included in the single workspace plan.",
      },
    ],
    related: ["shared-inbox", "api-mcp", "mobile-sdks"],
    docs: [
      {
        href: "/docs/api",
        label: "Tickets REST API",
        description: "List, create, update and comment on tickets at /v1/tickets.",
      },
      {
        href: "/docs/webhooks",
        label: "Ticket webhooks",
        description: "React to ticket.created, ticket.status_changed and ticket.commented.",
      },
      {
        href: "/docs/mcp",
        label: "MCP server",
        description: "Triage and comment on tickets directly from Claude, Cursor or VS Code.",
      },
    ],
  },

  /* ======================================================================== */
  /* ENGAGE                                                                   */
  /* ======================================================================== */
  {
    slug: "product-tours",
    group: "engage",
    icon: "cursor",
    name: "Product Tours & Tooltips",
    menuDescription: "Step-by-step walkthroughs with a live CSS picker and contextual UI tooltips.",
    eyebrow: "ENGAGE · TOURS & TOOLTIPS",
    headline: "Guide new users through your UI.",
    headlineDim: "Without shipping a release.",
    summary:
      "Build multi-step product tours and contextual tooltips directly on top of your live pages with a visual CSS selector picker, URL targeting and programmatic launch.",
    primaryDocsHref: "/docs/guides/product-tours",
    primaryDocsLabel: "Product tours docs",
    highlights: [
      "Live visual CSS picker on your real pages",
      "Pointer, Post & Video steps + contextual tooltips",
      "URL patterns, audience rules & AnswelWidget.startTour()",
    ],
    seoTitle: "In-App Product Tours & Contextual Tooltips | No $99 Add-On",
    seoDescription:
      "Build interactive product tours and contextual tooltips on your own web app with a visual CSS picker, page URL rules, audience targeting and JS API—included in one $29/mo plan.",
    ogSubtitle: "Interactive product tours and UI tooltips with a live visual CSS picker, included.",
    visualTitle: "Point at real elements of your app, step by step.",
    visualLead:
      "Highlight buttons, inputs or navigation items with Pointer, Post or Video steps, advance on click or field input, and attach lightweight tooltips on hover, click or scroll into view.",
    howTitle: "Build on your live app, target the right users.",
    howLead: "No separate onboarding tool or second script tag—tours run directly inside the answel widget.",
    howSteps: [
      {
        title: "Pick elements directly on your site",
        body: "Click Edit on Site to open your live page with an authoring toolbar. Hover any element, click to select it, and answel grades the CSS selector quality for stability.",
      },
      {
        title: "Choose Pointer, Post, Video or Tooltip",
        body: "Chain steps across routes, advance automatically when a user clicks the highlighted element or fills a field, and add contextual tooltips triggered on hover, click or visibility.",
      },
      {
        title: "Target by URL, attributes and events",
        body: "Match paths with wildcards (/projects/*), filter by user attributes or event counts, set priority order, and let visitors snooze or replay from the widget's Tours tab.",
      },
      {
        title: "Trigger tours from your own code",
        body: "Call window.AnswelWidget.startTour(tourId) behind a 'Take the tour' button or after a user completes a milestone, and inspect Views, Completed and Dismissed counts.",
      },
    ],
    example: {
      kicker: "PROGRAMMATIC LAUNCH",
      title: "Launch a walkthrough from a button inside your app.",
      scenario:
        "You want returning users to replay your onboarding tour from a Help menu, or start a feature walkthrough right after they unlock a new workspace capability.",
      file: "start-tour.ts",
      lang: "ts",
      code: `// List active tours matching the current visitor and page
const tours = window.AnswelWidget?.getAvailableTours() ?? [];
// [{ id, name, description, status: "new" | "in_progress" | "completed", elementsAvailable }]

// Launch any active tour directly from a button click
function handleStartTour(tourId: string) {
  window.AnswelWidget?.startTour(tourId);
}`,
      caption: "startTour() runs the tour immediately, bypassing page and display-mode gates.",
      docsHref: "/docs/guides/product-tours",
      docsLabel: "Read product tours guide",
    },
    compareTitle: "Product tours & tooltips compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of product tour availability, pricing add-ons and metering.",
    compareRows: [
      {
        criterion: "Interactive Product Tours",
        answel: `Included in ${planFlat} (unmetered)`,
        intercom: "Proactive Support Plus add-on: from $99/workspace/mo (500 msgs/mo, then metered)",
        crisp: "Not listed as dedicated product tours on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "Contextual UI Tooltips",
        answel: "Included (hover, click or in-view triggers)",
        intercom: "Included on core plans (basic banners/tooltips)",
        crisp: "Not listed on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "Visual on-site element picker",
        answel: "Included (with selector quality grading)",
        intercom: "Included with Proactive Support Plus ($99/mo+)",
        crisp: "Not listed on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "REST API status control",
        answel: "Included (list, read, activate, deactivate tours & tooltips)",
        intercom: "REST API available",
        crisp: "—",
        chatwoot: "—",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Are product tour views metered per user?",
        a: "No. Product tours and tooltips are included in your flat workspace plan without per-view or per-message charges.",
      },
      {
        q: "What happens if a target CSS element is missing on a page?",
        a: "If a step's element is not present in the DOM, the widget gracefully skips that step and informs the visitor instead of breaking the tour.",
      },
      {
        q: "Do tours clash with active surveys or outbound popups?",
        a: "No. One tour runs at a time, and outbound posts and surveys automatically wait for a running product tour to finish.",
      },
    ],
    related: ["checklists", "surveys", "chat-widget"],
    docs: [
      {
        href: "/docs/guides/product-tours",
        label: "Product tours guide",
        description: "Step types, visual CSS picker, audience rules and JS API.",
      },
      {
        href: "/docs/guides/tooltips",
        label: "Tooltips guide",
        description: "Pin short hints on hover, click or element visibility.",
      },
      {
        href: "/docs/api",
        label: "REST API",
        description: "Read and activate or deactivate tours and tooltips via /v1/tours.",
      },
    ],
  },

  {
    slug: "checklists",
    group: "engage",
    icon: "checklist",
    name: "Checklists",
    menuDescription: "Onboarding task lists in the messenger that auto-complete on real user events.",
    eyebrow: "ENGAGE · ONBOARDING CHECKLISTS",
    headline: "Onboarding checklists that check themselves off.",
    headlineDim: "Driven by real events.",
    summary:
      "Give new users a clear list of setup tasks inside the messenger's Tasks tab—linked to URLs or product tours and auto-completed when they trigger real events in your app.",
    primaryDocsHref: "/docs/guides/checklists",
    primaryDocsLabel: "Checklists docs",
    highlights: [
      "Lives inside the messenger's Tasks tab",
      "Auto-completes on browser events, server API events or attributes",
      "Task actions launch product tours or open setup URLs",
    ],
    seoTitle: "Event-Driven Onboarding Checklists Inside Your App",
    seoDescription:
      "Create interactive user onboarding checklists in your web widget and React Native SDK. Auto-complete tasks from client or server events, launch product tours and target by audience rules.",
    ogSubtitle: "In-app onboarding checklists that auto-complete from client or server events.",
    visualTitle: "A setup guide that tracks real activation progress.",
    visualLead:
      "Instead of a static to-do list, every checklist task updates automatically when your frontend calls trackEvent() or your backend posts an event to the REST API.",
    howTitle: "Turn signup into activation in four steps.",
    howLead: "No separate onboarding SaaS to maintain—built right into the widget.",
    howSteps: [
      {
        title: "Define setup tasks and actions",
        body: "Add tasks with titles, descriptions and optional click actions: open a specific setup URL or launch an interactive product tour directly.",
      },
      {
        title: "Choose manual, event or attribute completion",
        body: "Let users check off manual tasks, or auto-complete tasks when a specific event fires (like widget_installed) or when a custom contact attribute is set.",
      },
      {
        title: "Target specific user segments",
        body: "Show a checklist only to new workspaces, identified users, or contacts matching custom attribute and event-count audience rules.",
      },
      {
        title: "Track completion from client or server",
        body: "Emit events from the browser with AnswelWidget.trackEvent() or from your backend via POST /v1/contacts/{contactId}/events—progress syncs in real time.",
      },
    ],
    example: {
      kicker: "EVENT COMPLETION",
      title: "Auto-complete a checklist task from your browser or backend.",
      scenario:
        "Your onboarding checklist includes 'Connect your custom domain'. As soon as your server verifies the customer's DNS record, it posts an event so the checklist item checks itself off automatically.",
      file: "complete-checklist-task.sh",
      lang: "bash",
      code: `# From the browser:
# window.AnswelWidget?.trackEvent("domain_verified");

# Or from your backend server:
curl -X POST https://api.answel.com/v1/contacts/CONTACT_ID/events \\
  -H "Authorization: Bearer $ANSWEL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "domain_verified"}'`,
      caption: "Server-side events guarantee tasks complete even when work happens asynchronously.",
      docsHref: "/docs/guides/checklists",
      docsLabel: "Read checklists guide",
    },
    compareTitle: "Checklists compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of in-app onboarding checklists and plan pricing.",
    compareRows: [
      {
        criterion: "In-app onboarding checklists",
        answel: `Included in ${planFlat}`,
        intercom: "Proactive Support Plus add-on: from $99/workspace/mo",
        crisp: "Not listed as dedicated checklists on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "Event & attribute auto-completion",
        answel: "Included (browser SDK + server REST API events)",
        intercom: "Included with Proactive Support Plus ($99/mo+)",
        crisp: "Not listed on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "Launch product tours from tasks",
        answel: "Included",
        intercom: "Included with Proactive Support Plus ($99/mo+)",
        crisp: "Not listed on pricing page",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "REST API status management",
        answel: "Included (/v1/checklists list, read, activate, deactivate, archive)",
        intercom: "REST API available",
        crisp: "—",
        chatwoot: "—",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "Can checklists launch a product tour when clicked?",
        a: "Yes. Any task can be configured with the Launch product tour action (which starts the chosen tour immediately) or the Open URL action.",
      },
      {
        q: "Can I show checklists only to signed-in users?",
        a: "Yes. In Settings > Messenger Home under Messenger Tabs, you can restrict the Tasks tab to identified users or turn it off entirely.",
      },
      {
        q: "Do checklists work in the React Native SDK as well?",
        a: "Yes. The React Native SDK includes the Checklists tab (enabled via enableChecklists) alongside messages, help center, tours and surveys.",
      },
    ],
    related: ["product-tours", "surveys", "outbound"],
    docs: [
      {
        href: "/docs/guides/checklists",
        label: "Checklists guide",
        description: "Completion types, task actions, audience rules and REST routes.",
      },
      {
        href: "/docs/guides/product-tours",
        label: "Product tours",
        description: "Link checklist items straight to interactive walkthroughs.",
      },
      {
        href: "/docs/guides/identify-contacts",
        label: "Identify contacts",
        description: "Set custom attributes and track events for completion rules.",
      },
    ],
  },

  {
    slug: "surveys",
    group: "engage",
    icon: "gauge",
    name: "Surveys",
    menuDescription: "In-app NPS, star ratings, choices and text surveys with CSV export and webhooks.",
    eyebrow: "ENGAGE · IN-APP SURVEYS",
    headline: "Ask users at the right moment.",
    headlineDim: "Read answers next to their profile.",
    summary:
      "Run NPS, star rating, numeric scale, choice and text surveys directly inside your product—triggered by page URL, time delay or real events, with analytics, CSV export and webhooks.",
    primaryDocsHref: "/docs/guides/surveys",
    primaryDocsLabel: "Surveys docs",
    highlights: [
      "NPS, star, emoji, numeric, dropdown, choice & text (up to 12 questions)",
      "Small floating card or Large modal format",
      "Store answers as user attributes + survey.response_completed webhook",
    ],
    seoTitle: "In-App NPS & Product Surveys with Webhooks & API",
    seoDescription:
      "Collect NPS, CSAT, ratings and custom multi-question surveys directly inside your web or React Native app. Trigger on page visit or event, export CSV and stream responses via webhook.",
    ogSubtitle: "In-app NPS, rating and multi-question surveys with analytics, CSV export and webhooks.",
    visualTitle: "Non-intrusive micro-surveys paired with instant NPS breakdowns.",
    visualLead:
      "Display a compact floating card for one-click NPS or a centered modal with a progress bar for deeper feedback. Every response feeds your Analytics tab and can sync directly into contact attributes.",
    howTitle: "Trigger on real product moments, not random blasts.",
    howLead: "Collect feedback right after a user finishes a workflow, without paying per survey display.",
    howSteps: [
      {
        title: "Build up to 12 questions in two formats",
        body: "Combine NPS (0–10), numeric scales, 1–5 star ratings, 3/5 emoji ratings, dropdowns, multiple choice and short or long text, in a Small floating card or Large modal.",
      },
      {
        title: "Trigger by page, delay or live event",
        body: "Show immediately, on URL match (contains, exact or regex), after a delay in seconds, or the instant your app calls AnswelWidget.trackEvent('export_completed').",
      },
      {
        title: "Save answers onto contact profiles",
        body: "Turn on Store as user attribute on any question (for example nps_score) so future segments, tours and campaigns can act on what the customer told you.",
      },
      {
        title: "Analyze, export CSV or stream via webhook",
        body: "Review response rate, completion rate and NPS promoters/passives/detractors over 7, 30 or 90 days, export up to 5,000 responses as CSV, or listen to survey.response_completed.",
      },
    ],
    example: {
      kicker: "EVENT TRIGGER & API",
      title: "Trigger an NPS survey on a milestone and fetch responses by API.",
      scenario:
        "Right after a user completes their first export, fire a client event to display a 2-question NPS survey—then pull completed responses into your warehouse or listen via webhook.",
      file: "trigger-and-read-survey.sh",
      lang: "bash",
      code: `# 1. In your web app, trigger an "On event" survey:
# window.AnswelWidget?.trackEvent("export_completed");

# 2. Fetch completed responses via the REST API:
curl "https://api.answel.com/v1/surveys/SURVEY_ID/responses?since=2026-12-01&status=completed" \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
      caption: "Every completed survey also fires a signed survey.response_completed webhook event.",
      docsHref: "/docs/guides/surveys",
      docsLabel: "Read surveys guide",
    },
    compareTitle: "Surveys compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of survey types, pricing models and response export.",
    compareRows: [
      {
        criterion: "In-app NPS & multi-question surveys",
        answel: `Included in ${planFlat} (unmetered displays)`,
        intercom: "Proactive Support Plus add-on: from $99/workspace/mo (metered per survey shown)",
        crisp: "Post-conversation CSAT (Essentials $95/mo); standalone surveys not listed on pricing page",
        chatwoot: "Post-chat CSAT ratings; standalone multi-question surveys not listed on pricing page",
      },
      {
        criterion: "8 question types + custom attributes",
        answel: "Included (NPS, star, emoji, numeric, dropdown, multi-choice, short/long text)",
        intercom: "Included with Proactive Support Plus ($99/mo+)",
        crisp: "CSAT rating",
        chatwoot: "CSAT rating",
      },
      {
        criterion: "Event-triggered delivery",
        answel: "Included (AnswelWidget.trackEvent)",
        intercom: "Included with Proactive Support Plus ($99/mo+)",
        crisp: "Conversation close trigger",
        chatwoot: "Conversation resolve trigger",
      },
      {
        criterion: "API, CSV export & Webhooks",
        answel: "Included (/v1/surveys/{id}/responses, CSV export, survey.response_completed)",
        intercom: "Included with Proactive Support Plus",
        crisp: "Analytics & API",
        chatwoot: "CSAT reports & API",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing", "chatwootDocs"],
    faq: [
      {
        q: "Does answel charge per survey shown to users?",
        a: "No. Unlike metered engagement add-ons, displaying surveys to your visitors is included in your flat plan at no per-impression cost.",
      },
      {
        q: "Can I control how often a user sees the same survey?",
        a: "Yes. Choose Show once or Show until completed, and optionally set a Start Date and End Date. A completed survey never shows again to that visitor.",
      },
      {
        q: "Can survey answers be sent to Slack or our data warehouse?",
        a: "Yes. Subscribe a webhook endpoint to survey.response_completed, or poll GET /v1/surveys/{surveyId}/responses with a since timestamp.",
      },
    ],
    related: ["product-tours", "outbound", "api-mcp"],
    docs: [
      {
        href: "/docs/guides/surveys",
        label: "Surveys guide",
        description: "Formats, 8 question types, triggers, analytics and REST endpoints.",
      },
      {
        href: "/docs/webhooks",
        label: "Webhooks",
        description: "Subscribe to survey.response_completed events.",
      },
      {
        href: "/docs/guides/identify-contacts",
        label: "Identify contacts",
        description: "Use saved survey answers as custom contact attributes.",
      },
    ],
  },

  {
    slug: "outbound",
    group: "engage",
    icon: "send",
    name: "Outbound & Campaigns",
    menuDescription: "Email campaigns, automated visual Series, in-app banners, push and mobile carousels.",
    eyebrow: "ENGAGE · OUTBOUND & CAMPAIGNS",
    headline: "Reach the right segment.",
    headlineDim: "Over email, in-app and push.",
    summary:
      "Send segmented HTML email campaigns from your own verified domain, automate multi-step Series with wait and branch rules, and publish in-app banners, push notifications and mobile carousels—10,000 campaign emails/month included.",
    primaryDocsHref: "/docs/guides/campaigns",
    primaryDocsLabel: "Campaigns docs",
    highlights: [
      `${formatCount(pricing.includedCampaignEmails)} campaign emails/mo included (packs from ${usd(pricing.emailPacks[0].price)} / 10k)`,
      "Visual Series: email, push, chat, post, carousel, wait, rule & tag",
      "Verified DKIM/DMARC domain + one-click List-Unsubscribe",
    ],
    seoTitle: "Segmented Email Campaigns, Automated Series & In-App Messages",
    seoDescription:
      "Send lifecycle email campaigns, multi-step automated Series, in-app banners, mobile push and carousels to user segments. 10,000 campaign emails/month included in one flat plan.",
    ogSubtitle: "Email campaigns, automated Series, in-app banners and mobile push—10,000 emails/mo included.",
    visualTitle: "Five outbound channels orchestrated in one visual canvas.",
    visualLead:
      "Combine email campaigns, push notifications, proactive chat messages, in-app posts/banners and mobile carousels—or chain them inside a Series with wait timers, yes/no rules, tags and conversion goals.",
    howTitle: "Lifecycle messaging built for deliverability and clarity.",
    howLead: "No hidden per-email markups, no open-tracking spy pixels, and strict suppression handling.",
    howSteps: [
      {
        title: "Verify your own sending domain",
        body: "Add up to 5 sending domains in Settings > Email Domains with three DKIM CNAME records and DMARC. Every campaign includes automatic unsubscribe footers and RFC List-Unsubscribe-Post headers.",
      },
      {
        title: "Target segments with real user data",
        body: "Filter recipients by contact properties, custom attributes or tracked events, and personalize HTML content with variables like {{user.name}} and {{user.plan}}.",
      },
      {
        title: "Automate journeys with visual Series",
        body: "Connect entry triggers, wait blocks (duration, date or event), conditional yes/no rules, tag actions, multi-channel message blocks and exit goals.",
      },
      {
        title: "Respect quotas and suppression lists",
        body: "Permanent bounces, spam complaints and unsubscribes are automatically suppressed workspace-wide, and campaigns emit contact.email_suppressed webhooks so your own systems stay clean.",
      },
    ],
    example: {
      kicker: "PERSONALIZED CAMPAIGN + CONTROL",
      title: "Personalize emails with contact attributes and control status via API.",
      scenario:
        "You send an onboarding follow-up to Pro trial users who have not installed the widget after 48 hours, personalized with contact attributes—and pause or resume active series from your ops tooling.",
      file: "campaign-and-api.sh",
      lang: "bash",
      code: `# Campaign HTML template using contact attributes:
# <p>Hi {{user.name}}, your {{user.plan}} workspace is ready for its first widget install.</p>

# List active series or pause one programmatically via REST API:
curl -X POST https://api.answel.com/v1/series/SERIES_ID/pause \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
      caption: "Campaigns, series, in-app messages and carousels can be read and paused/resumed through /v1.",
      docsHref: "/docs/guides/campaigns",
      docsLabel: "Read campaigns & series guide",
    },
    compareTitle: "Outbound & campaigns compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of included email volume, automated series and in-app messaging.",
    compareRows: [
      {
        criterion: "Segmented email campaigns",
        answel: `${formatCount(pricing.includedCampaignEmails)} emails/mo included in ${planFlat}`,
        intercom: "Bulk emails billed per email sent (add-on)",
        crisp: "Campaigns included from Essentials ($95/mo)",
        chatwoot: "Not listed as email campaigns on pricing page",
      },
      {
        criterion: "Visual multi-step Series",
        answel: "Included (email, push, chat, post, carousel, wait, rule, tag)",
        intercom: "Proactive Support Plus add-on: from $99/workspace/mo",
        crisp: "Workflows / Campaigns from Essentials ($95/mo)",
        chatwoot: "Not listed on pricing page",
      },
      {
        criterion: "In-app banners, posts & mobile carousels",
        answel: "Included (web banners/posts + iOS/RN carousels)",
        intercom: "Basic banners on core; Posts & Carousels in Proactive Support Plus ($99/mo+)",
        crisp: "Triggers & chat popups from Mini/Essentials",
        chatwoot: "Website proactive campaigns",
      },
      {
        criterion: "Extra campaign email pricing",
        answel: `Prepaid packs (valid ${pricing.emailPackValidityMonths} mo): ${usd(pricing.emailPacks[0].price)} / 10k, ${usd(pricing.emailPacks[1].price)} / 50k, ${usd(pricing.emailPacks[2].price)} / 200k`,
        intercom: "Graduated per-message / per-email metering",
        crisp: "Based on CRM profile tier (5k / 50k / 200k)",
        chatwoot: "—",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing"],
    faq: [
      {
        q: "How many campaign emails are included during the 14-day trial?",
        a: `During the cardless ${pricing.trialDays}-day trial, up to ${formatCount(pricing.trialCampaignEmails)} campaign emails are included. Once subscribed, ${formatCount(pricing.includedCampaignEmails)} campaign emails per month are included, with prepaid packs available up to ${formatCount(pricing.maxCampaignEmailsPerMonth)} emails/month.`,
      },
      {
        q: "Does answel inject invisible tracking pixels into campaign emails?",
        a: "No. answel reports Sent, Delivered, Bounced, Complaints and Unsubscribed counts—opens and link clicks are deliberately not tracked.",
      },
      {
        q: "Can a campaign go out partially if I run out of email quota?",
        a: "No. Before anything is dispatched, answel checks your remaining quota and refuses the send cleanly if it requires more emails than available, telling you the exact shortfall.",
      },
    ],
    related: ["checklists", "surveys", "mobile-sdks"],
    docs: [
      {
        href: "/docs/guides/campaigns",
        label: "Campaigns & series guide",
        description: "Domain verification, email campaigns, push, Series blocks and limits.",
      },
      {
        href: "/docs/guides/identify-contacts",
        label: "Identify contacts",
        description: "Populate custom attributes for audience targeting and personalization.",
      },
      {
        href: "/docs/webhooks",
        label: "Suppression webhooks",
        description: "Receive contact.email_suppressed when an address bounces or unsubscribes.",
      },
    ],
  },

  /* ======================================================================== */
  /* MOBILE                                                                   */
  /* ======================================================================== */
  {
    slug: "mobile-sdks",
    group: "mobile",
    icon: "devices",
    name: "Mobile SDKs",
    menuDescription: "Native Swift (iOS), Kotlin (Android) and React Native / Expo SDKs with push support.",
    eyebrow: "MOBILE · NATIVE SDKS",
    headline: "Native support inside your mobile apps.",
    headlineDim: "Swift, Kotlin & React Native.",
    summary:
      "Embed the answel messenger, Help Center, tickets, carousels and push notifications in iOS, Android and React Native apps—using published native SDKs included in your plan.",
    primaryDocsHref: "/docs/sdks/ios",
    primaryDocsLabel: "iOS SDK docs",
    highlights: [
      "iOS SDK: pure Swift, zero 3rd-party deps, SwiftUI & UIKit",
      "Android SDK: Kotlin, Jetpack Compose & Views on Maven Central",
      "React Native & Expo SDK (@answel/react-native-sdk)",
    ],
    seoTitle: "Native iOS, Android & React Native Support SDKs",
    seoDescription:
      "Add in-app customer chat, AI agent, Help Center, tickets, carousels and APNs/FCM push notifications to iOS (Swift), Android (Kotlin) and React Native/Expo apps.",
    ogSubtitle: "Published Swift, Kotlin and React Native SDKs with messenger, help center, tickets and push.",
    visualTitle: "Three real native SDKs—not a fragile WebView wrapper.",
    visualLead:
      "Ship native SwiftUI/UIKit on iOS, Jetpack Compose/Views on Android, or drop in our React Native & Expo component. Each SDK adopts your workspace theme, verifies user identity with HMAC and registers devices for APNs or FCM push.",
    howTitle: "Ship in-app support on iOS, Android and Expo in minutes.",
    howLead: "Published packages ready today via Swift Package Manager, Maven Central and npm.",
    howSteps: [
      {
        title: "iOS SDK (Swift Package Manager)",
        body: "Zero third-party dependencies, iOS 15+, SwiftUI and UIKit support. Add https://github.com/kirako-ai/answel-ios in Xcode, initialize once and call Answel.present().",
      },
      {
        title: "Android SDK (Maven Central)",
        body: "Written in Kotlin with coroutines, Jetpack Compose components, Activity/Fragment launchers and encrypted session storage. Add com.answel:answel-android to Gradle.",
      },
      {
        title: "React Native & Expo SDK (npm)",
        body: "Install @answel/react-native-sdk and wrap your root component in <Answel>. Includes messages, help center, tickets, tours, checklists, in-app messages and surveys.",
      },
      {
        title: "Push notifications & HMAC verification",
        body: "Register APNs or FCM device tokens directly through each SDK so users receive push alerts when your team replies, while verifying identity with the same server-side HMAC.",
      },
    ],
    example: {
      kicker: "SWIFTUI INITIALIZATION",
      title: "Initialize the native iOS SDK and present support anywhere.",
      scenario:
        "Initialize AnswelSDK once at app launch using your Workspace ID and backend URL, then open conversations, tickets or the Help Center from any SwiftUI button.",
      file: "MyApp.swift",
      lang: "swift",
      code: `import SwiftUI
import AnswelSDK

@main
struct MyApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .task {
                    try? await Answel.initialize(
                        workspaceId: "YOUR_WORKSPACE_ID",
                        convexUrl: "YOUR_BACKEND_URL"
                    )
                }
        }
    }
}

// Open messenger, tickets or help center from anywhere:
// Answel.present()
// Answel.presentTickets()
// Answel.presentHelpCenter()`,
      caption: "Android (Kotlin) and React Native / Expo examples are linked below in the SDK docs.",
      docsHref: "/docs/sdks/ios",
      docsLabel: "Read iOS SDK guide",
    },
    compareTitle: "Mobile SDKs compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of native iOS, Android and React Native SDK support and open-source availability.",
    compareRows: [
      {
        criterion: "Native iOS SDK (Swift)",
        answel: "Included (Swift, zero 3rd-party deps, SPM)",
        intercom: "Included (native iOS SDK)",
        crisp: "Included (crisp-sdk-ios)",
        chatwoot: "WebView / community SDKs",
      },
      {
        criterion: "Native Android SDK (Kotlin)",
        answel: "Included (Kotlin, Jetpack Compose & Views, Maven Central)",
        intercom: "Included (native Android SDK)",
        crisp: "Included (crisp-sdk-android)",
        chatwoot: "WebView / community SDKs",
      },
      {
        criterion: "React Native & Expo SDK",
        answel: "Included (@answel/react-native-sdk)",
        intercom: "Included (React Native wrapper)",
        crisp: "Included (crisp-sdk-react-native; Expo dev builds)",
        chatwoot: "Included (@chatwoot/react-native-widget)",
      },
      {
        criterion: "Mobile push notifications (APNs / FCM)",
        answel: "Included on single plan",
        intercom: "Included for support; outbound push in Proactive Support Plus ($99/mo+)",
        crisp: "Included",
        chatwoot: "Supported via FCM/APNs configuration",
      },
      {
        criterion: "Open-source SDK code",
        answel: "Yes (GNU AGPL-3.0 on GitHub)",
        intercom: "Closed binary / proprietary",
        crisp: "SDK repos public; backend closed",
        chatwoot: "Open-source widget wrapper",
      },
    ],
    compareSources: ["intercomDocs", "intercomPricing", "crispDocs", "chatwootDocs"],
    faq: [
      {
        q: "Are the mobile SDKs available today?",
        a: "Yes. The iOS SDK (Swift Package Manager), Android SDK (Maven Central) and React Native / Expo SDK (npm) are all published and included in your plan.",
      },
      {
        q: "Do Allowed Origins block my iOS or Android app?",
        a: "The native iOS and Android SDKs declare themselves as native mobile apps and continue working when Allowed Origins is set for your website. For the React Native SDK, leave Allowed Origins empty as documented in the React Native guide.",
      },
      {
        q: "Do mobile users see the same AI agent and Help Center as web users?",
        a: "Yes. Conversations started in any mobile SDK flow into the same shared inbox, trigger the same AI agent and read the same multilingual Help Center.",
      },
    ],
    related: ["mobile-app", "chat-widget", "outbound"],
    docs: [
      {
        href: "/docs/sdks/ios",
        label: "iOS SDK (Swift)",
        description: "Swift Package Manager setup, SwiftUI/UIKit presentation and APNs push.",
      },
      {
        href: "/docs/sdks/android",
        label: "Android SDK (Kotlin)",
        description: "Maven Central setup, Jetpack Compose/Views and FCM push.",
      },
      {
        href: "/docs/sdks/react-native",
        label: "React Native & Expo SDK",
        description: "Install @answel/react-native-sdk and configure tabs, identity and push.",
      },
    ],
  },

  {
    slug: "mobile-app",
    group: "mobile",
    icon: "smartphone",
    name: "Mobile Admin App",
    menuDescription: "Native iOS and Android inbox app with push notifications. Coming soon to the stores.",
    comingSoon: true,
    eyebrow: "MOBILE · ADMIN APP · COMING SOON",
    headline: "Answer customers from your pocket.",
    headlineDim: "iOS & Android coming soon.",
    summary:
      "The native answel admin app for iOS and Android is built and in store review—giving solo founders and small teams realtime inbox replies, internal notes, snooze and native push notifications.",
    primaryDocsHref: "/docs",
    primaryDocsLabel: "Explore docs",
    highlights: [
      "Coming soon — App Store & Google Play reviews in progress",
      "Direct APNs & FCM push notifications on new chats & AI handoffs",
      "Dark & light Terminal theme, full web inbox live today",
    ],
    seoTitle: "Mobile Admin App for iOS & Android (Coming Soon)",
    seoDescription:
      "Native iOS and Android support inbox app for answel teams with direct APNs/FCM push notifications, internal notes, snooze and AI handoff alerts. Currently in store review; web inbox live today.",
    ogSubtitle: "Native iOS & Android admin inbox app with push notifications—coming soon to the stores.",
    visualTitle: "Built in the same calm Terminal grammar as the web app.",
    visualLead:
      "Every mobile screen uses the same dark-first tokens, Geist typography, mono status indicators and dashed internal notes as app.answel.com—currently awaiting Apple App Store and Google Play approval.",
    howTitle: "What the mobile admin app brings when store reviews clear.",
    howLead: "The full web admin app is responsive and live today; native store releases follow review approval.",
    howSteps: [
      {
        title: "Instant APNs & FCM push notifications",
        body: "Get notified directly on your phone when a customer starts a conversation, replies to an email thread or triggers an AI handoff—with per-workspace notification controls.",
      },
      {
        title: "Reply, add internal notes and snooze",
        body: "Read full contact details and AI review panels, switch between public replies and dashed internal notes, assign teammates, snooze or resolve threads in one tap.",
      },
      {
        title: "Dark by default, light on demand",
        body: "Matches your system or manual theme choice with WCAG AA contrast verified across every status badge and surface.",
      },
      {
        title: "Included in the same workspace plan",
        body: "No separate mobile-app license or higher tier required. Every teammate seat in your workspace gets full web and mobile access as soon as the stores publish.",
      },
    ],
    example: {
      kicker: "WHILE STORES REVIEW",
      title: "Page your phone or Slack today on AI handoffs via webhook.",
      scenario:
        "While the native iOS and Android store listings complete review, you can already get instant mobile alerts on high-priority chats or AI handoffs by subscribing a webhook endpoint to conversation.ai_handoff.",
      file: "handoff-alert-webhook.sh",
      lang: "bash",
      code: `curl https://api.answel.com/v1/webhook-endpoints \\
  -H "Authorization: Bearer $ANSWEL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://ops.yourapp.com/webhooks/answel-handoff",
    "description": "Alert founder on AI handoff or new lead",
    "events": ["conversation.ai_handoff", "lead.captured"]
  }'`,
      caption: "Use the responsive web app at app.answel.com today; native iOS and Android apps will appear here once approved.",
      docsHref: "/docs/webhooks",
      docsLabel: "Set up handoff webhooks",
    },
    compareTitle: "Mobile admin app compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Honest status comparison: answel's mobile admin apps are built and awaiting store publication; competitors' mobile apps are already on the stores.",
    compareRows: [
      {
        criterion: "iOS & Android admin app status",
        answel: "Coming soon (store reviews in progress; web app live today)",
        intercom: "Available on App Store & Google Play",
        crisp: "Available on App Store & Google Play",
        chatwoot: "Available on App Store & Google Play (open-source repo)",
      },
      {
        criterion: "Plan required for mobile admin access",
        answel: `Included in ${planFlat} once published`,
        intercom: "Included from Essential ($29/seat/mo annual)",
        crisp: "Included from Free ($0, 2 seats)",
        chatwoot: "Included from Hacker ($0) & self-hosted",
      },
      {
        criterion: "Direct push notifications",
        answel: "Direct APNs & FCM built in (releasing with store apps)",
        intercom: "Included",
        crisp: "Included",
        chatwoot: "Included (FCM/APNs)",
      },
      {
        criterion: "Open-source mobile app code",
        answel: "Yes (GNU AGPL-3.0 in kirako-ai/answel-source)",
        intercom: "No (closed source)",
        crisp: "No (closed source)",
        chatwoot: "Yes (chatwoot/chatwoot-mobile-app)",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing", "chatwootDocs"],
    faq: [
      {
        q: "Can I use answel from my phone right now?",
        a: "Yes. app.answel.com works in mobile browsers today, and you can route conversation.created or conversation.ai_handoff webhooks to Pushover, Slack, Telegram or email while the native iOS and Android apps complete store review.",
      },
      {
        q: "Why is the mobile admin app marked 'coming soon'?",
        a: "We launched answel without blocking on Apple App Store and Google Play review timelines. As soon as each platform approves the listing, we will remove the coming-soon notice and add the store link.",
      },
      {
        q: "Are the mobile SDKs for my own app also coming soon?",
        a: "No—the iOS, Android and React Native SDKs for embedding answel inside your customers' apps are already published and available today.",
      },
    ],
    related: ["shared-inbox", "mobile-sdks", "open-source"],
    docs: [
      {
        href: "/docs/webhooks",
        label: "Webhooks",
        description: "Trigger custom alerts on conversation.ai_handoff and message.received.",
      },
      {
        href: "/docs/sdks/ios",
        label: "iOS SDK",
        description: "Embed answel inside your own Swift iOS app today.",
      },
      {
        href: "/docs/sdks/android",
        label: "Android SDK",
        description: "Embed answel inside your own Kotlin Android app today.",
      },
    ],
  },

  /* ======================================================================== */
  /* PLATFORM                                                                 */
  /* ======================================================================== */
  {
    slug: "api-mcp",
    group: "platform",
    icon: "mcp",
    name: "API, Webhooks & MCP",
    menuDescription: "OpenAPI 3.1 REST API, Standard Webhooks and a hosted MCP server with 35 tools.",
    eyebrow: "PLATFORM · API, WEBHOOKS & MCP",
    headline: "Built for your code.",
    headlineDim: "Ready for your agents.",
    summary:
      "Operate your support workspace from code or AI agents with a typed OpenAPI 3.1 REST API, signed Standard Webhooks and a first-party hosted MCP server for Claude, ChatGPT, Cursor and VS Code.",
    primaryDocsHref: "/docs/mcp",
    primaryDocsLabel: "MCP server docs",
    highlights: [
      "Hosted MCP server (35 tools, OAuth + scoped API keys)",
      "REST API v1 with OpenAPI 3.1 spec (600 req/min)",
      "Standard Webhooks (HMAC-SHA256, retries, 20 events)",
    ],
    seoTitle: "MCP Server, REST API & Standard Webhooks for Customer Support",
    seoDescription:
      "Connect Claude, ChatGPT, Cursor, VS Code or custom agents to your customer support inbox via answel's hosted MCP server (35 tools), OpenAPI 3.1 REST API and signed Standard Webhooks.",
    ogSubtitle: "Hosted MCP server (35 tools), OpenAPI 3.1 REST API and signed Standard Webhooks.",
    visualTitle: "Let your agents triage support—with scoped permissions and audit logs.",
    visualLead:
      "Connect any Streamable HTTP MCP client to https://mcp.answel.com/mcp with read-only or read-write access. Every MCP tool maps directly to the REST API with identical permissions, rate limits and audit logging.",
    howTitle: "One contract across REST, Webhooks and MCP.",
    howLead: "No scraping, no undocumented private endpoints, no custom webhook crypto to invent.",
    howSteps: [
      {
        title: "Connect MCP in one config block or OAuth flow",
        body: "Point Claude Code, Cursor, VS Code, Codex CLI, T3 Code, Hermes or OpenClaw at https://mcp.answel.com/mcp with a Bearer API key, or connect claude.ai and ChatGPT via OAuth.",
      },
      {
        title: "Scope keys strictly to read or read_write",
        body: "A read key only exposes read tools and GET endpoints; write operations return 403 insufficient_scope. Every key is locked to one workspace and revocable instantly.",
      },
      {
        title: "Build against OpenAPI 3.1 with cursor pagination",
        body: "Fetch GET /v1/openapi.json without authentication to generate typed clients. Enjoy 600 req/min per workspace, Idempotency-Key support and stable error codes.",
      },
      {
        title: "Verify Standard Webhooks with off-the-shelf libraries",
        body: "Subscribe up to 10 HTTPS endpoints to 20 event types (conversations, messages, tickets, leads, surveys, articles). Signatures follow the public Standard Webhooks spec.",
      },
    ],
    example: {
      kicker: "MCP CONFIGURATION",
      title: "Connect Claude Code, Cursor or any remote MCP client.",
      scenario:
        "Add answel to your project's .mcp.json using an environment variable for your scoped API key, then ask your agent to triage open webhook tickets or draft a help article from recent handoffs.",
      file: ".mcp.json",
      lang: "json",
      code: `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": {
        "Authorization": "Bearer \${ANSWEL_API_KEY}"
      }
    }
  }
}`,
      caption: "35 MCP tools across conversations, messages, internal notes, contacts, tickets, articles, translations and saved replies.",
      docsHref: "/docs/mcp",
      docsLabel: "Read MCP server guide",
    },
    compareTitle: "API, Webhooks & MCP compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of first-party MCP servers, REST API specs, webhooks and audit logs.",
    compareRows: [
      {
        criterion: "First-party hosted MCP server",
        answel: "Included (https://mcp.answel.com/mcp, OAuth + API keys, 35 tools)",
        intercom: "Official remote MCP server (mcp.intercom.com/mcp & EU endpoint)",
        crisp: "Official MCP server (api.crisp.chat/mcp/, token auth)",
        chatwoot: "Community / third-party MCP servers (no first-party hosted server listed)",
      },
      {
        criterion: "Public REST API",
        answel: "Included (OpenAPI 3.1 at /v1/openapi.json, 600 req/min)",
        intercom: "Included (REST API)",
        crisp: "Included (REST API)",
        chatwoot: "Included (REST API)",
      },
      {
        criterion: "Signed Webhooks",
        answel: "Included (Standard Webhooks HMAC-SHA256, 20 events, retries)",
        intercom: "Included (Webhooks)",
        crisp: "Included (Webhooks)",
        chatwoot: "Included (Webhooks)",
      },
      {
        criterion: "Audit logs included on base plan",
        answel: `Included in ${planFlat} (CSV/JSON export)`,
        intercom: "Expert plan ($132/seat/mo annual)",
        crisp: "Not listed on base plans (Plus/Enterprise)",
        chatwoot: "Enterprise plan ($99/agent/mo)",
      },
      {
        criterion: "Open-source API & MCP implementation",
        answel: "Yes (GNU AGPL-3.0 on GitHub)",
        intercom: "No (closed backend; MCP repo public)",
        crisp: "No (closed backend)",
        chatwoot: "Open-source core REST API",
      },
    ],
    compareSources: [
      "intercomPricing",
      "intercomDocs",
      "crispPricing",
      "crispDocs",
      "chatwootPricing",
      "chatwootDocs",
    ],
    faq: [
      {
        q: "Can I restrict an AI agent to read-only access?",
        a: "Yes. Create a read-only API key (or grant read scope during OAuth). The MCP server then exposes only read tools so the agent can search and summarize without sending replies or editing articles.",
      },
      {
        q: "Which MCP clients are supported?",
        a: "answel speaks Streamable HTTP across MCP revisions 2025-03-26 through 2026-07-28, working with Claude.ai, Claude Code, ChatGPT, Cursor, VS Code, Codex CLI, T3 Code, Hermes, OpenClaw and any standards-compliant remote MCP client.",
      },
      {
        q: "How do I verify answel webhook signatures?",
        a: "answel follows the public Standard Webhooks specification (webhook-id, webhook-timestamp, webhook-signature with base64 HMAC-SHA256), so you can verify payloads with the official standardwebhooks npm package.",
      },
    ],
    related: ["ai-agent", "tickets", "open-source"],
    docs: [
      {
        href: "/docs/mcp",
        label: "MCP server",
        description: "OAuth and API key setup for Claude, ChatGPT, Cursor, VS Code and more.",
      },
      {
        href: "/docs/api",
        label: "API overview & reference",
        description: "Authentication, cursor pagination, error codes and full OpenAPI 3.1 reference.",
      },
      {
        href: "/docs/webhooks",
        label: "Webhooks",
        description: "All 20 event payloads, Standard Webhooks verification and retries.",
      },
    ],
  },

  {
    slug: "open-source",
    group: "platform",
    icon: "shield",
    name: "Open Source & Self-Hosting",
    menuDescription: "GNU AGPL-3.0, exact deployed code mirrored to GitHub, self-hostable and GDPR-ready.",
    eyebrow: "PLATFORM · OPEN SOURCE & AGPL-3.0",
    headline: "The code we run is public.",
    headlineDim: "Audit it or host it yourself.",
    summary:
      "Every line deployed to answel.com and app.answel.com is published under the GNU AGPL-3.0 at github.com/kirako-ai/answel-source—with no closed-source paywall modules, self-service JSON export and published GDPR safeguards.",
    primaryDocsHref: "/security",
    primaryDocsLabel: "Security & architecture",
    highlights: [
      "GNU AGPL-3.0 · exact deployed code on GitHub",
      "Zero proprietary Enterprise paywall modules",
      "Self-service GDPR JSON export & deletion + published DPA",
    ],
    seoTitle: "Open-Source Customer Messaging (GNU AGPL-3.0) & Self-Hosting",
    seoDescription:
      "Open-source Intercom alternative under GNU AGPL-3.0. Inspect the exact deployed production code on GitHub, self-host on Convex + Next.js, or use managed answel cloud with GDPR export and DPA.",
    ogSubtitle: "GNU AGPL-3.0 open-source customer messaging. Inspect every deploy or self-host.",
    visualTitle: "Managed cloud convenience, zero vendor lock-in.",
    visualLead:
      "Run on answel's managed cloud for one flat monthly price, or clone the public mirror to audit how messages, webhooks and AI requests are processed—and deploy on your own infrastructure whenever you want.",
    howTitle: "Transparent by license, architecture and data ownership.",
    howLead: "No split open-core trap where billing, MCP, AI or audit logs live in a closed repo.",
    howSteps: [
      {
        title: "Every production deploy mirrored to GitHub",
        body: "Whenever production updates, the exact deployed codebase—web app, widget, Convex backend, API, MCP server and mobile SDKs—is published to kirako-ai/answel-source under GNU AGPL-3.0.",
      },
      {
        title: "Zero proprietary add-on code",
        body: "AI agent, Visitor Agent, tours, checklists, surveys, outbound series, MCP server and audit logs all live in the same AGPL-3.0 repository.",
      },
      {
        title: "Self-host on standard TypeScript infrastructure",
        body: "Deploy the Convex backend, Next.js admin app and Vite widget bundle yourself using the repository's self-hosting documentation and setup scripts.",
      },
      {
        title: "Own your data with one-click GDPR export & deletion",
        body: "Export any visitor or your entire workspace as JSON, or delete records from the app or API. Review our published DPA and sub-processors list anytime.",
      },
    ],
    example: {
      kicker: "INSPECT OR SELF-HOST",
      title: "Clone the exact deployed code or export a visitor's data via API.",
      scenario:
        "Audit the production mirror directly from your terminal—or run a self-service GDPR data export for any customer contact through the REST API.",
      file: "inspect-and-export.sh",
      lang: "bash",
      code: `# 1. Clone the exact deployed production codebase (GNU AGPL-3.0)
git clone https://github.com/kirako-ai/answel-source.git
cd answel-source && pnpm install

# 2. Export a contact's full data as JSON from your workspace
curl https://api.answel.com/v1/contacts/CONTACT_ID/export \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
      caption: "Self-service JSON export and deletion are built into both the admin UI and the REST API.",
      docsHref: "/security",
      docsLabel: "Read security & trust page",
    },
    compareTitle: "Open source & data ownership compared with Intercom, Crisp and Chatwoot.",
    compareLead:
      "Objective comparison of source license, self-hosting and data export controls.",
    compareRows: [
      {
        criterion: "Source code license",
        answel: "GNU AGPL-3.0 (entire deployed product)",
        intercom: "Closed source (proprietary)",
        crisp: "Closed source (proprietary)",
        chatwoot: "MIT license for Community core; proprietary license for Enterprise features",
      },
      {
        criterion: "Self-hostable",
        answel: "Yes (all features in public mirror)",
        intercom: "No",
        crisp: "No",
        chatwoot: "Yes (Community free; paid license for Captain AI, SSO, audit logs)",
      },
      {
        criterion: "Managed cloud entry price",
        answel: `${planFlat} (3 seats, all features)`,
        intercom: "From $29/seat/mo annual (Essential)",
        crisp: "Free ($0, 2 seats), Mini $45/mo, Essentials $95/mo, Plus $295/mo",
        chatwoot: "Hacker ($0, 2 agents), Startups $19/agent/mo",
      },
      {
        criterion: "GDPR data export & deletion",
        answel: "Self-service JSON export & deletion + published DPA & sub-processors",
        intercom: "Available (DPA & export tools)",
        crisp: "Available (DPA & export tools)",
        chatwoot: "Available (DPA & export tools)",
      },
    ],
    compareSources: ["intercomPricing", "crispPricing", "chatwootPricing", "chatwootDocs"],
    faq: [
      {
        q: "Is anything in answel closed source?",
        a: "No. Every feature served to customers—chat widget, shared inbox, AI agent, Visitor Agent, help center, tours, surveys, campaigns, REST API, webhooks, MCP server and mobile SDKs—is published in kirako-ai/answel-source under GNU AGPL-3.0.",
      },
      {
        q: "Where does managed answel store data?",
        a: "Managed answel runs on Convex Cloud and AWS Lightsail in the United States, with widget delivery via Cloudflare and filtered error logs stored in the European Union. Full transfer safeguards and sub-processors are published at /dpa and /subprocessors.",
      },
      {
        q: "Can I migrate from managed cloud to self-hosted (or back) later?",
        a: "Yes. Every workspace supports full JSON export of contacts and data, and the managed cloud runs the exact same codebase published in the public GitHub mirror.",
      },
    ],
    related: ["api-mcp", "shared-inbox", "chat-widget"],
    docs: [
      {
        href: "/security",
        label: "Security & source code",
        description: "Hosting, encryption, HMAC verification and public mirror details.",
      },
      {
        href: "/dpa",
        label: "Data Processing Agreement",
        description: "GDPR safeguards, retention periods and transfer mechanisms.",
      },
      {
        href: "/subprocessors",
        label: "Sub-processors",
        description: "Full public list of infrastructure and AI providers.",
      },
    ],
  },
];

export const featurePagesBySlug: Record<FeatureSlug, FeaturePageData> = Object.fromEntries(
  featurePages.map((f) => [f.slug, f])
) as Record<FeatureSlug, FeaturePageData>;

export function getFeaturePage(slug: string): FeaturePageData | undefined {
  return featurePagesBySlug[slug as FeatureSlug];
}

export function getFeaturesByGroup(groupId: FeatureGroupId): FeaturePageData[] {
  return featurePages.filter((f) => f.group === groupId);
}
