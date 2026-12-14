import type { Metadata } from "next";
import Link from "next/link";
import { links, siteUrl } from "@/lib/shared";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { comparedOn, competitors } from "@/lib/competitors";
import { Check, Section } from "@/components/site/section";
import { FounderSpots } from "@/components/site/founder-spots";
import {
  ChatWidgetVisual,
  HelpCenterVisual,
  HeroWorkspaceVisual,
  MobileAdminVisual,
  OnboardingVisual,
  OutboundSeriesVisual,
  SharedInboxVisual,
  SurveysVisual,
  TicketsVisual,
} from "@/components/site/home-visuals";
import {
  AiAgentShowcase,
  DeveloperCodeCards,
  MobileSdkTabs,
} from "@/components/site/home-interactive";

const pageTitle = "answel: chat, shared inbox, help center, tours and AI agent";
const pageDescription =
  "Customer messaging for developers and solo founders. Embeddable chat widget, shared email and chat inbox, AI agent, help center, tickets, product tours, surveys, email campaigns, mobile apps, REST API and MCP server for $29/month.";

export const metadata: Metadata = {
  title: { absolute: pageTitle },
  description: pageDescription,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "answel",
    locale: "en_US",
    url: "/",
    title: pageTitle,
    description: pageDescription,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "answel customer messaging" }],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: ["/og.png"],
  },
};

const overviewItems = [
  {
    href: "#support",
    label: "01 · WIDGET",
    title: "Embeddable chat widget",
    text: "One script tag in a shadow DOM. Takes your colors and speaks 4 languages.",
    accent: true,
  },
  {
    href: "#support",
    label: "02 · INBOX",
    title: "Shared email & chat inbox",
    text: "Answer chat and support emails together with assignments, internal notes and saved replies.",
  },
  {
    href: "#ai-agent",
    label: "03 · AI AGENT",
    title: "AI support & visitor agent",
    text: "Answers from your help center with source links, captures pre-sales leads and hands off to humans.",
    accent: true,
  },
  {
    href: "#knowledge-tickets",
    label: "04 · HELP CENTER",
    title: "Docs on your custom domain",
    text: "Articles, collections, multilingual translations, search engine indexing and stats.",
  },
  {
    href: "#knowledge-tickets",
    label: "05 · TICKETS",
    title: "Tickets with custom forms",
    text: "Collect structured details for complex issues and let customers track status in the widget.",
  },
  {
    href: "#onboarding",
    label: "06 · ONBOARDING",
    title: "Tours, tooltips & checklists",
    text: "Point at real elements of your app, explain features in place and track onboarding tasks.",
  },
  {
    href: "#onboarding",
    label: "07 · SURVEYS",
    title: "In-app NPS & feedback",
    text: "Trigger NPS, ratings and text questions on page visits or events, export CSV or stream via webhook.",
  },
  {
    href: "#outbound",
    label: "08 · OUTBOUND",
    title: "Campaigns & email series",
    text: "Send segmented email campaigns, in-app banners and multi-step automated flows from your domain.",
  },
  {
    href: "#mobile",
    label: "09 · MOBILE",
    title: "Admin apps & native SDKs",
    text: "Reply from iOS and Android with push notifications, and embed native Swift, Kotlin and React Native SDKs.",
  },
  {
    href: "#developers",
    label: "10 · AGENTS",
    title: "REST API, webhooks & MCP",
    text: "Drive your workspace from code or connect Claude, ChatGPT and Cursor to mcp.answel.com.",
    accent: true,
  },
];

const mcpTools = [
  "list_conversations",
  "reply_to_conversation",
  "add_note",
  "create_ticket",
  "search_articles",
  "publish_article",
  "search_contacts",
  "list_saved_replies",
];

