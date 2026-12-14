import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { links, siteUrl } from "@/lib/shared";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { comparedOn, competitors } from "@/lib/competitors";
import { Check } from "@/components/site/section";
import { FounderSpots } from "@/components/site/founder-spots";
import {
  CodeTabs,
  HomeEffects,
  InstallSnippet,
  LiveWidgetButton,
  McpToolChips,
  NpsDemo,
  OnboardingDemo,
  StageSwitch,
  WidgetColors,
} from "@/components/site/home-interactive";
import { AppWindow, Shot, shots, srcSet, type ShotName } from "@/components/site/home/shots";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { CodeWindow } from "@/components/site/home/code-frame";
import { Highlight } from "@/components/site/home/highlight";
import { ArchitectureDiagram, FigAnswer, FigHandoff, SeriesDiagram } from "@/components/site/home/figures";
import {
  BookIcon,
  BracesIcon,
  ChatIcon,
  CursorIcon,
  GaugeIcon,
  GithubIcon,
  InboxIcon,
  KotlinIcon,
  McpIcon,
  ReactIcon,
  SendIcon,
  ShieldIcon,
  SwiftIcon,
  TerminalIcon,
  TicketIcon,
  WebhookIcon,
} from "@/components/site/home/icons";

/*
 * Home page, direction C in dark (decision of 2026-12-14, docs/decisions/
 * 2026-12-14-homepage-direction-c-sombre.md), refined by the ten improvements of
 * docs/design/homepage-improvements-2026-12-14.md: the product above the fold, an architectural
 * light system, living demos, code highlighted at build time. Same content scope as before.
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

/* Competitors in the comparison table, by the name used in lib/competitors.ts. */
const competitorMarks: Record<string, BrandMark> = {
  Intercom: { src: themed("intercom"), size: 20 },
  Crisp: { src: logo("crisp.png"), size: 19 },
  Chatwoot: { src: logo("chatwoot.svg"), size: 20 },
};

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

// The live support widget is on the page only when the build sets both values (support-widget.tsx).
const liveWidget = Boolean(
  process.env.NEXT_PUBLIC_ANSWEL_CONVEX_URL && process.env.NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID
);

/* ---------- code samples, highlighted at build time ---------- */

const scriptTag = `<script
  src="https://cdn.answel.com/widget.js"
  data-answel-workspace-id="…"
></script>`;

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

const mcpJson = `{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": { "Authorization": "Bearer \${ANSWEL_API_KEY}" }
    }
  }
}`;

const restCall = `curl "https://api.answel.com/v1/conversations?status=open" \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"

# OpenAPI 3.1 schema, no key needed
curl https://api.answel.com/v1/openapi.json`;

const webhookBody = `POST https://yourapp.com/webhooks/answel
webhook-signature: v1,K5oZfzN95Z9U…

{
  "type": "conversation.created",
  "apiVersion": "v1",
  "data": { "object": { "channel": "chat", "status": "open" } }
}`;

const webhookCopy = `{
  "type": "conversation.created",
  "apiVersion": "v1",
  "data": {
    "object": { "object": "conversation", "channel": "chat", "status": "open" }
  }
}`;

// The MCP session shown first in the developers panel: real tool names of the answel MCP server.
const mcpSession = [
  {
    tool: "list_conversations",
    args: '{ "status": "open", "query": "webhook" }',
    ms: 138,
    result: "3 open conversations",
  },
  {
    tool: "reply_to_conversation",
    args: '{ "conversationId": "cv_7f2…", "body": "Verify against the raw body…" }',
    ms: 164,
    result: "Replied, linked “Verify webhook signatures”",
  },
  {
    tool: "publish_article",
    args: '{ "articleId": "ar_91c…" }',
    ms: 121,
    result: "Live at help.lumen.dev/webhooks",
  },
];

