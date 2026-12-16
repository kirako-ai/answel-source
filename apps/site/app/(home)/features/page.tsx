import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { Check } from "@/components/site/section";
import { AiPlaygroundDemo, EngageGalleryPreview, InboxShowcaseDemo } from "@/components/site/features-interactive";
import { FrameworkInstallHub } from "@/components/site/framework-install-hub";
import { McpShowcase } from "@/components/site/mcp-showcase";
import { PromoPrice } from "@/components/site/promo-price";
import { developerFeatures, productAreas, type ProductArea } from "@/lib/features";
import { pricing } from "@/lib/pricing";
import { links } from "@/lib/shared";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Chat widget, shared inbox, tickets, help center, product tours, surveys, email campaigns and an AI agent. Plus a REST API, webhooks and an MCP server for Claude, ChatGPT, Cursor and any remote MCP client.",
  alternates: { canonical: "/features" },
};

const area = (label: string): ProductArea => {
  const found = [...productAreas, ...developerFeatures].find((a) => a.label === label);
  if (!found) throw new Error(`Unknown product area: ${label}`);
  return found;
};

const nav = [
  { href: "#inbox", label: "Inbox" },
  { href: "#ai-agent", label: "AI agent" },
  { href: "#knowledge", label: "Knowledge" },
  { href: "#engage", label: "Engage" },
  { href: "#developers", label: "Developers" },
  { href: "#mcp", label: "MCP" },
];

function DetailList({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-3 text-[15px]">
      {items.map((d) => (
        <li key={d} className="flex gap-3">
          <Check />
          <span className="text-a-muted">{d}</span>
        </li>
      ))}
    </ul>
  );
}