const faqItems = [
  {
    q: "What is included in the $29/month plan?",
    a: `Everything answel builds: chat widget, shared email and chat inbox, AI support and visitor agent, help center on your custom domain, tickets, product tours, tooltips, checklists, surveys, in-app messages, email campaigns and series, iOS and Android admin apps, native mobile SDKs, REST API, webhooks and the MCP server. Each workspace includes ${pricing.includedSeats} seats, ${formatCount(pricing.includedAiReplies)} AI replies a month and ${formatCount(pricing.includedCampaignEmails)} campaign emails a month.`,
  },
  {
    q: "How does the 14-day free trial work?",
    a: `Start without a credit card. You get full access to every feature for ${pricing.trialDays} days (up to ${formatCount(pricing.includedAiReplies)} AI replies and ${formatCount(pricing.trialCampaignEmails)} campaign emails during the trial). If you do not subscribe at the end, your workspace switches to read-only, the widget hides itself, and data is deleted ${pricing.deletionAfterDays} days later.`,
  },
  {
    q: "How do extra seats, AI replies and campaign emails work?",
    a: `Extra seats beyond the ${pricing.includedSeats} included cost $${pricing.extraSeat.month}/month (${pricing.extraSeat.month} € in Europe). Beyond the included monthly quotas, you can buy prepaid packs valid for ${pricing.aiPackValidityMonths} months: AI reply packs start at $${pricing.aiPacks[0].price} for ${formatCount(pricing.aiPacks[0].replies)} replies, and campaign email packs start at $${pricing.emailPacks[0].price} for ${formatCount(pricing.emailPacks[0].emails)} emails. Automatic translation and inbox email replies do not count toward those quotas.`,
  },
  {
    q: "Can I connect Claude, ChatGPT or Cursor to my workspace?",
    a: "Yes. Connect any MCP client to https://mcp.answel.com/mcp using a workspace API key (Claude Code, Cursor, VS Code) or OAuth (claude.ai and ChatGPT). You choose read-only or read-and-write access, scoped strictly to one workspace.",
  },
  {
    q: "Is answel open source? Can I self-host it?",
    a: "Yes. answel is licensed under the GNU AGPL-3.0 and the exact code deployed in production is published on GitHub. You can inspect it, audit how your messages are handled, or self-host it on your own Convex and Node infrastructure.",
  },
  {
    q: "Where is data hosted and how is GDPR handled?",
    a: "answel is built and operated by Kirako SASU in Paris, France. The managed cloud runs on Convex Cloud and AWS Lightsail in the United States with Cloudflare for DNS and widget delivery; filtered error reports are stored in the European Union. We publish a Data Processing Agreement with international transfer safeguards, a public sub-processors list with an RSS feed, and self-service JSON export and deletion for any visitor or workspace.",
  },
];

const softwareJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "answel",
  url: siteUrl,
  image: `${siteUrl}/og.png`,
  description: pageDescription,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web, iOS, Android",
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  publisher: {
    "@type": "Organization",
    name: "Kirako SASU",
    url: siteUrl,
  },
  offers: {
    "@type": "Offer",
    price: String(pricing.plan.month),
    priceCurrency: "USD",
    url: `${siteUrl}/pricing`,
    availability: "https://schema.org/InStock",
  },
};