function McpSession() {
  return (
    <div className="flex flex-col gap-3 p-4 font-mono text-[12px] leading-relaxed sm:p-5">
      <p className="text-a-text">
        <span className="text-a-accent">›</span> Triage the open webhook threads and publish the fix as
        a help article.
        <span className="home-cursor" aria-hidden="true" />
      </p>
      <ol className="flex flex-col gap-1.5">
        {mcpSession.map((c) => (
          <li key={c.tool} data-mcp-call={c.tool} className="home-mcp-call px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <i className="size-1.5 shrink-0 rounded-full bg-[#4ade80]" aria-hidden="true" />
                <span className="text-a-text">{c.tool}</span>
              </span>
              <span className="shrink-0 text-white/40 tabular-nums">{c.ms}ms</span>
            </div>
            <p className="mt-1 truncate pl-3.5 text-white/40">{c.args}</p>
            <p className="pl-3.5 text-[#9fe9ec]">→ {c.result}</p>
          </li>
        ))}
      </ol>
      <p className="text-white/45">
        Done. 3 replies drafted from the docs, 1 article published.
      </p>
    </div>
  );
}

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

/* A capture that peeks out of the bottom of a card, cropped by the card itself. */
function Peek({
  name,
  alt,
  zoom = "w-[150%] md:w-[135%]",
  sizes,
}: {
  name: ShotName;
  alt: string;
  zoom?: string;
  sizes: string;
}) {
  return (
    <div className="home-card-media h-[190px] px-6 pt-2 md:h-[230px] md:px-7">
      <div className={`home-window max-w-none ${zoom}`}>
        <Shot name={name} alt={alt} sizes={sizes} />
      </div>
    </div>
  );
}

function Hairline() {
  return <div className="home-hairline site-container !px-0" aria-hidden="true" />;
}

/* ---------- page ---------- */

export default function HomePage() {
  const answelCompare: Record<string, { key: string; detail: string }> = {
    basis: { key: "Per workspace", detail: `${pricing.includedSeats} seats included` },
    entry: {
      key: `${usd(pricing.plan.month)}/month`,
      detail: `${pricing.includedSeats} seats. Extra seat: ${usd(pricing.extraSeat.month)}/month.`,
    },
    aiAgent: {
      key: `${formatCount(pricing.includedAiReplies)} AI replies/month`,
      detail: `Included, then packs from ${usd(pricing.aiPacks[0].price)} / ${formatCount(pricing.aiPacks[0].replies)}.`,
    },
    helpCenter: { key: "Included", detail: "Custom domain & multilingual." },
    toursAndSurveys: { key: "Included", detail: "Tours, tooltips, checklists, surveys, series." },
    freeTrial: { key: `${pricing.trialDays} days, no card`, detail: "No free plan." },
  };

  const compareRows: { key: keyof typeof answelCompare & string; label: string }[] = [
    { key: "basis", label: "Pricing basis" },
    { key: "entry", label: "Plans" },
    { key: "aiAgent", label: "AI agent" },
    { key: "helpCenter", label: "Help center" },
    { key: "toursAndSurveys", label: "Tours & surveys" },
    { key: "freeTrial", label: "Free trial" },
  ];

  // First sentence of a vendor cell in bold, the rest as a secondary line.
  const splitCell = (v: string) => {
    const i = v.indexOf(". ");
    return i === -1 ? { key: v, detail: "" } : { key: v.slice(0, i + 1), detail: v.slice(i + 2) };
  };

  // OpenAPI and MCP moved to the "Works with" row below, which links each one to its docs.
  const proof = [
    { href: links.github, k: "GNU AGPL-3.0", v: "Exact deployed code on GitHub" },
    { href: links.status, k: "Live status", v: "App, API, widget and MCP uptime", live: true },
    { href: "/subprocessors", k: "DPA & sub-processors", v: "Published, with an RSS feed" },
    {
      href: "#pricing",
      k: `${usd(pricing.plan.month)} flat · ${pricing.includedSeats} seats`,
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
        <div className="site-container flex flex-col items-center pt-9 text-center md:pt-10">
          <Link
            href="/docs/mcp"
            className="home-rise group inline-flex max-w-full items-center gap-2.5 rounded-full bg-white/[0.03] py-1 pr-3.5 pl-1 text-[13px] text-a-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.09)] transition-colors hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
          >
            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[11px] font-medium text-a-accent">
              MCP
            </span>
            <span className="truncate">Connect Claude or ChatGPT to your inbox</span>
            <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </Link>

          <h1 className="home-rise home-rise-2 mt-5 text-[39px] leading-[1] min-[400px]:text-[42px] font-medium tracking-[-0.055em] text-balance sm:text-[68px] md:text-[84px] lg:text-[92px]">
            <span className="home-title">Talk to your users.</span>
            <br />
            <span className="home-title-dim">Ship the rest.</span>
          </h1>

          <p className="home-rise home-rise-3 mt-4 max-w-[640px] text-[17px] leading-relaxed text-balance text-a-muted md:text-[19px]">
            answel is customer messaging for developers and solo founders: a chat widget, a shared
            inbox, a help center and an AI&nbsp;agent that answers&nbsp;first.
          </p>

          <div className="home-rise home-rise-3 mt-6 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            <a href={links.signup} className="site-btn-primary !min-h-12 !px-7 !text-base">
              Start {pricing.trialDays}-day free trial
            </a>
            <InstallSnippet />
          </div>
          <Link
            href="/docs"
            className="home-rise home-rise-3 site-link mt-2 inline-flex min-h-8 items-center text-[14px]"
          >
            or read the docs →
          </Link>
        </div>

        {/* The product: inbox lit from behind, the widget in front. */}
        <div className="site-container mt-8 flex justify-center sm:hidden">
          <StageSwitch />
        </div>
        <div className="mx-auto mt-5 w-full max-w-[1240px] px-4 sm:mt-8 sm:px-8">
          <div data-home-stage data-view="inbox" className="home-stage home-rise-img">
            <figure data-only="inbox" className="home-shot home-fade sm:ml-auto sm:w-[94%]">
              <picture>
                <source
                  media="(max-width: 639px)"
                  srcSet={srcSet("conversation")}
                  sizes="100vw"
                  width={shots.conversation.w}
                  height={shots.conversation.h}
                />
                <img
                  src={shots.inbox.large}
                  srcSet={srcSet("inbox")}
                  sizes="(min-width: 1280px) 1120px, 92vw"
                  width={shots.inbox.w}
                  height={shots.inbox.h}
                  alt="The answel shared inbox of the Lumen demo workspace: a webhook question answered by the AI agent with two help center sources, then a teammate's follow-up"
                  fetchPriority="high"
                  decoding="async"
                  className="block h-auto w-full"
                />
              </picture>
            </figure>
            <div
              data-only="widget"
              className="home-float home-drift mx-auto w-[82%] max-w-[330px] sm:absolute sm:bottom-[4%] sm:-left-[1%] sm:mx-0 sm:w-[23%] sm:max-w-none"
            >
              <Shot
                name="widget"
                eager
                alt="The answel chat widget on a customer's site, in the customer's graphite theme, with an AI answer and its sources"
                sizes="(min-width: 1280px) 300px, (min-width: 640px) 24vw, 82vw"
              />
            </div>
          </div>
        </div>

        {/* Four facts anyone can check. */}
        <div className="site-container mt-8 md:mt-10">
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
                <a key={p.k} href={p.href}>
                  {body}
                </a>
              ) : (
                <Link key={p.k} href={p.href}>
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

      {/* HOW IT WORKS */}
      <section id="how" className="site-container pt-20 pb-16 md:pt-24 md:pb-20">
        <SectionHead
          center
          title="From script tag to inbox zero."
          intro="Install once. The AI agent takes the questions your docs already answer. Your team keeps the rest."
        />
        <ol className="home-reveal mt-10 grid md:mt-14 md:grid-cols-3">
          {[
            {
              n: "01",
              title: "Add the widget",
              text: "One tag on your site, or the iOS, Android and React Native SDKs. It takes your colors.",
              fig: (
                <CodeWindow className="w-full !rounded-xl">
                  <Highlight code={scriptTag} lang="html" numbers={false} />
                </CodeWindow>
              ),
            },
            {
              n: "02",
              title: "The AI agent answers",
              text: "From your help center, with sources. It hands over to a human when it should.",
              fig: <FigAnswer />,
            },
            {
              n: "03",
              title: "Your team follows up",
              text: "Chat and support email in one shared inbox, on the web, iOS and Android.",
              fig: <FigHandoff />,
            },
          ].map((step, i) => (
            <li
              key={step.n}
              className={`flex flex-col gap-6 py-8 md:px-8 md:py-2 ${i > 0 ? "border-t border-white/[0.07] md:border-t-0 md:border-l" : ""} ${i === 0 ? "md:pl-0" : ""} ${i === 2 ? "md:pr-0" : ""}`}
            >
              <span className="font-mono text-[11px] tracking-[0.08em] text-white/40 tabular-nums">
                FIG_{step.n}
              </span>
              <div className="flex h-[150px] items-center">{step.fig}</div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-[19px] font-medium tracking-[-0.02em]">
                  <span className="mr-2 font-mono text-[13px] text-a-accent tabular-nums">{step.n}</span>
                  {step.title}
                </h3>
                <p className="text-[15px] leading-relaxed text-a-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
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
            <AppWindow url="app.answel.com/settings#ai-agent" className="home-drift">
              <Shot
                name="settingsAi"
                alt="AI agent settings in the Lumen demo workspace: knowledge sources, confidence threshold, personality and handoff"
                sizes="(min-width: 1024px) 600px, 92vw"
              />
            </AppWindow>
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
            text="Forward your support address and reply from your verified domain in the same thread. Assign owners, write internal notes with @mentions, insert saved replies, snooze, search and resolve in bulk."
            links={[{ href: "/docs/guides/email-channel", label: "Email channel" }]}
            media={
              <Peek
                name="inbox"
                alt="The answel shared inbox with open, snoozed and AI-handled conversations"
                sizes="(min-width: 1024px) 900px, 140vw"
              />
            }
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-5"
            icon={<BookIcon />}
            title="Docs on your own domain."
            text="Articles and collections, translations, search engine indexing and view stats, on a domain like help.yourdomain.com. Every published article feeds the AI agent."
            links={[{ href: "/features", label: "All features" }]}
            media={
              <div className="home-card-media h-[190px] px-6 pt-2 md:h-[230px] md:px-7">
                <div className="home-window home-fade max-w-none w-[140%] md:w-[125%]">
                  <div className="flex items-center gap-3 border-b border-white/[0.06] px-3 py-2">
                    <span className="flex gap-1.5" aria-hidden="true">
                      <i className="size-2 rounded-full bg-white/[0.12]" />
                      <i className="size-2 rounded-full bg-white/[0.12]" />
                      <i className="size-2 rounded-full bg-white/[0.12]" />
                    </span>
                    <span className="home-addr w-[46%]">
                      <span aria-hidden="true">🔒</span> help.lumen.dev
                    </span>
                  </div>
                  <Shot
                    name="helpCenter"
                    alt="The Lumen help center with search and three collections"
                    sizes="(min-width: 1024px) 640px, 120vw"
                  />
                </div>
              </div>
            }
          />
          <FeatureCard
            className="md:col-span-3 lg:col-span-4"
            icon={<ChatIcon />}
            title="One script tag. Your colors."
            text="Renders in a shadow DOM, connects only when needed, speaks four languages, verifies signed-in users with HMAC-SHA256 and enforces your allowed origins."
            links={[{ href: "/docs/quickstart", label: "Quickstart" }]}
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
            text="Custom forms for bug reports, billing or domain setup. Turn any chat into a ticket; customers follow its status inside the widget."
            media={
              <Peek
                name="tickets"
                alt="The Lumen ticket list with submitted, in progress, waiting and resolved tickets and their priorities"
                zoom="w-[150%] md:w-[160%]"
                sizes="(min-width: 1024px) 640px, 140vw"
              />
            }
          />
          <FeatureCard
            className="md:col-span-6 lg:col-span-4"
            icon={<CursorIcon />}
            title="Tours, tooltips and checklists."
            text="Point at real elements of your app with a visual picker on your live pages, explain features in place and complete checklist tasks on events. No redeploy."
            links={[
              { href: "/docs/guides/product-tours", label: "Tours" },
              { href: "/docs/guides/tooltips", label: "Tooltips" },
              { href: "/docs/guides/checklists", label: "Checklists" },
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
            links={[{ href: "/docs/guides/surveys", label: "Surveys" }]}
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
            links={[{ href: "/docs/guides/campaigns", label: "Campaigns & series" }]}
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
                alt="The native answel iOS app: a visitor conversation about webhooks, on the App Store review demo account"
                sizes="300px"
              />
            </div>
            <div className="home-push home-drift top-[7%] -right-[10%] left-[6%] sm:-right-[26%] sm:left-[16%]" aria-hidden="true">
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
              intro="The answel admin app for iOS and Android keeps support moving, with push notifications sent directly through APNs and FCM. In your own apps, the Swift, Kotlin and React Native SDKs render the messenger, AI agent, tickets and help center natively, identify users with HMAC and track custom events."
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
        <div className="site-container grid items-start gap-12 py-16 md:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div className="flex min-w-0 flex-col gap-6">
            <SectionHead
              title={
                <>
                  <span className="block">Built for your code.</span>
                  <span className="block text-a-muted">Ready for your agents.</span>
                </>
              }
              intro="The same objects everywhere: conversations, contacts, tickets, articles. Keys scoped to one workspace, read-only or read and write."
            />
            <dl className="home-reveal flex flex-col text-[15px]">
              {[
                ["REST", "A complete API with an OpenAPI 3.1 spec at api.answel.com/v1"],
                ["Webhooks", "Signed Standard Webhooks with retries and an event log"],
                ["MCP", "Claude, ChatGPT and Cursor at mcp.answel.com/mcp, by API key or OAuth"],
                ["AGPL-3.0", "The code we run is public, and you can host it yourself"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-4 border-t border-white/[0.07] py-3 last:border-b">
                  <dt className="w-[84px] shrink-0 font-mono text-[12px] leading-6 text-a-accent">{k}</dt>
                  <dd className="text-a-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="home-reveal flex min-w-0 flex-col gap-5">
            <CodeTabs
              label="Developer interfaces"
              minHeight="318px"
              tabs={[
                {
                  key: "session",
                  label: "MCP session",
                  shortLabel: "Session",
                  icon: <TerminalIcon />,
                  title: "Claude Code · answel MCP server",
                  copy: mcpJson,
                  docs: { href: "/docs/mcp", label: "MCP docs" },
                  panel: <McpSession />,
                },
                {
                  key: "mcp",
                  label: "mcp.json",
                  shortLabel: "MCP",
                  icon: <McpIcon />,
                  title: "mcp.json · Claude Code, Cursor, VS Code",
                  copy: mcpJson,
                  docs: { href: "/docs/mcp", label: "MCP docs" },
                  panel: <Highlight code={mcpJson} lang="json" />,
                },
                {
                  key: "rest",
                  label: "REST",
                  icon: <BracesIcon />,
                  title: "REST API v1 · OpenAPI 3.1",
                  copy: restCall,
                  docs: { href: "/docs/api", label: "API reference" },
                  panel: <Highlight code={restCall} lang="bash" />,
                },
                {
                  key: "webhook",
                  label: "Webhooks",
                  shortLabel: "Hooks",
                  icon: <WebhookIcon />,
                  title: "Standard Webhooks · signed, retried",
                  copy: webhookCopy,
                  docs: { href: "/docs/webhooks", label: "Webhooks docs" },
                  panel: <Highlight code={webhookBody} lang="http" />,
                },
              ]}
            />
            <div className="flex flex-col gap-3">
              <p className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-a-muted">
                <span>MCP tools out of the box · select one to find it in the session</span>
                <span className="tabular-nums">600 req/min · idempotency keys · audit logged</span>
              </p>
              <McpToolChips tools={mcpTools} inSession={mcpSession.map((c) => c.tool)} />
            </div>
          </div>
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
            "Operated by Kirako SASU (Paris, France), with a published Data Processing Agreement covering international transfers.",
            "The managed cloud runs on Convex Cloud, AWS Lightsail and Cloudflare, with live uptime on status.answel.com.",
            "A public sub-processors page with an RSS feed. Error reports are stripped of visitor data and stored in the EU.",
            "Prefer full control? Self-host the published code on your own infrastructure, with no feature lock-in.",
            "Export any visitor or your whole workspace as JSON, or delete it from the app at any time. No tracking cookies on answel.com.",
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
          <div className="mx-auto mt-10 grid max-w-[980px] gap-4 md:mt-14 md:grid-cols-2" data-spotlight>
            <div className="home-card home-reveal flex flex-col gap-6 p-7 md:p-9">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[15px] font-medium text-a-text">Standard plan</p>
                <span className="rounded-md px-2 py-0.5 font-mono text-[11px] text-a-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
                  Per workspace
                </span>
              </div>
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-[56px] leading-none font-medium tracking-[-0.05em] tabular-nums md:text-[64px]">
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
                  <li key={line} className="flex gap-2.5 tabular-nums">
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

            <div className="home-card home-card-founder home-reveal flex flex-col gap-6 p-7 md:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px] font-medium text-a-accent">Founder price</p>
                <FounderSpots />
              </div>
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-[56px] leading-none font-medium tracking-[-0.05em] tabular-nums md:text-[64px]">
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
      <section id="compare" className="site-container pb-20 md:pb-24">
        <SectionHead
          title="answel, Intercom, Crisp and Chatwoot."
          intro={`Every figure comes from each vendor's public pricing page, read on ${comparedOn}, in US dollars excluding tax.`}
        />
        <div className="home-card home-reveal mt-12">
          <div
            className="home-compare-wrap overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Pricing and feature comparison between answel, Intercom, Crisp and Chatwoot"
          >
            <table className="home-compare w-full min-w-[820px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Factual comparison of answel, Intercom, Crisp and Chatwoot as of {comparedOn}
              </caption>
              <thead>
                <tr className="border-b border-white/[0.07]">
                  <th scope="col" className="w-[140px] p-4 font-mono text-[11px] font-medium text-a-muted">
                    As of {comparedOn}
                  </th>
                  <th scope="col" className="home-col p-4 text-base font-medium text-a-accent">
                    <span className="flex items-center gap-2.5">
                      <span className="home-logo-tile home-logo-tile-sm" aria-hidden="true">
                        <img src="/favicon.svg" alt="" width={18} height={18} decoding="async" draggable={false} />
                      </span>
                      answel
                    </span>
                  </th>
                  {competitors.map((c) => (
                    <th key={c.name} scope="col" className="p-4 text-base font-medium">
                      <span className="flex items-center gap-2.5">
                        {competitorMarks[c.name] && (
                          <span className="home-logo-tile home-logo-tile-sm" aria-hidden="true">
                            <BrandLogo mark={competitorMarks[c.name]} scale={0.9} />
                          </span>
                        )}
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {compareRows.map((row) => (
                  <tr key={row.key} className="border-b border-white/[0.07] last:border-b-0">
                    <th scope="row" className="p-4 align-top font-mono text-[11px] font-medium text-a-muted">
                      {row.label}
                    </th>
                    <td className="home-col p-4 align-top">
                      <span className="block font-medium text-a-text tabular-nums">{answelCompare[row.key].key}</span>
                      <span className="mt-1 block text-[13px] text-a-muted">{answelCompare[row.key].detail}</span>
                    </td>
                    {competitors.map((c) => {
                      const cell = splitCell(String(c[row.key as keyof typeof c]));
                      return (
                        <td key={c.name} className="p-4 align-top">
                          <span className="block text-a-text/90 tabular-nums">{cell.key}</span>
                          {cell.detail && <span className="mt-1 block text-[13px] text-a-muted">{cell.detail}</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
              .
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
    </div>
  );
}
