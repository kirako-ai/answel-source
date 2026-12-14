import type { Metadata } from "next";
import Link from "next/link";
import { links } from "@/lib/shared";
import { formatPrice, pricing } from "@/lib/pricing";
import { Section, StatusBadge } from "@/components/site/section";
import { FounderSpots } from "@/components/site/founder-spots";
import { productAreas } from "@/lib/features";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const conversations = [
  {
    name: "Mia Chen",
    age: "2m",
    text: "How do I identify logged-in users with the JS SDK?",
    tone: "ai",
    status: "AI ANSWERED",
  },
  {
    name: "Lucas Martin",
    age: "14m",
    text: "Webhook signature fails after rotating the secret",
    tone: "open",
    status: "OPEN",
  },
  {
    name: "Sara Okafor",
    age: "1h",
    text: "Can I move my help center to docs.mydomain.com?",
    tone: "snoozed",
    status: "SNOOZED",
  },
] as const;

const surfaces = [
  { label: "WEB", text: "Script tag or JavaScript SDK" },
  { label: "MOBILE SDK", text: "iOS, Android, React Native" },
  { label: "YOUR INBOX", text: "Web app, iOS and Android apps" },
  { label: "YOUR AGENTS", text: "API, webhooks, MCP server" },
];

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-a-line ${className}`}>
      {children}
    </div>
  );
}

function CardBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-a-line px-4 py-3 font-mono text-xs text-a-muted">
      {children}
    </div>
  );
}

export default function HomePage() {
  const usd = (n: number) => formatPrice(n, "usd");
  return (
    <>
      <section className="site-container flex flex-col items-center gap-6 pt-20 pb-16 text-center md:pt-24">
        <p className="rounded-full border border-a-line px-3.5 py-1.5 font-mono text-xs tracking-[0.08em] text-a-muted">
          CUSTOMER MESSAGING · OPEN SOURCE · MCP READY
        </p>
        <h1 className="max-w-[900px] text-[44px] leading-none font-medium tracking-[-0.045em] sm:text-[60px] md:text-[76px]">
          Customer messaging for developers.
        </h1>
        <p className="max-w-[640px] text-lg text-a-muted">
          Chat, shared inbox, help center, product tours and an AI agent, in one product. Install it
          with one script tag. Drive it from your code, or from your agents.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <a href={links.signup} className="site-btn-primary">
            Start free trial
          </a>
          <Link href="/docs" className="site-btn-secondary">
            Read the docs
          </Link>
        </div>
        <p className="font-mono text-xs text-a-muted">
          {pricing.trialDays} DAYS FREE · NO CARD · THEN {usd(pricing.plan.month)}/MONTH, EVERYTHING
          INCLUDED
        </p>
      </section>

      <section className="site-container pb-16 md:pb-24">
        <div className="grid gap-5 md:grid-cols-2">
          <Card className="flex flex-col bg-a-surface">
            <CardBar>
              <span>index.html</span>
              <span>HTML</span>
            </CardBar>
            <pre className="site-code">
              {'<script\n  src="'}
              <b>https://cdn.answel.com/widget.js</b>
              {'"\n  data-answel-convex-url="'}
              <b>https://…</b>
              {'"\n  data-answel-workspace-id="'}
              <b>ws_…</b>
              {'"\n></script>'}
            </pre>
            <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 border-t border-dashed border-a-strong px-5 py-4 font-mono text-xs text-a-muted">
              <span>OR</span>
              <span className="text-a-text">npm i @answel/react-native-sdk</span>
              <span>· SWIFT PACKAGE · GRADLE</span>
            </div>
          </Card>

          <Card className="flex flex-col gap-2.5 bg-a-surface p-4">
            <div className="flex items-center justify-between px-1 pb-1.5 font-mono text-xs text-a-muted">
              <span>INBOX · 3 OPEN</span>
              <span>ALL</span>
            </div>
            <ul className="flex flex-col gap-2.5" aria-label="Example inbox">
              {conversations.map((c, i) => (
                <li
                  key={c.name}
                  className={`flex flex-col gap-1.5 rounded-[10px] border px-3.5 py-3 ${
                    i === 0 ? "border-a-strong bg-a-surface-2" : "border-a-line"
                  }`}
                >
                  <div className="flex justify-between gap-3">
                    <span className="text-sm font-medium">{c.name}</span>
                    <span className="font-mono text-[11px] text-a-muted">{c.age}</span>
                  </div>
                  <p className="text-[13px] text-a-muted">{c.text}</p>
                  <StatusBadge tone={c.tone}>{c.status}</StatusBadge>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <ol
          aria-label="How answel fits in"
          className="mt-8 flex flex-wrap items-center justify-center gap-y-2 font-mono text-[11px] text-a-muted"
        >
          {["YOUR APP", "ANSWEL WIDGET", "AI AGENT", "YOUR INBOX · WEB · IOS · ANDROID"].map(
            (step, i) => (
              <li key={step} className="flex items-center">
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className="w-6 border-t border-dashed border-a-strong sm:w-10"
                  />
                )}
                <span
                  className={`rounded-[10px] px-3.5 py-2.5 ${
                    i === 1
                      ? "border border-a-accent text-a-accent"
                      : "border border-dashed border-a-strong"
                  }`}
                >
                  {step}
                </span>
              </li>
            )
          )}
        </ol>
      </section>

      <Section
        id="product"
        label="01 · Product"
        title="One tool instead of seven."
        intro="Everything you need to talk to your users, from the first visit to the support ticket. One install, one bill."
      >
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line sm:grid-cols-2 lg:grid-cols-4">
          {productAreas.map((area) => (
            <div key={area.label} className="flex flex-col gap-2 bg-a-bg p-6">
              <p className={`font-mono text-xs ${area.accent ? "text-a-accent" : "text-a-muted"}`}>
                {area.label}
              </p>
              <h3 className="font-medium">{area.title}</h3>
              <p className="text-sm text-a-muted">{area.short}</p>
            </div>
          ))}
        </div>
        <Link href="/features" className="site-btn-secondary self-start">
          All features
        </Link>
      </Section>

      <Section
        label="02 · Developers"
        title="Built for code, and for agents."
        intro="A REST API, webhooks for every event, and an MCP server. Your agent reads conversations, replies, triages tickets and updates the help center with a key scoped to one workspace."
      >
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="flex flex-col">
            <CardBar>REST API</CardBar>
            <pre className="site-code flex-1 bg-a-surface">
              {'curl https://api.answel.com/v1/conversations \\\n  -H "Authorization: Bearer '}
              <b>$ANSWEL_KEY</b>
              {'"'}
            </pre>
          </Card>
          <Card className="flex flex-col">
            <CardBar>WEBHOOK · conversation.created</CardBar>
            <pre className="site-code flex-1 bg-a-surface">
              {'{\n  "type": "'}
              <b>conversation.created</b>
              {'",\n  "data": { "object": { "id": "'}
              <b>js8d…</b>
              {'" } }\n}'}
            </pre>
          </Card>
          <Card className="flex flex-col">
            <CardBar>MCP · Claude, Cursor, any client</CardBar>
            <pre className="site-code flex-1 bg-a-surface">
              {'"answel": {\n  "url": "'}
              <b>https://mcp.answel.com/mcp</b>
              {'"\n}'}
            </pre>
          </Card>
        </div>
      </Section>

      <Section className="!grid items-center gap-12 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <p className="answel-label">03 · AI agent</p>
          <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
            Your AI agent answers first.
          </h2>
          <p className="text-a-muted">
            It answers your users from your help center and passes the conversation to a human when
            it should. On your site, it talks to visitors before they sign up, captures the lead,
            offers a meeting and sends it all to your CRM.
          </p>
          <ol className="mt-2 flex flex-col text-sm">
            {[
              `${pricing.includedAiReplies} AI replies a month included, then prepaid packs.`,
              "Conversations translated both ways, at no extra cost.",
              "No AI key to bring. It is part of the plan.",
            ].map((item, i) => (
              <li key={item} className="flex gap-3 border-t border-a-line py-3 last:border-b">
                <span className="w-8 font-mono text-a-muted">{String(i + 1).padStart(2, "0")}</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
        <Card className="flex flex-col gap-3 bg-a-surface p-5 text-sm">
          <p className="max-w-[80%] self-end rounded-[14px] bg-a-line px-3.5 py-2.5">
            Do you have an API to export conversations?
          </p>
          <div className="flex max-w-[85%] flex-col gap-2 self-start rounded-[14px] border border-a-line bg-a-bg px-3.5 py-2.5">
            <span className="font-mono text-[11px] text-a-accent">● AI AGENT</span>
            <span>
              Yes. List them with GET /v1/conversations, or export a whole workspace from Settings,
              Data &amp; privacy.
            </span>
            <span className="font-mono text-[11px] text-a-muted">SOURCE · Export your data</span>
          </div>
          <div className="flex flex-wrap gap-2 self-start" aria-hidden="true">
            <span className="rounded-full border border-a-strong px-3 py-1.5 text-[13px]">
              That helps
            </span>
            <span className="rounded-full border border-a-strong px-3 py-1.5 text-[13px]">
              Talk to a human
            </span>
          </div>
        </Card>
      </Section>

      <Section label="04 · Everywhere" title="Where your users are. Where you are.">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {surfaces.map((s) => (
            <div
              key={s.label}
              className="flex flex-col gap-2 rounded-2xl border border-dashed border-a-strong p-6"
            >
              <p className="font-mono text-xs text-a-muted">{s.label}</p>
              <p className="font-medium">{s.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section className="!grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-2xl border border-a-line p-8">
          <p className="answel-label">05 · Pricing</p>
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="text-[56px] leading-none font-medium tracking-[-0.04em]">
              {usd(pricing.plan.month)}
            </span>
            <span className="text-a-muted">/ month, excl. tax</span>
          </p>
          <p className="text-a-muted">
            One plan. Every feature, {pricing.includedSeats} seats and {pricing.includedAiReplies}{" "}
            AI replies a month. {formatPrice(pricing.plan.month, "eur")} in Europe.
          </p>
          <Link href="/pricing" className="site-btn-secondary mt-auto self-start">
            See pricing
          </Link>
        </div>
        <div className="flex flex-col gap-4 rounded-2xl border border-a-accent p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-xs tracking-[0.08em] text-a-accent">FOUNDER PRICE</p>
            <FounderSpots />
          </div>
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="text-[56px] leading-none font-medium tracking-[-0.04em]">
              {usd(pricing.founder.month)}
            </span>
            <span className="text-a-muted">/ month, excl. tax</span>
          </p>
          <p className="text-a-muted">
            For the first {pricing.founder.slots} paying workspaces. Yours for as long as you stay
            subscribed.
          </p>
          <a href={links.signup} className="site-btn-primary mt-auto self-start">
            Start free trial
          </a>
        </div>
      </Section>

      <Section className="items-center text-center">
        <p className="answel-label">06 · Open source</p>
        <h2 className="max-w-[760px] text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
          The code we run is public.
        </h2>
        <p className="max-w-[600px] text-a-muted">
          answel is licensed under AGPL-3.0. The exact code deployed in production is published, so
          you can read what handles your users&apos; messages.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <a href={links.github} className="site-btn-secondary font-mono !text-[13px]">
            VIEW SOURCE →
          </a>
          <Link href="/security" className="site-btn-secondary font-mono !text-[13px]">
            SECURITY
          </Link>
        </div>
      </Section>
    </>
  );
}
