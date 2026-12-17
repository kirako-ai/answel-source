import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { links, siteUrl, supportReplyPromise } from "@/lib/shared";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { comparedOn, competitors } from "@/lib/competitors";
import { Check } from "@/components/site/section";
import { FounderSpots } from "@/components/site/founder-spots";
import { PricingCalculator } from "@/components/site/pricing-calculator";
import { CompareScoreboardSummary } from "@/components/site/compare-matrix";
import { McpShowcase } from "@/components/site/mcp-showcase";
import { PromoPrice } from "@/components/site/promo-price";
import { ReferenceNote } from "@/components/site/reference-price";
import {
  HeroProductStage,
  HelpCenterMiniPreview,
  TicketsKanbanMiniPreview,
} from "@/components/site/hero-product-stage";
import { AiPlaygroundDemo, InboxShowcaseDemo } from "@/components/site/features-interactive";
import {
  CodeTabs,
  HomeEffects,
  LiveWidgetButton,
  NpsDemo,
  OnboardingDemo,
  StageSwitch,
  WidgetColors,
} from "@/components/site/home-interactive";
import { Shot } from "@/components/site/home/shots";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { Highlight } from "@/components/site/home/highlight";
import { ArchitectureDiagram, SeriesDiagram } from "@/components/site/home/figures";
import {
  BookIcon,
  ChatIcon,
  CursorIcon,
  GaugeIcon,
  GithubIcon,
  InboxIcon,
  KotlinIcon,
  ReactIcon,
  SendIcon,
  ShieldIcon,
  SwiftIcon,
  TicketIcon,
} from "@/components/site/home/icons";

/*
 * Home page, direction C in dark (decision of 2026-12-14, docs/decisions/
 * 2026-12-14-homepage-direction-c-sombre.md), refined by the ten improvements of
 * docs/design/homepage-improvements-2026-12-14.md: the product above the fold, an architectural
 * light system, living demos, code highlighted at build time. Same content scope as before.
 */

const pageTitle = "answel: talk to your users, ship the rest";
const pageDescription =
  "A chat widget, a shared inbox for chat and email, a help center, and an AI agent that answers from it. One script tag, one plan, code on GitHub.";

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

/*
 * "Works with": only integrations documented in content/docs, each linked to its page, with the
 * brand's official logo and its name (decision of 2026-12-14 and its amendment,
 * docs/decisions/2026-12-14-logos-homepage.md). Logos state compatibility, never a customer.
 */
const logo = (name: string) => `/logos/${name}`;
const themed = (name: string) => ({ onDark: logo(`${name}-on-dark.svg`), onLight: logo(`${name}-on-light.svg`) });

