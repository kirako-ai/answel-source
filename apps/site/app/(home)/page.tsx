import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { links, siteUrl } from "@/lib/shared";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { comparedOn, competitors } from "@/lib/competitors";
import { Check } from "@/components/site/section";
import { FounderSpots } from "@/components/site/founder-spots";
import { DevCodeTabs, InstallSnippet, MobileSdkTabs } from "@/components/site/home-interactive";
import { AppWindow, Shot, shots, srcSet } from "@/components/site/home/shots";

/*
 * Home page, direction C in dark (decision of 2026-12-14, docs/decisions/
 * 2026-12-14-homepage-direction-c-sombre.md): real captures of the product, layered and lit,
 * then a grid of product cards. Same content scope as the previous page.
 */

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

const usd = (n: number) => formatPrice(n, "usd");
const eur = (n: number) => formatPrice(n, "eur");

/* ---------- small building blocks ---------- */

function Kicker({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[12px] tracking-[0.14em] text-a-muted uppercase">{children}</p>;
}

function SectionHead({
  kicker,
  title,
  intro,
  center = false,
}: {
  kicker: string;
  title: ReactNode;
  intro?: ReactNode;
  center?: boolean;
}) {
  return (
    <div
      className={`home-reveal flex flex-col gap-4 ${center ? "mx-auto max-w-[760px] items-center text-center" : "max-w-[720px]"}`}
    >
      <Kicker>{kicker}</Kicker>
      <h2 className="text-[36px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[44px] md:text-[56px]">
        {title}
      </h2>
      {intro && <p className="text-[17px] leading-relaxed text-a-muted md:text-lg">{intro}</p>}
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

function Chips({ items, active }: { items: string[]; active?: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className={`rounded-full border px-2.5 py-1 font-mono text-[11px] ${
            item === active
              ? "border-a-accent/50 text-a-accent"
              : "border-a-line text-a-muted"
          }`}
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

function FeatureCard({
  label,
  title,
  text,
  links: cardLinks = [],
  media,
  className = "",
}: {
  label: string;
  title: string;
  text: string;
  links?: { href: string; label: string }[];
  media?: ReactNode;
  className?: string;
}) {
  return (
    <article className={`home-card home-reveal flex flex-col ${className}`}>
      <div className="flex flex-col gap-2 p-6 pb-5 md:p-7 md:pb-5">
        <p className="font-mono text-[11px] tracking-[0.12em] text-a-muted uppercase">{label}</p>
        <h3 className="text-[20px] leading-tight font-medium tracking-[-0.02em]">{title}</h3>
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

/* A capture that peeks out of the bottom of a card, cropped by the card itself. */
function Peek({
  name,
  alt,
  className = "",
  zoom = "w-[150%] md:w-[135%]",
}: {
  name: "inbox" | "tickets" | "helpCenter" | "settingsAi";
  alt: string;
  className?: string;
  zoom?: string;
}) {
  return (
    <div className={`home-card-media h-[220px] px-6 pt-6 md:h-[260px] md:px-7 ${className}`}>
      <div className={`home-window max-w-none ${zoom}`}>
        <Shot name={name} alt={alt} sizes="(min-width: 1024px) 720px, 90vw" />
      </div>
    </div>
  );
}

/* ---------- page ---------- */

export default function HomePage() {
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
      <section className="relative isolate overflow-hidden">
        <div className="home-glow" />
        <div className="home-grain" />
        <div className="site-container flex flex-col items-center pt-14 text-center md:pt-20">
          <Link
            href="/docs/mcp"
            className="home-rise group inline-flex max-w-full items-center gap-2.5 rounded-full border border-a-line bg-white/[0.03] py-1 pr-3.5 pl-1 text-[13px] text-a-muted transition-colors hover:border-a-strong hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
          >
            <span className="rounded-full bg-a-accent px-2 py-0.5 font-mono text-[11px] font-medium text-a-on-accent">
              MCP
            </span>
            <span className="truncate">Connect Claude or ChatGPT to your inbox</span>
            <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </Link>

          <h1 className="home-rise home-rise-2 mt-8 text-[46px] leading-[0.98] text-balance font-medium tracking-[-0.055em] sm:text-[72px] md:text-[96px] lg:text-[108px]">
            <span className="home-title">Talk to your users.</span>
            <br />
            <span className="home-title-dim">Ship the rest.</span>
          </h1>

          <p className="home-rise home-rise-3 mt-7 max-w-[600px] text-[17px] leading-relaxed text-a-muted md:text-[19px]">
            answel is customer messaging for developers and solo founders: a chat widget, a shared
            inbox, a help center and an AI agent that answers first.
          </p>

          <div className="home-rise home-rise-3 mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <a href={links.signup} className="site-btn-primary !min-h-12 !px-7 !text-base">
              Start {pricing.trialDays}-day free trial
            </a>
            <Link href="/docs" className="site-btn-secondary !min-h-12 !px-7 !text-base">
              Read the docs
            </Link>
          </div>

          <div className="home-rise home-rise-3 mt-6 flex w-full justify-center">
            <InstallSnippet />
          </div>

          <p className="home-rise home-rise-3 mt-5 font-mono text-[12px] text-a-muted">
            No card · {usd(pricing.plan.month)}/month ({eur(pricing.plan.month)} in Europe) ·{" "}
            {pricing.includedSeats} seats · {formatCount(pricing.includedAiReplies)} AI replies ·
            Open source
          </p>
        </div>

        {/* Layered captures: inbox, widget on a customer site, admin app on a phone. */}
        <div className="home-rise home-rise-4 mx-auto mt-14 w-full max-w-[1280px] px-4 sm:px-8 md:mt-16">
          <div className="home-tilt">
            <div className="home-stage aspect-[1/1] sm:aspect-[16/11] md:aspect-[16/9.4]">
              <AppWindow
                url="app.answel.com/inbox"
                className="absolute top-[6%] left-[4%] w-[150%] sm:left-[6%] sm:w-[88%]"
              >
                <picture>
                  <source
                    media="(max-width: 639px)"
                    srcSet={srcSet("conversation")}
                    sizes="150vw"
                    width={shots.conversation.w}
                    height={shots.conversation.h}
                  />
                  <img
                    src={shots.inbox.large}
                    srcSet={srcSet("inbox")}
                    sizes="(min-width: 1280px) 1080px, 88vw"
                    width={shots.inbox.w}
                    height={shots.inbox.h}
                    alt="The answel shared inbox: a conversation answered by the AI agent with two help center sources, a teammate's follow-up and an internal note"
                    fetchPriority="high"
                    decoding="async"
                    className="block h-auto w-full"
                  />
                </picture>
              </AppWindow>

              <div className="home-float home-drift absolute right-[4%] bottom-[6%] w-[46%] sm:right-[3%] sm:bottom-[6%] sm:w-[25%]">
                <Shot
                  name="widget"
                  alt="The answel chat widget on a customer's site, in the customer's colors, with an AI answer and its sources"
                  sizes="(min-width: 1280px) 320px, (min-width: 640px) 25vw, 52vw"
                />
              </div>

              <div className="home-phone absolute bottom-[-4%] left-[1.5%] hidden w-[15.5%] md:block">
                <Shot
                  name="mobile"
                  alt="The same conversation in the answel admin app on a phone"
                  sizes="200px"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="site-container pt-28 pb-24 md:pt-44 md:pb-36">
        <SectionHead
          center
          kicker="How it works"
          title="From script tag to inbox zero."
          intro="Install once. The AI agent takes the questions your docs already answer. Your team keeps the rest."
        />
        <ol className="mt-14 grid gap-4 md:mt-20 md:grid-cols-3">
          <li className="home-card home-reveal flex flex-col">
            <div className="home-card-media flex h-[230px] items-center justify-center px-6">
              <pre className="home-terminal home-code w-full overflow-hidden !p-5 !text-[11.5px]">
                {"<"}
                <b>script</b>
                {"\n  src="}
                <s>&quot;https://cdn.answel.com/widget.js&quot;</s>
                {"\n  data-answel-workspace-id="}
                <s>&quot;…&quot;</s>
                {"\n></"}
                <b>script</b>
                {">"}
              </pre>
            </div>
            <div className="flex flex-col gap-2 p-6 md:p-7">
              <span className="font-mono text-[12px] text-a-accent">01</span>
              <h3 className="text-[20px] font-medium tracking-[-0.02em]">Add the widget</h3>
              <p className="text-[15px] leading-relaxed text-a-muted">
                One tag on your site, or the iOS, Android and React Native SDKs. It takes your
                colors.
              </p>
            </div>
          </li>
          <li className="home-card home-reveal flex flex-col">
            <div className="home-card-media h-[230px]">
              <div className="home-float absolute top-6 left-1/2 w-[62%] -translate-x-1/2">
                <Shot
                  name="widget"
                  alt="An AI answer in the widget, with its sources"
                  sizes="(min-width: 768px) 240px, 62vw"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2 p-6 md:p-7">
              <span className="font-mono text-[12px] text-a-accent">02</span>
              <h3 className="text-[20px] font-medium tracking-[-0.02em]">The AI agent answers</h3>
              <p className="text-[15px] leading-relaxed text-a-muted">
                From your help center, with sources. It hands over to a human when it should.
              </p>
            </div>
          </li>
          <li className="home-card home-reveal flex flex-col">
            <div className="home-card-media h-[230px]">
              <div className="home-window absolute top-6 left-6 w-[170%] max-w-none">
                <Shot
                  name="conversation"
                  alt="The conversation in the shared inbox, with a teammate's follow-up and an internal note"
                  sizes="(min-width: 768px) 700px, 170vw"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2 p-6 md:p-7">
              <span className="font-mono text-[12px] text-a-accent">03</span>
              <h3 className="text-[20px] font-medium tracking-[-0.02em]">Your team follows up</h3>
              <p className="text-[15px] leading-relaxed text-a-muted">
                Chat and support email in one shared inbox, on the web, iOS and Android.
              </p>
            </div>
          </li>
        </ol>
      </section>

      {/* AI AGENT */}
      <section id="ai-agent" className="relative isolate overflow-hidden border-y border-a-line">
        <div className="home-glow opacity-70" />
        <div className="site-container grid items-center gap-14 py-24 md:py-36 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="flex min-w-0 flex-col gap-6">
            <SectionHead
              kicker="AI agent"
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
                <li key={item} className="flex gap-4 border-t border-a-line py-3.5 last:border-b">
                  <span className="w-6 shrink-0 font-mono text-[12px] leading-6 text-a-accent">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-x-5">
              <TextLink href="/docs/guides/ai-agent">AI agent docs →</TextLink>
              <TextLink href="/docs/guides/visitor-agent">Visitor agent docs →</TextLink>
              <TextLink href="/docs/guides/translation">Translation →</TextLink>
            </div>
          </div>

          <div className="home-reveal relative min-w-0 sm:pb-16">
            <AppWindow url="app.answel.com/settings#ai-agent" className="hidden w-[88%] opacity-70 sm:block">
              <Shot
                name="settingsAi"
                alt="AI agent settings: knowledge sources, confidence threshold, personality and handoff"
                sizes="(min-width: 1024px) 560px, 88vw"
              />
            </AppWindow>
            <AppWindow
              url="app.answel.com/inbox"
              className="home-drift w-full sm:absolute sm:right-0 sm:bottom-0 sm:w-[80%]"
            >
              <Shot
                name="conversation"
                alt="A question answered by the AI agent with two cited help center articles, then a teammate's reply"
                sizes="(min-width: 1024px) 520px, 80vw"
              />
            </AppWindow>
          </div>
        </div>
      </section>

      {/* PRODUCT CARDS */}
      <section id="product" className="site-container py-24 md:py-36">
        <SectionHead
          kicker="One product"
          title="Seven tools. One bill."
          intro="Replace separate chat, help desk, knowledge base, onboarding, survey and email campaign tools with one install and one flat price."
        />
        <div className="mt-14 grid gap-4 md:mt-20 md:grid-cols-6 lg:grid-cols-12">
          <FeatureCard
            className="md:col-span-6 lg:col-span-7"
            label="Shared inbox"
            title="Email and chat together, built for small teams."
            text="Forward your support address and reply from your verified domain in the same thread. Assign owners, write internal notes with @mentions, insert saved replies, snooze, search and resolve in bulk."
            links={[{ href: "/docs/guides/email-channel", label: "Email channel" }]}
            media={<Peek name="inbox" alt="The answel shared inbox with open, snoozed and AI-handled conversations" />}
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-5"
            label="Help center"
            title="Docs on your own domain."
            text="Articles and collections, translations, search engine indexing and view stats, on a domain like help.yourdomain.com. Every published article feeds the AI agent."
            links={[{ href: "/features", label: "All features" }]}
            media={<Peek name="helpCenter" alt="A public help center with search and three collections" />}
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-4"
            label="Chat widget"
            title="One script tag. Your colors."
            text="Renders in a shadow DOM, connects only when needed, speaks four languages, verifies signed-in users with HMAC-SHA256 and enforces your allowed origins."
            links={[{ href: "/docs/quickstart", label: "Quickstart" }]}
            media={
              <div className="flex flex-col gap-5 px-6 pb-6 md:px-7 md:pb-7">
                <div className="flex items-center gap-3" aria-hidden="true">
                  {["#111827", "#5ce1e6", "#7c3aed", "#ea580c", "#f5f5f5"].map((color) => (
                    <span
                      key={color}
                      className="flex size-11 items-center justify-center rounded-full shadow-[0_8px_20px_-6px_rgb(0_0_0/0.7)] ring-1 ring-white/10"
                      style={{ background: color }}
                    >
                      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke={color === "#5ce1e6" || color === "#f5f5f5" ? "#0a0a0a" : "#ffffff"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                      </svg>
                    </span>
                  ))}
                </div>
                <Chips items={["EN", "FR", "ES", "DE", "HMAC", "Shadow DOM"]} active="HMAC" />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-4"
            label="Tickets"
            title="Capture the right fields up front."
            text="Custom forms for bug reports, billing or domain setup. Turn any chat into a ticket; customers follow its status inside the widget."
            media={<Peek name="tickets" alt="The ticket list with submitted, in progress, waiting and resolved tickets" zoom="w-[150%] md:w-[210%]" />}
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-4"
            label="Onboarding"
            title="Tours, tooltips and checklists."
            text="Point at real elements of your app with a visual picker on your live pages, explain features in place and complete checklist tasks on events. No redeploy."
            links={[
              { href: "/docs/guides/product-tours", label: "Tours" },
              { href: "/docs/guides/tooltips", label: "Tooltips" },
              { href: "/docs/guides/checklists", label: "Checklists" },
            ]}
            media={
              <div className="flex flex-col gap-5 px-6 pb-6 md:px-7 md:pb-7">
                <div className="relative flex flex-col items-start gap-3 pt-1" aria-hidden="true">
                  <span className="rounded-lg border border-a-strong px-3 py-1.5 text-[13px] text-a-text ring-2 ring-a-accent/60 ring-offset-2 ring-offset-[#0e0e0e]">
                    Invite teammates
                  </span>
                  <span className="relative w-[230px] rounded-xl border border-a-line bg-a-surface-2 p-3 text-[13px] shadow-[0_16px_32px_-12px_rgb(0_0_0/0.8)]">
                    <span className="absolute -top-1.5 left-6 size-3 rotate-45 border-t border-l border-a-line bg-a-surface-2" />
                    <span className="block font-medium text-a-text">Bring your team in</span>
                    <span className="mt-0.5 block text-a-muted">Step 2 of 4 · Seats are shared.</span>
                    <span className="mt-2.5 flex items-center justify-between">
                      <span className="flex gap-1">
                        <i className="size-1.5 rounded-full bg-a-muted/50" />
                        <i className="size-1.5 rounded-full bg-a-accent" />
                        <i className="size-1.5 rounded-full bg-a-muted/50" />
                        <i className="size-1.5 rounded-full bg-a-muted/50" />
                      </span>
                      <span className="rounded-full bg-a-text px-2.5 py-0.5 text-[11px] font-medium text-a-bg">Next</span>
                    </span>
                  </span>
                </div>
                <Chips items={["Tour", "Tooltip", "Checklist", "Banner"]} active="Tour" />
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-6"
            label="Surveys"
            title="Ask at the right moment."
            text="NPS, ratings and text questions triggered by page visits or events. Read scores next to each user, export CSV or stream them by webhook."
            links={[{ href: "/docs/guides/surveys", label: "Surveys" }]}
            media={
              <div className="px-6 pb-6 md:px-7 md:pb-7" aria-hidden="true">
                <div className="flex gap-1">
                  {Array.from({ length: 11 }, (_, n) => (
                    <span
                      key={n}
                      className={`flex h-9 flex-1 items-center justify-center rounded-md border font-mono text-[11px] ${
                        n === 9
                          ? "border-a-accent bg-a-accent text-a-on-accent"
                          : "border-a-line text-a-muted"
                      }`}
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-6"
            label="Outbound"
            title="Campaigns and email series."
            text="Segmented email campaigns, mobile push, in-app banners and carousels, and multi-step series with waits, rules and goals, sent from your own verified domain."
            links={[{ href: "/docs/guides/campaigns", label: "Campaigns & series" }]}
            media={
              <div className="flex items-baseline gap-2 px-6 pb-6 md:px-7 md:pb-7">
                <span className="text-[40px] leading-none font-medium tracking-[-0.04em]">
                  {formatCount(pricing.includedCampaignEmails)}
                </span>
                <span className="text-sm text-a-muted">emails a month included</span>
              </div>
            }
          />
        </div>
      </section>

      {/* MOBILE */}
      <section id="mobile" className="relative isolate overflow-hidden border-y border-a-line">
        <div className="site-container grid items-center gap-14 py-24 md:py-36 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="home-reveal relative mx-auto w-full max-w-[300px] lg:max-w-[320px]">
            <div
              aria-hidden="true"
              className="absolute inset-[-20%] -z-10 bg-[radial-gradient(closest-side,rgb(92_225_230/0.14),transparent)]"
            />
            <div className="home-phone">
              <Shot
                name="mobile"
                alt="The answel admin app on a phone, showing a conversation answered by the AI agent"
                sizes="320px"
              />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <SectionHead
              kicker="Mobile"
              title="Answer from your phone. Ship native messaging."
              intro="The answel admin app for iOS and Android keeps support moving, with push notifications sent directly through APNs and FCM. In your own apps, the Swift, Kotlin and React Native SDKs render the messenger, AI agent, tickets and help center natively, identify users with HMAC and track custom events."
            />
            <div className="home-reveal min-w-0">
              <MobileSdkTabs />
            </div>
          </div>
        </div>
      </section>

      {/* DEVELOPERS AND AGENTS */}
      <section id="developers" className="site-container py-24 md:py-36">
        <div className="home-panel dark home-reveal grid items-start gap-12 p-5 text-a-text sm:p-10 lg:grid-cols-[0.95fr_1.05fr] lg:p-14">
          <div className="flex min-w-0 flex-col gap-6">
            <Kicker>For developers and agents</Kicker>
            <h2 className="text-[36px] leading-[1.04] font-medium tracking-[-0.045em] sm:text-[44px] lg:text-[46px] xl:text-[52px]">
              Your code can drive it.
              <br />
              <span className="text-a-muted">So can your agents.</span>
            </h2>
            <p className="text-[17px] leading-relaxed text-a-muted">
              The same objects everywhere: conversations, contacts, tickets, articles. Keys scoped to
              one workspace, read-only or read and write.
            </p>
            <dl className="flex flex-col text-[15px]">
              {[
                ["REST", "A complete API with an OpenAPI 3.1 spec at api.answel.com/v1"],
                ["Webhooks", "Signed Standard Webhooks with retries and an event log"],
                ["MCP", "Claude, ChatGPT and Cursor at mcp.answel.com/mcp, by API key or OAuth"],
                ["AGPL-3.0", "The code we run is public, and you can host it yourself"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-4 border-t border-white/[0.07] py-3 last:border-b">
                  <dt className="w-[84px] shrink-0 font-mono text-[12px] leading-6 text-a-accent uppercase">
                    {k}
                  </dt>
                  <dd className="text-a-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <DevCodeTabs />
            <div className="flex flex-col gap-3">
              <p className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-a-muted">
                <span className="text-a-accent">MCP tools out of the box</span>
                <span>600 req/min · idempotency keys · audit logged</span>
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {mcpTools.map((tool) => (
                  <li key={tool}>
                    <code className="block rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-a-text">
                      {tool}
                    </code>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* OPEN SOURCE, HOSTING AND COMPLIANCE */}
      <section id="open-source" className="site-container pb-24 md:pb-36">
        <SectionHead
          kicker="Open source & compliance"
          title="Public code. Clear data practices."
          intro="Inspect the exact code that runs in production, host it yourself under AGPL-3.0 or let us run it for you, with transparent legal and GDPR documentation."
        />
        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <article className="home-card home-reveal flex flex-col gap-5 p-7 md:p-9">
            <p className="font-mono text-[11px] tracking-[0.12em] text-a-accent uppercase">
              Open source & hosting
            </p>
            <h3 className="text-[24px] leading-tight font-medium tracking-[-0.025em]">
              AGPL-3.0 code on GitHub. Cloud hosted or self-hosted.
            </h3>
            <ul className="flex flex-col gap-3 text-[15px] text-a-muted">
              {[
                "Every production deployment is published on GitHub under the GNU AGPL-3.0, linked from the app and the widget.",
                "The managed cloud runs on Convex Cloud, AWS Lightsail and Cloudflare, with live uptime on status.answel.com.",
                "Prefer full control? Self-host the published code on your own infrastructure, with no feature lock-in.",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <Check />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap gap-3 pt-2">
              <a href={links.github} className="site-btn-secondary !text-sm">
                View source on GitHub
              </a>
              <Link href="/security" className="site-btn-secondary !text-sm">
                Security
              </Link>
            </div>
          </article>
          <article className="home-card home-reveal flex flex-col gap-5 p-7 md:p-9">
            <p className="font-mono text-[11px] tracking-[0.12em] text-a-muted uppercase">
              Data & compliance
            </p>
            <h3 className="text-[24px] leading-tight font-medium tracking-[-0.025em]">
              Built in France, with full data portability.
            </h3>
            <ul className="flex flex-col gap-3 text-[15px] text-a-muted">
              {[
                "Operated by Kirako SASU (Paris, France), with a published Data Processing Agreement covering international transfers.",
                "A public sub-processors page with an RSS feed. Error reports are stripped of visitor data and stored in the EU.",
                "Export any visitor or your whole workspace as JSON, or delete it from the app at any time. No tracking cookies on answel.com.",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <Check />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap gap-x-5 pt-2">
              <TextLink href="/dpa">DPA →</TextLink>
              <TextLink href="/subprocessors">Sub-processors →</TextLink>
              <TextLink href="/privacy">Privacy →</TextLink>
            </div>
          </article>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="relative isolate overflow-hidden border-t border-a-line">
        <div className="home-glow" />
        <div className="site-container py-24 md:py-36">
          <SectionHead
            center
            kicker="Pricing"
            title="One plan. Everything included."
            intro={`No feature gates, no sales calls, no per-resolution AI fees. Try every feature free for ${pricing.trialDays} days, without a card.`}
          />
          <div className="mx-auto mt-14 grid max-w-[980px] gap-4 md:mt-20 md:grid-cols-2">
            <div className="home-card home-reveal flex flex-col gap-6 p-7 md:p-9">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] tracking-[0.12em] text-a-muted uppercase">
                  Standard plan
                </p>
                <span className="rounded-md border border-a-line px-2 py-0.5 font-mono text-[11px] text-a-muted">
                  Per workspace
                </span>
              </div>
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-[56px] leading-none font-medium tracking-[-0.05em] md:text-[64px]">
                  {usd(pricing.plan.month)}
                </span>
                <span className="text-a-muted">
                  / month excl. tax ({eur(pricing.plan.month)} in Europe)
                </span>
              </p>
              <ul className="grid gap-2.5 text-[15px] text-a-muted sm:grid-cols-2">
                {[
                  "All features included",
                  `${pricing.includedSeats} seats (+${usd(pricing.extraSeat.month)} each extra)`,
                  `${formatCount(pricing.includedAiReplies)} AI replies / month`,
                  `${formatCount(pricing.includedCampaignEmails)} campaign emails / month`,
                  "Prepaid AI & email packs",
                  `Yearly: ${usd(pricing.plan.year)} (2 months free)`,
                ].map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <Check />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-3 pt-2">
                <a href={links.signup} className="site-btn-secondary">
                  Start free trial
                </a>
                <Link href="/pricing" className="site-btn-secondary">
                  Full pricing & packs
                </Link>
              </div>
            </div>

            <div className="home-card home-reveal flex flex-col gap-6 p-7 !shadow-[0_0_0_1px_rgb(92_225_230/0.45),0_30px_80px_-30px_rgb(92_225_230/0.35)] md:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-mono text-[11px] tracking-[0.12em] text-a-accent uppercase">
                  Founder price
                </p>
                <FounderSpots />
              </div>
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-[56px] leading-none font-medium tracking-[-0.05em] md:text-[64px]">
                  {usd(pricing.founder.month)}
                </span>
                <span className="text-a-muted">
                  / month excl. tax ({eur(pricing.founder.month)} in Europe)
                </span>
              </p>
              <p className="text-[15px] leading-relaxed text-a-muted">
                For the first {pricing.founder.slots} paying workspaces ({usd(pricing.founder.year)}
                /year on annual billing). Yours for as long as you stay subscribed. Applies to the
                base plan; extra seats and prepaid packs stay at standard rates.
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-4 pt-2">
                <a href={links.signup} className="site-btn-primary">
                  Claim founder price
                </a>
                <span className="font-mono text-[12px] text-a-muted">
                  {pricing.trialDays} days free · no card
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section id="compare" className="site-container pb-24 md:pb-36">
        <SectionHead
          kicker="Compare"
          title="answel, Intercom, Crisp and Chatwoot."
          intro={`Every figure comes from each vendor's public pricing page, read on ${comparedOn}, in US dollars excluding tax.`}
        />
        <div
          className="home-card home-reveal mt-12 overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label="Pricing and feature comparison between answel, Intercom, Crisp and Chatwoot"
        >
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <caption className="sr-only">
              Factual comparison of answel, Intercom, Crisp and Chatwoot as of {comparedOn}
            </caption>
            <thead>
              <tr className="border-b border-a-line">
                <th scope="col" className="w-[150px] p-4 font-mono text-[11px] font-medium text-a-muted uppercase">
                  As of {comparedOn}
                </th>
                <th scope="col" className="bg-white/[0.03] p-4 text-base font-medium text-a-accent">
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
                  <th scope="row" className="p-4 align-top font-mono text-[11px] font-medium text-a-muted uppercase">
                    {row.label}
                  </th>
                  <td className="bg-white/[0.03] p-4 align-top text-a-text">{answelCompare[row.key]}</td>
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
          <TextLink href="/compare">Full comparison →</TextLink>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-a-line">
        <div className="site-container grid gap-12 py-24 md:py-36 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="flex flex-col gap-4">
            <SectionHead kicker="FAQ" title="Questions, answered." />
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
              <div key={item.q} className="flex flex-col gap-2 border-t border-a-line py-6 last:border-b">
                <dt className="text-[17px] font-medium text-a-text">{item.q}</dt>
                <dd className="text-[15px] leading-relaxed text-a-muted">{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section className="relative isolate overflow-hidden border-t border-a-line">
        <div className="home-glow" />
        <div className="home-grain" />
        <div className="site-container flex flex-col items-center py-28 text-center md:py-44">
          <h2 className="home-reveal text-[44px] leading-[1] font-medium tracking-[-0.055em] sm:text-[64px] md:text-[88px]">
            <span className="home-title">Start answering today.</span>
          </h2>
          <p className="home-reveal mt-6 max-w-[520px] text-[17px] text-a-muted md:text-lg">
            {pricing.trialDays} days free, no card. Then {usd(pricing.plan.month)} a month per
            workspace, everything included.
          </p>
          <div className="home-reveal mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <a href={links.signup} className="site-btn-primary !min-h-12 !px-7 !text-base">
              Start free trial
            </a>
            <Link href="/docs/quickstart" className="site-btn-secondary !min-h-12 !px-7 !text-base">
              Quickstart guide
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