export default function HomePage() {
  const usd = (n: number) => formatPrice(n, "usd");
  const eur = (n: number) => formatPrice(n, "eur");

  const answelCompare = {
    basis: "Per workspace",
    entry: `${usd(pricing.plan.month)}/month (${pricing.includedSeats} seats). Extra seat: ${usd(pricing.extraSeat.month)}/month.`,
    aiAgent: `${formatCount(pricing.includedAiReplies)} AI replies/month included, then packs from ${usd(pricing.aiPacks[0].price)} / ${formatCount(pricing.aiPacks[0].replies)}.`,
    helpCenter: "Included, custom domain & multilingual.",
    toursAndSurveys: "Included (tours, tooltips, checklists, surveys, series).",
    freeTrial: `${pricing.trialDays} days, no card. No free plan.`,
  };

  const compareRows: { key: keyof typeof answelCompare; label: string }[] = [
    { key: "basis", label: "Pricing basis" },
    { key: "entry", label: "Plans" },
    { key: "aiAgent", label: "AI agent" },
    { key: "helpCenter", label: "Help center" },
    { key: "toursAndSurveys", label: "Tours & surveys" },
    { key: "freeTrial", label: "Free trial" },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }}
      />

      {/* HERO */}
      <section className="site-container flex flex-col items-center gap-5 pt-12 pb-10 text-center md:pt-16 md:pb-12">
        <p className="rounded-full border border-a-line px-3.5 py-1.5 font-mono text-[11px] tracking-[0.08em] text-a-muted sm:text-xs">
          CUSTOMER MESSAGING · OPEN SOURCE · BUILT FOR AGENTS
        </p>
        <h1 className="max-w-[920px] text-[40px] leading-[1.02] font-medium tracking-[-0.045em] sm:text-[56px] md:text-[68px]">
          Customer support, onboarding and AI agent in one tool.
        </h1>
        <p className="max-w-[700px] text-base text-a-muted sm:text-lg">
          answel gives developers and solo founders a chat widget, shared email and chat inbox, AI
          agent, help center, tickets, product tours, surveys and email campaigns, all drivable by
          REST API and MCP.
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-3">
          <a href={links.signup} className="site-btn-primary">
            Start {pricing.trialDays}-day free trial
          </a>
          <Link href="/docs" className="site-btn-secondary">
            Read the docs
          </Link>
        </div>
        <p className="font-mono text-[11px] text-a-muted sm:text-xs">
          NO CARD REQUIRED · {usd(pricing.plan.month)}/MONTH ({eur(pricing.plan.month)} IN EUROPE) ·{" "}
          {pricing.includedSeats} SEATS · {formatCount(pricing.includedAiReplies)} AI REPLIES ·{" "}
          {formatCount(pricing.includedCampaignEmails)} CAMPAIGN EMAILS
        </p>
      </section>

      {/* HERO PRODUCT VISUAL */}
      <section className="site-container pb-16 md:pb-24">
        <HeroWorkspaceVisual />
        <ol
          aria-label="How answel connects your app, AI agent and team"
          className="mt-8 flex flex-wrap items-center justify-center gap-y-2 font-mono text-[11px] text-a-muted"
        >
          {[
            "YOUR SITE & APPS",
            "ANSWEL WIDGET & SDKS",
            "AI AGENT + HELP CENTER",
            "INBOX · WEB · IOS · ANDROID · MCP",
          ].map((step, i) => (
            <li key={step} className="flex items-center">
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className="w-5 border-t border-dashed border-a-strong sm:w-8"
                />
              )}
              <span
                className={`rounded-[10px] px-3 py-2 ${
                  i === 1
                    ? "border border-a-accent text-a-accent"
                    : "border border-dashed border-a-strong"
                }`}
              >
                {step}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* 01 · PRODUCT OVERVIEW GRID */}
      <Section
        id="product"
        label="01 · What answel does"
        title="Everything you need to talk to your users, in one product."
        intro="Replace separate chat, help desk, knowledge base, onboarding tour, survey and email campaign tools with one install and one flat bill. Click any area to jump to it."
      >
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line sm:grid-cols-2 lg:grid-cols-5">
          {overviewItems.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="group flex flex-col gap-2 bg-a-bg p-5 transition-colors hover:bg-a-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-a-accent"
            >
              <span
                className={`font-mono text-[11px] ${
                  item.accent ? "text-a-accent" : "text-a-muted"
                }`}
              >
                {item.label}
              </span>
              <h3 className="text-[15px] font-medium text-a-text group-hover:text-a-accent">
                {item.title}
              </h3>
              <p className="text-xs leading-relaxed text-a-muted">{item.text}</p>
            </a>
          ))}
        </div>
      </Section>

      {/* 02 · EMBEDDABLE CHAT WIDGET & SHARED INBOX */}
      <Section
        id="support"
        label="02 · Chat widget & shared inbox"
        title="One widget on your site. Chat and email in one inbox."
        intro="The widget stays neutral and takes your brand colors in an isolated shadow DOM. On your side, chat messages and forwarded support emails arrive in the same shared inbox."
      >
        <div className="grid min-w-0 gap-8 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs text-a-accent">EMBEDDABLE CHAT WIDGET</p>
              <h3 className="text-2xl font-medium tracking-[-0.02em]">
                Installs with one script tag. Matches your product.
              </h3>
              <p className="text-sm text-a-muted">
                Connects on demand so it does not hold open sockets on idle pages. Speaks English,
                French, Spanish and German automatically, verifies signed-in users with HMAC-SHA256
                and enforces your allowed origins.
              </p>
            </div>
            <ChatWidgetVisual />
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs text-a-muted">SHARED INBOX</p>
              <h3 className="text-2xl font-medium tracking-[-0.02em]">
                Email and chat together, built for small teams.
              </h3>
              <p className="text-sm text-a-muted">
                Forward your support address to answel and reply from your verified domain in the
                same thread. Assign owners, write internal notes with @mentions, insert saved
                replies, search full history and resolve in bulk.
              </p>
            </div>
            <SharedInboxVisual />
            <ul className="grid gap-2 text-sm text-a-muted sm:grid-cols-2">
              {[
                "Inbound and outbound email channel",
                "Assignment, snooze and bulk actions",
                "Internal notes with teammate @mentions",
                "Saved replies and full-text search",
              ].map((feat) => (
                <li key={feat} className="flex gap-2">
                  <Check />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 03 · AI SUPPORT AGENT & PRE-SALES VISITOR AGENT */}
      <Section id="ai-agent" className="!grid items-center gap-10 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <p className="answel-label">03 · AI agent</p>
          <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
            Answers from your docs. Hands off to a human when it should.
          </h2>
          <p className="text-a-muted">
            For signed-in users, the AI agent searches your help center, cites the exact source
            article and escalates to your team on request or sensitive topics. For website visitors
            who have not signed up yet, the visitor agent answers pre-sales questions, captures the
            lead, shares your booking link and sends the transcript to your CRM by webhook.
          </p>
          <ol className="mt-1 flex flex-col text-sm">
            {[
              `${formatCount(pricing.includedAiReplies)} AI replies a month included across both agents, then prepaid packs.`,
              "Two-way automatic conversation translation included at no extra cost.",
              "API key supplied by answel. Nothing to configure or bill separately.",
              "Deterministic handoff to your team, with conversation.ai_handoff webhook.",
            ].map((item, i) => (
              <li key={item} className="flex gap-3 border-t border-a-line py-3 last:border-b">
                <span className="w-7 shrink-0 font-mono text-a-muted">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-4 pt-1 font-mono text-xs">
            <Link href="/docs/guides/ai-agent" className="text-a-accent underline underline-offset-2">
              AI AGENT DOCS →
            </Link>
            <Link
              href="/docs/guides/visitor-agent"
              className="text-a-muted underline underline-offset-2 hover:text-a-text"
            >
              VISITOR AGENT DOCS →
            </Link>
          </div>
        </div>
        <AiAgentShowcase />
      </Section>

      {/* 04 · HELP CENTER & TICKETS */}
      <Section
        id="knowledge-tickets"
        label="04 · Help center & tickets"
        title="Self-serve docs on your domain. Structured tickets when work takes time."
        intro="Publish a clean, search-indexed help center that powers your AI agent, and convert complex requests into tracked tickets with custom intake forms."
      >
        <div className="grid min-w-0 gap-8 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs text-a-muted">HELP CENTER</p>
              <h3 className="text-2xl font-medium tracking-[-0.02em]">
                Articles, collections and custom domains.
              </h3>
              <p className="text-sm text-a-muted">
                Organize documentation into collections, publish translations in multiple languages
                on your own domain (like help.yourdomain.com), track views and helpfulness, and feed
                every published article straight into your AI agent.
              </p>
            </div>
            <HelpCenterVisual />
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs text-a-muted">TICKETS & FORMS</p>
              <h3 className="text-2xl font-medium tracking-[-0.02em]">
                Capture the right fields up front.
              </h3>
              <p className="text-sm text-a-muted">
                Build custom ticket forms for bug reports, billing requests or domain setup. Turn
                any chat into a ticket, add internal comments or customer replies, and let users
                follow ticket status directly inside the widget.
              </p>
            </div>
            <TicketsVisual />
          </div>
        </div>
      </Section>

      {/* 05 · PRODUCT TOURS, TOOLTIPS, CHECKLISTS, IN-APP MESSAGES & SURVEYS */}
      <Section
        id="onboarding"
        label="05 · Onboarding & feedback"
        title="Guide users inside your app and measure what lands."
        intro="Build product tours, tooltips, checklists, in-app banners and NPS surveys right from answel, using a visual element picker on your live pages. No redeploy required."
      >
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-[680px]">
                <p className="font-mono text-xs text-a-accent">
                  TOURS · TOOLTIPS · CHECKLISTS · IN-APP MESSAGES
                </p>
                <h3 className="mt-1 text-2xl font-medium tracking-[-0.02em]">
                  Point at real UI elements, auto-complete tasks on events.
                </h3>
              </div>
              <div className="flex flex-wrap gap-4 font-mono text-xs">
                <Link
                  href="/docs/guides/product-tours"
                  className="text-a-accent underline underline-offset-2"
                >
                  TOURS →
                </Link>
                <Link
                  href="/docs/guides/tooltips"
                  className="text-a-muted underline underline-offset-2 hover:text-a-text"
                >
                  TOOLTIPS →
                </Link>
                <Link
                  href="/docs/guides/checklists"
                  className="text-a-muted underline underline-offset-2 hover:text-a-text"
                >
                  CHECKLISTS →
                </Link>
              </div>
            </div>
            <OnboardingVisual />
          </div>

          <div className="flex flex-col gap-4 pt-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-[680px]">
                <p className="font-mono text-xs text-a-muted">SURVEYS & NPS</p>
                <h3 className="mt-1 text-2xl font-medium tracking-[-0.02em]">
                  Ask at the exact moment, read scores alongside each user.
                </h3>
              </div>
              <Link
                href="/docs/guides/surveys"
                className="font-mono text-xs text-a-accent underline underline-offset-2"
              >
                SURVEYS DOCS →
              </Link>
            </div>
            <SurveysVisual />
          </div>
        </div>
      </Section>

      {/* 06 · OUTBOUND CAMPAIGNS & EMAIL SERIES */}
      <Section
        id="outbound"
        label="06 · Outbound & email series"
        title="Reach the right segment by email, push or in-app post."
        intro={`Send one-off email announcements or multi-step automated series triggered by user events and attributes. ${formatCount(pricing.includedCampaignEmails)} campaign emails a month are included from your own verified domain.`}
      >
        <OutboundSeriesVisual />
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-a-line pt-6 text-sm text-a-muted">
          <p>
            Supports email campaigns, mobile push campaigns, visual series with waits, rules and
            goals, plus web banners and mobile carousels.
          </p>
          <Link
            href="/docs/guides/campaigns"
            className="shrink-0 font-mono text-xs text-a-accent underline underline-offset-2"
          >
            CAMPAIGNS & SERIES DOCS →
          </Link>
        </div>
      </Section>

      {/* 07 · MOBILE ADMIN APP & NATIVE SDKS */}
      <Section
        id="mobile"
        label="07 · Mobile apps & native SDKs"
        title="Answer from your phone. Ship native messaging in iOS, Android and React Native."
        intro="Keep support moving with the answel admin app for iOS and Android (with direct APNs and FCM push notifications), and embed our native SDKs in your own mobile apps."
      >
        <div className="grid min-w-0 items-center gap-8 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="flex flex-col gap-4">
            <MobileAdminVisual />
            <p className="text-center font-mono text-[11px] text-a-muted">
              ANSWEL ADMIN APP · IOS &amp; ANDROID · NATIVE PUSH
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs text-a-muted">NATIVE MOBILE SDKS</p>
              <h3 className="text-2xl font-medium tracking-[-0.02em]">
                Swift, Kotlin and React Native. No webview hacks.
              </h3>
              <p className="text-sm text-a-muted">
                Every SDK renders the messenger, AI agent, tickets and help center natively,
                identifies users with HMAC verification, tracks custom events and delivers push
                notifications directly through APNs and FCM.
              </p>
            </div>
            <MobileSdkTabs />
          </div>
        </div>
      </Section>

      {/* 08 · BUILT FOR AGENTS: REST API, WEBHOOKS & MCP */}
      <Section
        id="developers"
        label="08 · Built for developers & agents"
        title="Drive answel from your code, or hand it to an AI agent."
        intro="A complete REST API with an OpenAPI 3.1 spec, signed Standard Webhooks with retries and a remote MCP server at mcp.answel.com. Connect Claude, ChatGPT or Cursor in seconds."
      >
        <DeveloperCodeCards />

        <div className="rounded-2xl border border-dashed border-a-strong bg-a-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 font-mono text-xs">
            <span className="text-a-accent">MCP TOOLS AVAILABLE OUT OF THE BOX</span>
            <span className="text-a-muted">600 REQ/MIN · IDEMPOTENCY KEYS · AUDIT LOGGED</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {mcpTools.map((tool) => (
              <code
                key={tool}
                className="rounded-[6px] border border-a-line bg-a-bg px-2.5 py-1 font-mono text-xs text-a-text"
              >
                {tool}
              </code>
            ))}
          </div>
        </div>
      </Section>

      {/* 09 · OPEN SOURCE, CLOUD HOSTING, DATA & COMPLIANCE */}
      <Section
        id="open-source"
        label="09 · Open source, hosting & compliance"
        title="Public AGPL-3.0 code. Managed cloud or self-hosted. Clear data practices."
        intro="Inspect the exact code that runs in production, host it yourself under AGPL-3.0 or let us run it for you, with transparent legal and GDPR documentation."
      >
        <div className="grid min-w-0 gap-5 md:grid-cols-2">
          <article className="flex flex-col gap-4 rounded-2xl border border-a-line bg-a-surface p-6 md:p-8">
            <p className="font-mono text-xs text-a-accent">OPEN SOURCE &amp; HOSTING</p>
            <h3 className="text-2xl font-medium tracking-[-0.02em]">
              AGPL-3.0 code on GitHub. Cloud hosted or self-hostable.
            </h3>
            <ul className="flex flex-col gap-2.5 text-sm text-a-muted">
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Every production deployment is published to GitHub under the GNU AGPL-3.0 license,
                  linked directly from the app and widget.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Managed cloud runs on Convex Cloud, AWS Lightsail and Cloudflare CDN, with live
                  uptime monitoring on status.answel.com.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Prefer full control? Self-host the published codebase on your own infrastructure
                  with zero feature lock-in.
                </span>
              </li>
            </ul>
            <div className="mt-auto flex flex-wrap gap-3 pt-2">
              <a href={links.github} className="site-btn-secondary font-mono !text-xs">
                VIEW SOURCE ON GITHUB →
              </a>
              <Link href="/security" className="site-btn-secondary font-mono !text-xs">
                SECURITY
              </Link>
            </div>
          </article>

          <article className="flex flex-col gap-4 rounded-2xl border border-a-line bg-a-surface p-6 md:p-8">
            <p className="font-mono text-xs text-a-muted">DATA &amp; COMPLIANCE</p>
            <h3 className="text-2xl font-medium tracking-[-0.02em]">
              Built in France, EU-friendly documentation and full data portability.
            </h3>
            <ul className="flex flex-col gap-2.5 text-sm text-a-muted">
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Operated by Kirako SASU (Paris, France) with a published Data Processing Agreement
                  covering international transfer safeguards.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Public sub-processors page with an RSS change feed. Error reports are stripped of
                  visitor PII and stored in the EU.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check />
                <span>
                  Export any visitor or your entire workspace as JSON, or delete it permanently from
                  the app at any time. Zero tracking cookies on answel.com.
                </span>
              </li>
            </ul>
            <div className="mt-auto flex flex-wrap gap-4 pt-2 font-mono text-xs">
              <Link href="/dpa" className="text-a-accent underline underline-offset-2">
                DPA →
              </Link>
              <Link href="/subprocessors" className="text-a-accent underline underline-offset-2">
                SUB-PROCESSORS →
              </Link>
              <Link href="/privacy" className="text-a-muted underline underline-offset-2 hover:text-a-text">
                PRIVACY →
              </Link>
            </div>
          </article>
        </div>
      </Section>

      {/* 10 · PRICING SUMMARY */}
      <Section
        id="pricing"
        label="10 · Pricing"
        title="One plan. Everything included."
        intro={`No feature gates, no sales calls and no surprise per-resolution AI fees. Try every feature free for ${pricing.trialDays} days without a card.`}
      >
        <div className="grid min-w-0 gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-2xl border border-a-line bg-a-surface p-6 md:p-8">
            <div className="flex items-center justify-between gap-2">
              <p className="answel-label">STANDARD PLAN</p>
              <span className="rounded-[6px] border border-a-line px-2 py-0.5 font-mono text-[11px] text-a-muted">
                PER WORKSPACE
              </span>
            </div>
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-[52px] leading-none font-medium tracking-[-0.04em] sm:text-[60px]">
                {usd(pricing.plan.month)}
              </span>
              <span className="text-a-muted">
                / month, excl. tax ({eur(pricing.plan.month)} in Europe)
              </span>
            </p>
            <ul className="grid gap-2 text-sm text-a-muted sm:grid-cols-2">
              {[
                `All features included`,
                `${pricing.includedSeats} seats (+${usd(pricing.extraSeat.month)}/extra)`,
                `${formatCount(pricing.includedAiReplies)} AI replies / month`,
                `${formatCount(pricing.includedCampaignEmails)} campaign emails / month`,
                `Prepaid AI & email packs`,
                `Yearly: ${usd(pricing.plan.year)} (2 months free)`,
              ].map((line) => (
                <li key={line} className="flex gap-2">
                  <Check />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap gap-3 pt-2">
              <Link href="/pricing" className="site-btn-secondary">
                Full pricing &amp; packs
              </Link>
              <a href={links.signup} className="site-btn-secondary">
                Start free trial
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-5 rounded-2xl border border-a-accent p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent">FOUNDER PRICE</p>
              <FounderSpots />
            </div>
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-[52px] leading-none font-medium tracking-[-0.04em] sm:text-[60px]">
                {usd(pricing.founder.month)}
              </span>
              <span className="text-a-muted">
                / month, excl. tax ({eur(pricing.founder.month)} in Europe)
              </span>
            </p>
            <p className="text-sm text-a-muted">
              Available for the first {pricing.founder.slots} paying workspaces ({usd(pricing.founder.year)}
              /year on annual billing). Yours for as long as you stay subscribed. Applies to the
              base plan; extra seats and prepaid packs stay at standard rates.
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-4 pt-2">
              <a href={links.signup} className="site-btn-primary">
                Claim founder price
              </a>
              <span className="font-mono text-xs text-a-muted">
                {pricing.trialDays} DAYS FREE · NO CARD
              </span>
            </div>
          </div>
        </div>
      </Section>

      {/* 11 · FACTUAL COMPARISON */}
      <Section
        id="compare"
        label="11 · Compare"
        title="How answel compares with Intercom, Crisp and Chatwoot."
        intro={`Every figure below comes directly from each vendor's public pricing page, read on ${comparedOn}, in US dollars excluding tax.`}
      >
        <div
          className="overflow-x-auto rounded-2xl border border-a-line"
          tabIndex={0}
          aria-label="Pricing and feature comparison between answel, Intercom, Crisp and Chatwoot"
        >
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <caption className="sr-only">
              Factual comparison of answel, Intercom, Crisp and Chatwoot as of {comparedOn}
            </caption>
            <thead>
              <tr className="border-b border-a-line">
                <th
                  scope="col"
                  className="w-[150px] p-4 font-mono text-[11px] font-medium text-a-muted"
                >
                  AS OF {comparedOn.toUpperCase()}
                </th>
                <th scope="col" className="bg-a-surface p-4 text-base font-medium text-a-accent">
                  answel
                </th>
                {competitors.map((c) => (
                  <th key={c.name} scope="col" className="p-4 text-base font-medium">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {compareRows.map((row) => (
                <tr key={row.key} className="border-b border-a-line last:border-b-0">
                  <th
                    scope="row"
                    className="p-4 align-top font-mono text-[11px] font-medium text-a-muted uppercase"
                  >
                    {row.label}
                  </th>
                  <td className="bg-a-surface p-4 align-top text-a-text">
                    {answelCompare[row.key]}
                  </td>
                  {competitors.map((c) => (
                    <td key={c.name} className="p-4 align-top text-a-muted">
                      {c[row.key as keyof typeof c]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-a-muted">
          <p>
            Sources ({comparedOn}):{" "}
            {competitors.map((c, i) => (
              <span key={c.name}>
                <a
                  href={c.pricingUrl}
                  className="text-a-accent underline underline-offset-2"
                  rel="noopener"
                >
                  {c.name}
                </a>
                {i < competitors.length - 1 ? ", " : "."}
              </span>
            ))}{" "}
            Check each vendor&apos;s page for current pricing.
          </p>
          <Link href="/compare" className="font-mono text-xs text-a-accent underline underline-offset-2">
            FULL COMPARISON →
          </Link>
        </div>
      </Section>

      {/* 12 · FAQ */}
      <Section id="faq" className="!grid gap-10 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex flex-col gap-3">
          <p className="answel-label">12 · FAQ</p>
          <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
            Questions, answered.
          </h2>
          <p className="text-a-muted">
            Still have a question? Write to{" "}
            <a href={links.support} className="text-a-accent underline underline-offset-2">
              {links.supportEmail}
            </a>{" "}
            or read the{" "}
            <Link href="/docs" className="text-a-accent underline underline-offset-2">
              documentation
            </Link>
            .
          </p>
        </div>
        <dl className="flex flex-col">
          {faqItems.map((item) => (
            <div
              key={item.q}
              className="flex flex-col gap-1.5 border-t border-a-line py-5 last:border-b"
            >
              <dt className="font-medium text-a-text">{item.q}</dt>
              <dd className="text-sm leading-relaxed text-a-muted">{item.a}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* 13 · FINAL CTA */}
      <section className="border-t border-a-line">
        <div className="site-container py-16 md:py-24">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-a-accent bg-a-surface p-7 sm:p-10 md:flex-row md:items-center">
            <div className="flex max-w-[600px] flex-col gap-2">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent">
                READY IN TWO MINUTES
              </p>
              <h2 className="text-[28px] leading-[1.1] font-medium tracking-[-0.035em] sm:text-[36px]">
                Ship chat, help center, tours and AI support today.
              </h2>
              <p className="text-sm text-a-muted sm:text-base">
                {pricing.trialDays}-day free trial with no credit card. One script tag to install,{" "}
                {usd(pricing.plan.month)}/month per workspace after.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href={links.signup} className="site-btn-primary">
                Start free trial
              </a>
              <Link href="/docs/quickstart" className="site-btn-secondary">
                Quickstart guide
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