const worksWith: { name: string; href: string; title: string; mark: BrandMark }[] = [
  { name: "Claude", href: "/docs/mcp#claude-code", title: "Claude Code and claude.ai, through the MCP server", mark: { src: logo("claude.svg"), size: 25 } },
  { name: "ChatGPT", href: "/docs/mcp#claudeai-and-chatgpt", title: "ChatGPT, through the MCP server", mark: { src: themed("openai"), size: 39 } },
  { name: "Cursor", href: "/docs/mcp#cursor", title: "Cursor, through the MCP server", mark: { src: themed("cursor"), size: 24 } },
  { name: "VS Code", href: "/docs/mcp#vs-code", title: "VS Code, through the MCP server", mark: { src: logo("vscode.svg"), size: 22 } },
  { name: "iOS", href: "/docs/sdks/ios", title: "Native iOS SDK in Swift", mark: { src: themed("apple"), size: 22 } },
  { name: "Android", href: "/docs/sdks/android", title: "Native Android SDK in Kotlin", mark: { src: logo("android.svg"), size: 28 } },
  { name: "React Native", href: "/docs/sdks/react-native", title: "React Native SDK", mark: { src: logo("react-native.svg"), size: 28 } },
  { name: "HTML", href: "/docs/quickstart#add-the-script-tag", title: "One script tag on any website", mark: { src: logo("html5.svg"), size: 21 } },
  { name: "React", href: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs", title: "Widget in a React app", mark: { src: themed("react"), size: 28 } },
  { name: "Vue", href: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs", title: "Widget in a Vue app", mark: { src: logo("vue.svg"), size: 25 } },
  { name: "Next.js", href: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs", title: "Widget in a Next.js app", mark: { src: logo("nextjs.svg"), size: 20 } },
  { name: "OpenAPI 3.1", href: "/docs/api", title: "REST API described in OpenAPI 3.1", mark: { src: logo("openapi.png"), size: 23 } },
  { name: "Standard Webhooks", href: "/docs/webhooks", title: "Webhooks signed with Standard Webhooks", mark: { src: logo("standard-webhooks.svg"), size: 35 } },
];

const faqItems = [
  {
    q: "What is included in the plan?",
    a: `Everything answel builds: chat widget, shared email and chat inbox, AI support and visitor agent, help center on your custom domain, tickets, product tours, tooltips, checklists, surveys, in-app messages, email campaigns and series, native mobile SDKs, and soon the iOS and Android admin apps, REST API, webhooks and the MCP server. Each workspace includes ${pricing.includedSeats} seats, ${formatCount(pricing.includedAiReplies)} AI replies a month and ${formatCount(pricing.includedCampaignEmails)} campaign emails a month. Founder price is $${pricing.founder.month}/month (instead of $${pricing.plan.month}) until ${pricing.founder.endsAtLabel}.`,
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
    a: "Yes. Connect Claude, ChatGPT, Cursor or any remote MCP client to https://mcp.answel.com/mcp using OAuth or a scoped workspace API key. You choose read-only or read-and-write access, scoped strictly to one workspace.",
  },
  {
    q: "Is answel open source? Can I self-host it?",
    a: "Yes. answel is licensed under the GNU AGPL-3.0 and the exact code deployed in production is published on GitHub. You can inspect it, audit how your messages are handled, or self-host it on your own infrastructure.",
  },
  {
    q: "Where is data hosted and how is GDPR handled?",
    a: "answel is built and operated by Kirako in Paris, France. We publish a Data Processing Agreement with international transfer safeguards, a public sub-processors list with an RSS feed, and self-service JSON export and deletion for any visitor or workspace. Filtered error reports are stored in the European Union.",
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
    name: "Kirako",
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

const usd = (n: number) => formatPrice(n, "usd");

// The live support widget is on the page only when the build sets both values (support-widget.tsx).
const liveWidget = Boolean(
  process.env.NEXT_PUBLIC_ANSWEL_CONVEX_URL && process.env.NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID
);

/* ---------- code samples, highlighted at build time ---------- */

const sdk = {
  ios: `import AnswelSDK

try await Answel.initialize(
  workspaceId: "ws_01j9x...",
  convexUrl: "https://your-backend.convex.cloud"
)

// Open chat, tickets and help center from anywhere
Answel.present()`,
  android: `import com.answel.sdk.Answel
import com.answel.sdk.AnswelConfig

Answel.initialize(
  context = this,
  config = AnswelConfig(
    workspaceId = "ws_01j9x...",
    convexUrl = "https://your-backend.convex.cloud"
  )
)

// Jetpack Compose & Views + FCM push support
Answel.openMessenger(activity)`,
  rn: `import { Answel } from "@answel/react-native-sdk";

export default function App() {
  return (
    <Answel
      config={{
        workspaceId: "ws_01j9x...",
        convexUrl: "https://your-backend.convex.cloud",
      }}
      user={{ userId: "usr_123", email: "mia@acme.app" }}
    >
      <YourApp />
    </Answel>
  );
}`,
};

/* ---------- small building blocks ---------- */

function SectionHead({
  title,
  intro,
  center = false,
  eyebrow,
}: {
  title: ReactNode;
  intro?: ReactNode;
  center?: boolean;
  eyebrow?: string;
}) {
  return (
    <div
      className={`home-reveal flex flex-col gap-4 ${center ? "mx-auto max-w-[760px] items-center text-center" : "max-w-[720px]"}`}
    >
      {eyebrow && <p className="font-mono text-[12px] tracking-[0.06em] text-a-muted">{eyebrow}</p>}
      <h2 className="text-[34px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[44px] md:text-[54px]">
        {title}
      </h2>
      {intro && <p className="text-[17px] leading-relaxed text-pretty text-a-muted md:text-lg">{intro}</p>}
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  const className =
    "inline-flex min-h-8 items-center font-mono text-[12px] text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent";
  return href.startsWith("http") || href.startsWith("mailto:") ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function FeatureCard({
  icon,
  title,
  text,
  links: cardLinks = [],
  media,
  className = "",
}: {
  icon: ReactNode;
  title: string;
  text: string;
  links?: { href: string; label: string }[];
  media?: ReactNode;
  className?: string;
}) {
  return (
    <article className={`home-card home-reveal flex flex-col ${className}`}>
      <div className="flex flex-col gap-2 p-6 pb-5 md:p-7 md:pb-5">
        <h3 className="flex items-center gap-2.5 text-[19px] leading-tight font-medium tracking-[-0.02em]">
          <span className="text-a-accent">{icon}</span>
          {title}
        </h3>
        <p className="text-[15px] leading-relaxed text-a-muted">{text}</p>
        {cardLinks.length > 0 && (
          <div className="flex flex-wrap gap-x-4">
            {cardLinks.map((l) => (
              <TextLink key={l.href} href={l.href}>
                {l.label} →
              </TextLink>
            ))}
          </div>
        )}
      </div>
      {media && <div className="mt-auto">{media}</div>}
    </article>
  );
}

function Hairline() {
  return <div className="home-hairline site-container !px-0" aria-hidden="true" />;
}

/* ---------- page ---------- */

export default function HomePage() {
  // OpenAPI and MCP moved to the "Works with" row below, which links each one to its docs.
  const proof = [
    { href: links.github, k: "GNU AGPL-3.0", v: "Exact deployed code on GitHub" },
    { href: links.status, k: "Live status", v: "App, API, widget and MCP uptime", live: true },
    { href: "/subprocessors", k: "DPA & sub-processors", v: "Published, with an RSS feed" },
    {
      href: "#pricing",
      k: (
        <>
          <PromoPrice accent={false} /> flat · {pricing.includedSeats} seats
        </>
      ),
      v: `${formatCount(pricing.includedAiReplies)} AI replies · ${pricing.trialDays}-day trial, no card`,
    },
  ];

  return (
    <div className="home-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }}
      />
      <HomeEffects />

      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col items-center pt-9 text-center md:pt-12">
          <Link
            href="/founder"
            className="home-rise group inline-flex max-w-full items-center gap-2.5 rounded-full bg-white/[0.04] py-1 pr-3.5 pl-1.5 text-[13px] text-a-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)] transition-colors hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5ce1e6]/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-a-accent">
              <i className="size-1.5 rounded-full bg-a-accent" aria-hidden="true" />
              FOUNDER PRICE
            </span>
            <span className="truncate">
              Lock {usd(pricing.founder.month)}/month until {pricing.founder.endsAtLabel}
            </span>
            <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </Link>

          <h1 className="home-rise home-rise-2 mt-4 max-w-[1040px] text-[34px] leading-[1.06] font-medium tracking-[-0.04em] sm:text-[50px] md:text-[60px]">
            <span className="home-title">Talk to your users.</span>
            <br />
            <span className="text-a-text/75">Ship the rest.</span>
          </h1>

          <p className="home-rise home-rise-3 mt-4 max-w-[660px] text-[16px] leading-relaxed text-balance text-a-muted md:text-[17.5px]">
            A chat widget, a shared inbox for chat and email, a help center, and an AI agent that
            answers from it. One script tag, one plan, code on GitHub.
          </p>

          <div className="home-rise home-rise-3 mt-5 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-11 !px-6 !text-[15px]"
              data-analytics-cta="home_hero"
            >
              Start {pricing.trialDays}-day free trial
            </a>
            <Link href="/compare" className="site-btn-secondary !min-h-11 !px-6 !text-[15px]">
              Compare vs Intercom &amp; Crisp
            </Link>
          </div>
          <p className="home-rise home-rise-3 mt-2.5 font-mono text-[11.5px] text-a-muted">
            No credit card · 2-minute install · 3 seats &amp; 500 AI replies/month included
          </p>
          {/* Official "Powered by AWS" logo, unmodified, linked as the AWS co-marketing page asks. */}
          <a
            href="https://aws.amazon.com/what-is-cloud-computing"
            className="home-rise home-rise-3 mt-4 inline-flex"
            rel="noopener"
          >
            <img
              src="/logos/powered-by-aws-on-dark.png"
              alt="Powered by AWS"
              width={100}
              height={36}
              className="logo-on-dark"
              decoding="async"
            />
            <img
              src="/logos/powered-by-aws-on-light.png"
              alt="Powered by AWS"
              width={100}
              height={36}
              className="logo-on-light"
              decoding="async"
            />
          </a>
        </div>

        {/* Interactive Terminal 2.0 product stage — cleanly visible above the fold */}
        <div className="site-container mt-6 flex justify-center sm:hidden">
          <StageSwitch />
        </div>
        <div className="mx-auto mt-6 w-full max-w-[1220px] px-4 sm:mt-7 sm:px-8">
          <HeroProductStage />
        </div>

        {/* PLAIN-ENGLISH 6-PILLAR EXPLAINER: understood in 10 seconds by any founder */}
        <div className="site-container mt-14 md:mt-20">
          <div className="mx-auto max-w-[740px] text-center">
            <p className="font-mono text-[12px] tracking-[0.08em] text-a-accent">
              WHAT ANSWEL DOES FOR YOUR PRODUCT
            </p>
            <h2 className="mt-3 text-[28px] leading-[1.1] font-medium tracking-[-0.035em] text-balance sm:text-[38px] md:text-[44px]">
              For the conversations that start after you launch.
            </h2>
            <p className="mt-3 text-[16px] leading-relaxed text-a-muted md:text-[17px]">
              Instead of stitching together 5 separate tools (or paying Intercom $500+/month), get
              one calm workspace that grows with your users from day one.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                n: "01",
                title: "Chat bubble on your site & app",
                text: "Visitors and signed-in users ask questions without leaving your product. Matches your colors, speaks 4 languages automatically.",
              },
              {
                n: "02",
                title: "AI that answers repetitive questions",
                text: "Reads your Help Center and answers users 24/7 with direct links to the right guide, and hands over to you the second a human is needed.",
              },
              {
                n: "03",
                title: "One inbox for chat, email & tickets",
                text: "Connect support@yourdomain.com and handle live chats, emails and bug tickets together from your browser.",
              },
              {
                n: "04",
                title: "Your own Help Center",
                text: "Publish clean guides on help.yourdomain.com in minutes. Fewer support emails, better Google indexing, and instant AI training.",
              },
              {
                n: "05",
                title: "Onboard users & collect feedback",
                text: "Launch welcome tours, tooltips, onboarding checklists, NPS surveys and product-update emails without shipping new code.",
              },
              {
                n: "06",
                title: "Built to automate when you’re ready",
                text: "Connect Claude, ChatGPT or Cursor via MCP to triage support from your editor, plus a full REST API, webhooks & open-source code.",
              },
            ].map((item) => (
              <article
                key={item.n}
                className="home-card flex flex-col gap-2.5 p-6 text-left"
              >
                <span className="font-mono text-[11px] tracking-[0.08em] text-a-accent tabular-nums">
                  {item.n}
                </span>
                <h3 className="text-[18px] font-medium tracking-[-0.02em] text-a-text">
                  {item.title}
                </h3>
                <p className="text-[14.5px] leading-relaxed text-a-muted">{item.text}</p>
              </article>
            ))}
          </div>

          <div className="mt-8 flex justify-center">
            <Link href="/features" className="site-btn-secondary !min-h-11 gap-2">
              Explore all 13 features →
            </Link>
          </div>
        </div>

        {/* Four facts anyone can check. */}
        <div className="site-container mt-12 md:mt-14">
          <div className="home-proof md:grid-cols-4">
            {proof.map((p) => {
              const body = (
                <>
                  <span className="flex items-center gap-2 text-[14px] font-medium text-a-text tabular-nums">
                    {"live" in p && (
                      <i className="size-1.5 rounded-full bg-a-open" aria-hidden="true" />
                    )}
                    {p.k}
                  </span>
                  <span className="text-[13px] text-a-muted">{p.v} →</span>
                </>
              );
              return p.href.startsWith("http") ? (
                <a key={p.v} href={p.href}>
                  {body}
                </a>
              ) : (
                <Link key={p.v} href={p.href}>
                  {body}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Works with: official logos and names, each linked to the docs page that proves it
            (decision of 2026-12-14 and its amendment, docs/decisions/2026-12-14-logos-homepage.md). */}
        <div data-works-with className="site-container mt-8 mb-2 flex flex-col items-center gap-4 md:mt-10">
          <p className="font-mono text-[11px] tracking-[0.06em] text-a-muted">Works with</p>
          <ul className="home-works-with" aria-label="Works with">
            {worksWith.map((w) => (
              <li key={w.name}>
                <Link href={w.href} title={w.title}>
                  <span className="home-logo-tile" aria-hidden="true">
                    <BrandLogo mark={w.mark} />
                  </span>
                  <span className="home-logo-name">{w.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Hairline />

      {/* AI AGENT */}
      <section id="ai-agent" className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <div className="site-container grid items-center gap-12 py-20 md:py-24 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          <div className="flex min-w-0 flex-col gap-6">
            <SectionHead
              title="Answers from your docs. Hands off when it should."
              intro="For signed-in users, the AI agent searches your help center, cites the exact source article and escalates to your team on request or on sensitive topics. For visitors who have not signed up yet, the visitor agent answers pre-sales questions, captures the lead, shares your booking link and sends the transcript to your CRM by webhook."
            />
            <ol className="home-reveal flex flex-col text-[15px]">
              {[
                `${formatCount(pricing.includedAiReplies)} AI replies a month included across both agents, then prepaid packs.`,
                "Two-way automatic conversation translation included at no extra cost.",
                "API key supplied by answel. Nothing to configure or bill separately.",
                "Deterministic handoff to your team, with a conversation.ai_handoff webhook.",
              ].map((item, i) => (
                <li key={item} className="flex gap-4 border-t border-white/[0.07] py-3.5 last:border-b">
                  <span className="w-6 shrink-0 font-mono text-[12px] leading-6 text-a-accent tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              {liveWidget && <LiveWidgetButton />}
              <TextLink href="/features/ai-agent">AI agent overview →</TextLink>
              <TextLink href="/docs/guides/ai-agent">AI agent docs →</TextLink>
              <TextLink href="/docs/guides/visitor-agent">Visitor agent docs →</TextLink>
              <TextLink href="/docs/guides/translation">Translation →</TextLink>
            </div>
          </div>

          <div className="home-reveal relative min-w-0">
            <div
              aria-hidden="true"
              className="absolute inset-[-12%] -z-10 bg-[radial-gradient(closest-side,rgb(92_225_230/0.1),transparent)]"
            />
            <AiPlaygroundDemo />
          </div>
        </div>
      </section>

      {/* PRODUCT CARDS */}
      <section id="product" className="site-container py-16 md:py-20">
        <SectionHead
          title="Seven tools. One bill."
          intro="Replace separate chat, help desk, knowledge base, onboarding, survey and email campaign tools with one install and one flat price."
        />
        <div data-spotlight className="mt-10 grid gap-4 md:mt-14 md:grid-cols-6 lg:grid-cols-12">
          <FeatureCard
            className="md:col-span-6 lg:col-span-7"
            icon={<InboxIcon />}
            title="Email and chat together, built for small teams."
            text="Forward your support address and reply from your verified domain in the same thread. Assign owners, write internal notes with @mentions, type / for saved replies, snooze and draft with Claude."
            links={[
              { href: "/features/shared-inbox", label: "Shared inbox" },
              { href: "/docs/guides/email-channel", label: "Email channel docs" },
            ]}
            media={
              <div className="px-6 pb-6 md:px-7 md:pb-7">
                <InboxShowcaseDemo />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-5"
            icon={<BookIcon />}
            title="Docs on your own domain."
            text="Articles and collections, translations, search engine indexing and view stats, on a domain like help.yourdomain.com. Every published article feeds the AI agent."
            links={[{ href: "/features/help-center", label: "Help center" }]}
            media={<HelpCenterMiniPreview />}
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-4"
            icon={<ChatIcon />}
            title="One script tag. Your colors."
            text="Renders in a shadow DOM, connects only when needed, speaks four languages, verifies signed-in users with HMAC-SHA256 and enforces your allowed origins."
            links={[
              { href: "/features/chat-widget", label: "Chat widget" },
              { href: "/docs/quickstart", label: "Quickstart" },
            ]}
            media={
              <div className="px-6 pb-6 md:px-7 md:pb-7">
                <WidgetColors />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-4"
            icon={<TicketIcon />}
            title="Capture the right fields up front."
            text="Custom forms for bug reports, billing or domain setup. Turn any chat into a ticket and track it in list or Kanban board view."
            links={[{ href: "/features/tickets", label: "Tickets" }]}
            media={<TicketsKanbanMiniPreview />}
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-4"
            icon={<CursorIcon />}
            title="Tours, tooltips and checklists."
            text="Point at real elements of your app with a visual picker on your live pages, explain features in place and complete checklist tasks on events. No redeploy."
            links={[
              { href: "/features/product-tours", label: "Product tours" },
              { href: "/features/checklists", label: "Checklists" },
            ]}
            media={
              <div className="px-6 pb-6 md:px-7 md:pb-7">
                <OnboardingDemo />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-6"
            icon={<GaugeIcon />}
            title="Ask at the right moment."
            text="NPS, ratings and text questions triggered by page visits or events. Read scores next to each user, export CSV or stream them by webhook."
            links={[
              { href: "/features/surveys", label: "Surveys" },
              { href: "/docs/guides/surveys", label: "Surveys docs" },
            ]}
            media={
              <div className="px-6 pb-6 md:px-7 md:pb-7">
                <NpsDemo />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-6"
            icon={<SendIcon />}
            title="Campaigns and email series."
            text="Segmented email campaigns, mobile push, in-app banners and carousels, and multi-step series with waits, rules and goals, sent from your own verified domain."
            links={[
              { href: "/features/outbound", label: "Outbound & campaigns" },
              { href: "/docs/guides/campaigns", label: "Campaigns docs" },
            ]}
            media={
              <div className="flex flex-col gap-5 px-6 pb-6 md:px-7 md:pb-7">
                <SeriesDiagram />
                <p className="border-t border-white/[0.07] pt-3 font-mono text-[11.5px] text-a-muted tabular-nums">
                  <span className="text-a-text">{formatCount(pricing.includedCampaignEmails)}</span> emails a month
                  included
                </p>
              </div>
            }
          />
        </div>
      </section>

      <Hairline />

      {/* MOBILE */}
      <section id="mobile" className="relative isolate overflow-hidden">
        <div className="home-beam" aria-hidden="true" />
        <div className="site-container grid items-center gap-14 py-20 md:py-24 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div className="home-reveal relative mx-auto w-full max-w-[290px] lg:max-w-[310px]">
            <div
              aria-hidden="true"
              className="absolute inset-[-25%] -z-10 bg-[radial-gradient(closest-side,rgb(92_225_230/0.13),transparent)]"
            />
            <div className="home-iphone">
              <Shot
                name="mobile"
                alt="The native answel iOS app showing a visitor conversation about webhooks"
                sizes="300px"
              />
            </div>
            <div className="home-push top-[7%] -right-[10%] left-[6%] sm:-right-[26%] sm:left-[16%]" aria-hidden="true">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[#0a0a0a] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
                  <svg viewBox="0 0 24 24" className="size-[18px]">
                    <path fill="#5ce1e6" d="M5.5 2.5h13a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H10l-5 4v-4h0.5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z" />
                    <path fill="#0a0a0a" d="M10.75 6.5h2.5v7h-2.5z" />
                  </svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-[12px]">
                    <span className="font-semibold text-white">answel</span>
                    <span className="text-white/50">now</span>
                  </span>
                  <span className="block truncate text-[12px] font-medium text-white">Priya Natarajan replied</span>
                  <span className="block truncate text-[12px] text-white/70">
                    Raw body fixed it, thanks!
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <SectionHead
              title="Answer from your phone. Ship native messaging."
              intro="The answel admin app for iOS and Android is coming soon to the App Store and Google Play, with push notifications sent directly through APNs and FCM. In your own apps, available today, the Swift, Kotlin and React Native SDKs render the messenger, AI agent, tickets and help center natively, identify users with HMAC and track custom events."
            />
            <div className="home-reveal min-w-0">
              <CodeTabs
                label="Mobile SDK platforms"
                minHeight="300px"
                tabs={[
                  {
                    key: "ios",
                    label: "Swift",
                    icon: <SwiftIcon />,
                    title: "MyApp.swift · Swift Package Manager",
                    copy: sdk.ios,
                    docs: { href: "/docs/sdks/ios", label: "iOS SDK" },
                    panel: <Highlight code={sdk.ios} lang="swift" />,
                  },
                  {
                    key: "android",
                    label: "Kotlin",
                    icon: <KotlinIcon />,
                    title: 'MyApp.kt · implementation("com.answel:answel-android:0.1.0")',
                    copy: sdk.android,
                    docs: { href: "/docs/sdks/android", label: "Android SDK" },
                    panel: <Highlight code={sdk.android} lang="kotlin" />,
                  },
                  {
                    key: "rn",
                    label: "React Native",
                    shortLabel: "RN",
                    icon: <ReactIcon />,
                    title: "App.tsx · npx expo install @answel/react-native-sdk",
                    copy: sdk.rn,
                    docs: { href: "/docs/sdks/react-native", label: "React Native SDK" },
                    panel: <Highlight code={sdk.rn} lang="tsx" />,
                  },
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      {/* DEVELOPERS AND AGENTS */}
      <section id="developers" className="relative isolate">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <div className="site-container space-y-10 py-16 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHead
              title={
                <>
                  <span className="block">Built for your code.</span>
                  <span className="block text-a-muted">Ready for your AI agents.</span>
                </>
              }
              intro="Connect Claude, ChatGPT, Cursor and any remote MCP client, or call our OpenAPI 3.1 REST API & Standard Webhooks."
            />
            <Link href="/features/api-mcp" className="site-btn-secondary !min-h-10 !text-sm">
              API, Webhooks &amp; MCP →
            </Link>
          </div>
          <McpShowcase compact />
        </div>
      </section>

      <Hairline />

      {/* OPEN SOURCE, HOSTING AND COMPLIANCE */}
      <section id="open-source" className="site-container py-16 md:py-20">
        <SectionHead
          title="Public code. Clear data practices."
          intro="Inspect the exact code that runs in production, host it yourself under AGPL-3.0 or let us run it for you, with transparent legal and GDPR documentation."
        />
        <div className="home-reveal mt-10 overflow-x-auto md:mt-12">
          <ArchitectureDiagram />
        </div>
        <div className="home-reveal mt-10 grid gap-x-10 gap-y-3 text-[14px] text-a-muted md:grid-cols-2 lg:grid-cols-3">
          {[
            "Every production deployment is published on GitHub under the GNU AGPL-3.0, linked from the app and the widget.",
            "Operated by Kirako (Paris, France), with a published Data Processing Agreement covering international transfers.",
            "Managed cloud infrastructure with live uptime monitoring on status.answel.com and full transparency on /subprocessors.",
            "A public sub-processors page with an RSS feed. Error reports are stripped of visitor data and stored in the EU.",
            "Prefer full control? Self-host the published code on your own infrastructure, with no feature lock-in.",
            "Export any visitor or your whole workspace as JSON, or delete it from the app at any time. Analytics and ad cookies on answel.com are set only after you accept them.",
          ].map((t) => (
            <p key={t} className="flex gap-3">
              <Check />
              <span>{t}</span>
            </p>
          ))}
        </div>
        <div className="home-reveal mt-8 flex flex-wrap items-center gap-3">
          <a href={links.github} className="site-btn-secondary !min-h-10 gap-2 !text-sm">
            <GithubIcon /> View source on GitHub
          </a>
          <Link href="/security" className="site-btn-secondary !min-h-10 gap-2 !text-sm">
            <ShieldIcon /> Security
          </Link>
          <TextLink href="/dpa">DPA →</TextLink>
          <TextLink href="/subprocessors">Sub-processors →</TextLink>
          <TextLink href="/privacy">Privacy →</TextLink>
        </div>
      </section>

      <Hairline />

      {/* FOUNDER */}
      <section id="founder" className="site-container py-16 md:py-20">
        <div className="home-reveal flex max-w-[760px] flex-col gap-4">
          <p className="font-mono text-[12px] tracking-[0.06em] text-a-muted">Who builds answel</p>
          <p className="text-[20px] leading-relaxed text-pretty text-a-text md:text-[23px]">
            I&apos;m Gauthier Huguenin. I founded and run Kirako, a company in Paris that designs and
            deploys AI agents for businesses. The chat on kirako.ai has run on answel since
            December 16, 2026. The code is public under the AGPL, and there is one plan.
          </p>
          <p className="text-[15px] text-a-muted">
            <a
              href="https://x.com/leploutos"
              className="text-a-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              Gauthier
            </a>
          </p>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="relative isolate">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <Hairline />
        <div className="site-container py-20 md:py-24">
          <SectionHead
            center
            title="One plan. Everything included."
            intro={`No feature gates, no sales calls, no per-resolution AI fees. Try every feature free for ${pricing.trialDays} days, without a card.`}
          />
          <div className="mx-auto mt-10 grid max-w-[980px] items-start gap-4 md:mt-14 md:grid-cols-[1.15fr_1fr]" data-spotlight>
            <div className="home-card home-card-founder home-reveal flex flex-col gap-6 p-7 md:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px] font-medium text-a-accent">Founder price · All-in-one plan</p>
                <FounderSpots />
              </div>
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-[52px] leading-none font-medium tracking-[-0.05em] tabular-nums md:text-[64px]">
                  <PromoPrice accent strikeClassName="text-[32px] md:text-[40px]" />
                </span>
                <span className="text-a-muted">
                  / month excl. tax (<PromoPrice currency="eur" accent /> in Europe)
                </span>
              </p>
              <ReferenceNote amount={pricing.plan.month} founderAmount={pricing.founder.month} />
              <p className="text-[14.5px] leading-relaxed text-a-muted">
                Start your {pricing.trialDays}-day free trial with no card. Subscribe on or before{" "}
                {pricing.founder.endsAtLabel} to lock {usd(pricing.founder.month)}/mo (
                {usd(pricing.founder.year)}/year). $0 is charged until your trial ends, and you
                keep it as long as your subscription stays active.{" "}
                <Link href="/founder" className="site-link text-a-accent underline underline-offset-2">
                  See the founder offer
                </Link>
              </p>
              <ul className="grid gap-2.5 border-t border-white/[0.07] pt-5 text-[14.5px] text-a-muted sm:grid-cols-2">
                {[
                  "Every feature included",
                  `${pricing.includedSeats} seats included`,
                  `${formatCount(pricing.includedAiReplies)} AI replies / month`,
                  `${formatCount(pricing.includedCampaignEmails)} campaign emails / month`,
                  "Unlimited inbox & translations",
                  `${pricing.trialDays}-day free trial, no card`,
                ].map((line) => (
                  <li key={line} className="flex gap-2.5 tabular-nums">
                    <Check />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-3 pt-2">
                <a
                  href={links.signup}
                  className="site-btn-primary"
                  data-analytics-cta="home_pricing"
                >
                  Start {pricing.trialDays}-day free trial
                </a>
                <Link href="/pricing" className="site-btn-secondary">
                  Full pricing &amp; estimator
                </Link>
              </div>
            </div>

            <div className="home-card home-reveal flex flex-col gap-5 p-7 md:p-9">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11.5px] tracking-[0.08em] text-a-muted uppercase">
                  Transparent add-ons
                </p>
                <span className="font-mono text-[11px] text-a-muted">Only if you outgrow quotas</span>
              </div>
              <dl className="divide-y divide-white/[0.07] text-[14.5px]">
                <div className="flex items-baseline justify-between gap-4 py-3.5 first:pt-0">
                  <div>
                    <dt className="font-medium text-a-text">Extra teammate seat</dt>
                    <dd className="text-xs text-a-muted">Beyond the {pricing.includedSeats} included</dd>
                  </div>
                  <span className="font-mono text-sm text-a-text whitespace-nowrap tabular-nums">
                    {usd(pricing.extraSeat.month)} / mo
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-3.5">
                  <div>
                    <dt className="font-medium text-a-text">Prepaid AI reply packs</dt>
                    <dd className="text-xs text-a-muted">
                      Valid {pricing.aiPackValidityMonths} months · zero per-outcome surprise
                    </dd>
                  </div>
                  <span className="font-mono text-sm text-a-text whitespace-nowrap tabular-nums">
                    from {usd(pricing.aiPacks[0].price)} / {formatCount(pricing.aiPacks[0].replies)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-3.5 last:pb-0">
                  <div>
                    <dt className="font-medium text-a-text">Campaign email packs</dt>
                    <dd className="text-xs text-a-muted">
                      Valid {pricing.emailPackValidityMonths} months · inbox replies are free
                    </dd>
                  </div>
                  <span className="font-mono text-sm text-a-text whitespace-nowrap tabular-nums">
                    from {usd(pricing.emailPacks[0].price)} / {formatCount(pricing.emailPacks[0].emails)}
                  </span>
                </div>
              </dl>
              <p className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-xs leading-relaxed text-a-muted">
                No per-resolution AI fee. No paywalled features. Cancel in one click anytime from
                Settings → Billing.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section id="compare" className="site-container pb-20 md:pb-24">
        <SectionHead
          title="answel, Intercom, Crisp and Chatwoot."
          intro={`Every figure comes from each vendor's public pricing page, read on ${comparedOn}, in US dollars excluding tax.`}
        />
        <div className="home-reveal mt-10 md:mt-12">
          <PricingCalculator variant="compact" />
        </div>
        <div className="home-reveal mt-8 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] tracking-[0.08em] text-a-accent uppercase">
                56 FEATURES COMPARED
              </p>
              <h3 className="mt-1 text-[22px] font-medium tracking-[-0.025em] text-a-text">
                Included in <PromoPrice suffix="/month" /> vs gated or missing elsewhere.
              </h3>
            </div>
            <Link href="/compare#matrix" className="site-btn-primary !min-h-10 !px-5 !text-sm">
              Inspect full 56-feature matrix →
            </Link>
          </div>
          <CompareScoreboardSummary />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-xs text-a-muted">
          <p>
            Sources ({comparedOn}):{" "}
            {competitors.map((c, i) => (
              <span key={c.name}>
                <a href={c.pricingUrl} className="text-a-accent underline underline-offset-2" rel="noopener">
                  {c.name}
                </a>
                {i < competitors.length - 1 ? ", " : "."}
              </span>
            ))}{" "}
            Check each vendor&apos;s page for current pricing.
          </p>
          <p className="flex flex-wrap items-center gap-x-2">
            <span>Switching from Intercom, Crisp or Chatwoot?</span>
            <TextLink href="/compare">Full comparison →</TextLink>
          </p>
        </div>
      </section>

      <Hairline />

      {/* FAQ */}
      <section id="faq">
        <div className="site-container grid gap-12 py-20 md:py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="flex flex-col gap-4">
            <SectionHead title="Questions, answered." />
            <p className="text-a-muted">
              Still have a question? Write to{" "}
              <a href={links.support} className="text-a-accent underline underline-offset-2">
                {links.supportEmail}
              </a>{" "}
              or read the{" "}
              <Link href="/docs" className="text-a-accent underline underline-offset-2">
                documentation
              </Link>
              . {supportReplyPromise}
            </p>
          </div>
          <div className="home-faq home-reveal">
            {faqItems.map((item) => (
              <details key={item.q} name="faq">
                <summary>{item.q}</summary>
                <div className="home-faq-answer">
                  <p className="pb-6 text-[15px] leading-relaxed text-a-muted">{item.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan !h-[560px]" aria-hidden="true" />
        <Hairline />
        <div className="site-container flex flex-col items-center py-20 text-center md:py-28">
          <h2 className="home-reveal text-[44px] leading-[1] font-medium tracking-[-0.055em] sm:text-[64px] md:text-[84px]">
            <span className="home-title">Start answering today.</span>
            <span className="home-cursor" aria-hidden="true" />
          </h2>
          <p className="home-reveal mt-6 max-w-[540px] text-[17px] text-a-muted md:text-lg">
            {pricing.trialDays} days free, no card. Then <PromoPrice suffix="/month" /> per
            workspace (Founder price until {pricing.founder.endsAtLabel}), everything included.
          </p>
          <div className="home-reveal mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-12 !px-7 !text-base"
              data-analytics-cta="home_final"
            >
              Start free trial
            </a>
            <Link href="/docs/quickstart" className="site-btn-secondary !min-h-12 !px-7 !text-base">
              Quickstart guide
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