/* One section: title and lead on one side, the details of one or more areas on the other, the demo below. */
function FeatureSection({
  id,
  label,
  title,
  lead,
  areas,
  flip = false,
  beam,
  children,
}: {
  id: string;
  label: string;
  title: string;
  lead: string;
  areas: ProductArea[];
  flip?: boolean;
  beam?: "cyan" | "plain";
  children: ReactNode;
}) {
  return (
    <section id={id} className="relative isolate scroll-mt-28">
      {beam && <div className={`home-beam ${beam === "cyan" ? "home-beam-cyan" : ""}`} aria-hidden="true" />}
      <div className="home-hairline site-container !px-0" aria-hidden="true" />
      <div className="site-container flex flex-col gap-10 py-16 md:py-24">
        <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-16">
          <div className={`flex flex-col gap-4 ${flip ? "lg:order-2" : ""}`}>
            <p className="font-mono text-xs tracking-[0.06em] text-a-accent">{label}</p>
            <h2 className="text-[32px] leading-[1.08] font-medium tracking-[-0.04em] text-balance md:text-[44px]">
              {title}
            </h2>
            <p className="max-w-[520px] text-lg text-a-muted">{lead}</p>
          </div>
          <div className={`flex flex-col gap-6 ${flip ? "lg:order-1" : ""}`}>
            {areas.map((a) => (
              <div key={a.label} className="flex flex-col gap-3">
                <p className="text-sm font-medium text-a-text">
                  <span className="mr-2 font-mono text-[11px] text-a-muted">{a.label}</span>
                  {a.title}
                </p>
                <DetailList items={a.details} />
                {a.docs && (
                  <Link href={a.docs} className="self-start font-mono text-xs text-a-accent underline underline-offset-2">
                    READ THE DOCS →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}

/* Help center on a custom domain: address bar, command-K search, four languages. */
function HelpCenterCard() {
  const results = [
    { title: "Verify webhook signatures", tag: "Developers" },
    { title: "Add the widget to Next.js", tag: "Getting started" },
    { title: "Rotate an API key", tag: "Security" },
  ];
  return (
    <div className="home-terminal mx-auto w-full max-w-[880px]">
      <div className="flex min-h-11 items-center gap-3 border-b border-white/[0.07] px-4">
        <span aria-hidden="true" className="flex gap-1.5">
          <i className="h-2 w-2 rounded-full bg-white/15" />
          <i className="h-2 w-2 rounded-full bg-white/15" />
          <i className="h-2 w-2 rounded-full bg-white/15" />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 font-mono text-[11.5px] text-white/70">
          <span aria-hidden="true" className="text-emerald-300">
            ●
          </span>
          <span className="truncate">https://help.yourcompany.com</span>
        </span>
        <ul className="flex gap-1" aria-label="Languages">
          {["EN", "FR", "ES", "DE"].map((l, i) => (
            <li
              key={l}
              className={`rounded-md px-2 py-1 font-mono text-[10.5px] ${
                i === 0 ? "bg-white/12 text-white" : "text-white/45"
              }`}
            >
              {l}
            </li>
          ))}
        </ul>
      </div>
      <div className="px-5 py-8 sm:px-10 sm:py-10">
        <p className="text-center text-xl font-medium tracking-[-0.02em] text-white sm:text-2xl">
          How can we help?
        </p>
        <div className="mx-auto mt-5 max-w-[520px] rounded-xl border border-white/14 bg-black/30">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-white/55">Search articles</span>
            <kbd className="rounded-md border border-white/15 px-2 py-0.5 font-mono text-[11px] text-white/60">⌘K</kbd>
          </div>
          <ul className="border-t border-white/[0.07]">
            {results.map((r) => (
              <li key={r.title} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                <span className="text-white/85">{r.title}</span>
                <span className="font-mono text-[10.5px] text-white/40">{r.tag}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-5 text-center font-mono text-[11px] text-white/45">
          Your domain · your languages · indexed by search engines
        </p>
      </div>
    </div>
  );
}

function ApiCard({ title, kicker, items, href }: { title: string; kicker: string; items: string[]; href: string }) {
  return (
    <div className="home-card flex flex-col gap-4 p-6">
      <p className="font-mono text-xs text-a-accent">{kicker}</p>
      <h3 className="text-xl font-medium tracking-[-0.02em]">{title}</h3>
      <DetailList items={items} />
      <Link href={href} className="mt-auto self-start font-mono text-xs text-a-accent underline underline-offset-2">
        READ THE DOCS →
      </Link>
    </div>
  );
}

export default function FeaturesPage() {
  const rest = area("REST API");
  const hooks = area("WEBHOOKS");

  return (
    <div className="home-page">
      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-5 pt-14 pb-12 text-center md:pt-20 md:pb-16">
          <p className="font-mono text-xs tracking-[0.06em] text-a-accent">PRODUCT</p>
          <h1 className="max-w-[900px] text-[36px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[54px] md:text-[66px]">
            <span className="home-title">The whole product, page by page.</span>
          </h1>
          <p className="max-w-[620px] text-lg text-a-muted">
            8 integrated pillars. One flat <PromoPrice suffix="/month" /> plan. Zero feature gates.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta="features_hero"
            >
              Start free trial
            </a>
            <Link href="/compare" className="site-btn-secondary">
              Compare 56 features
            </Link>
          </div>
        </div>
      </section>

      {/* STICKY JUMP NAV */}
      <div className="sticky top-14 z-30 border-y border-a-line bg-a-bg/70 backdrop-blur-xl backdrop-saturate-150">
        <nav aria-label="On this page" className="site-container flex gap-1 overflow-x-auto py-2">
          {nav.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="inline-flex min-h-9 flex-none items-center rounded-full px-4 text-sm text-a-muted transition-colors hover:bg-a-surface hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              {n.label}
            </a>
          ))}
        </nav>
      </div>

      <FeatureSection
        id="inbox"
        label="01 · INBOX AND TICKETS"
        title="One inbox for the whole team."
        lead="Chat and email land in the same place. Turn a conversation into a ticket when the answer needs time."
        areas={[area("INBOX"), area("TICKETS")]}
        beam="plain"
      >
        <InboxShowcaseDemo />
      </FeatureSection>

      <FeatureSection
        id="ai-agent"
        label="02 · AI AGENT"
        title="Answers first. Hands off to you."
        lead={`Claude answers from your own help center and docs, shows its sources, and brings in a person when it should. ${pricing.includedAiReplies} AI replies a month are included.`}
        areas={[area("AI AGENT")]}
        flip
        beam="cyan"
      >
        <AiPlaygroundDemo />
      </FeatureSection>

      <FeatureSection
        id="knowledge"
        label="03 · HELP CENTER"
        title="Docs on your own domain."
        lead="Write once, publish in four languages. Your articles also feed the AI agent's answers."
        areas={[area("HELP CENTER")]}
        beam="plain"
      >
        <HelpCenterCard />
      </FeatureSection>

      <FeatureSection
        id="engage"
        label="04 · ENGAGE"
        title="Nine ways to reach users at the right moment."
        lead="Tours, tooltips, checklists, surveys, in-app messages and email, sent to a segment instead of everyone."
        areas={[area("TOURS"), area("SURVEYS"), area("OUTBOUND")]}
        flip
        beam="cyan"
      >
        <EngageGalleryPreview />
      </FeatureSection>

      <FeatureSection
        id="developers"
        label="05 · DEVELOPERS"
        title="One install. Any stack."
        lead="A script tag on any site, or native SDKs in your app. Then a REST API and signed webhooks for everything else."
        areas={[area("CHAT")]}
        beam="plain"
      >
        <FrameworkInstallHub />
        <div className="grid gap-4 md:grid-cols-2">
          <ApiCard
            kicker="REST API"
            title={rest.title}
            items={[...rest.details, "Described in OpenAPI 3.1, with a typed reference."]}
            href={rest.docs ?? "/docs/api"}
          />
          <ApiCard
            kicker="WEBHOOKS"
            title="Standard Webhooks, signed and retried"
            items={[...hooks.details, "Follows the public Standard Webhooks specification, so existing libraries verify them."]}
            href={hooks.docs ?? "/docs/webhooks"}
          />
        </div>
      </FeatureSection>

      <FeatureSection
        id="mcp"
        label="06 · MCP"
        title="Let your agents run support."
        lead="One MCP endpoint for Claude, ChatGPT, Cursor and any remote MCP client. Your agents read conversations, reply, triage tickets and update the help center."
        areas={[area("MCP"), area("YOUR DATA")]}
        flip
        beam="cyan"
      >
        <McpShowcase />
      </FeatureSection>

      {/* FINAL CALL TO ACTION */}
      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan !h-[560px]" aria-hidden="true" />
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-6 py-20 text-center md:py-28">
          <h2 className="max-w-[820px] text-[36px] leading-[1.02] font-medium tracking-[-0.05em] text-balance sm:text-[56px] md:text-[68px]">
            <span className="home-title">Every feature. One plan. Start today.</span>
          </h2>
          <p className="max-w-[560px] text-lg text-a-muted">
            <PromoPrice suffix="/month" />, {pricing.trialDays} days free, no card. Founder price available until{" "}
            {pricing.founder.endsAtLabel}, kept as long as you stay subscribed.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta="features_bottom"
            >
              Start free trial
            </a>
            <Link href="/pricing" className="site-btn-secondary">
              Compare pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
