import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { links, siteUrl, supportReplyPromise } from "@/lib/shared";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { comparedOn, competitors, teamOfThree } from "@/lib/competitors";
import { Check } from "@/components/site/section";
import { FounderNote } from "@/components/site/founder-note";
import { CopyButton, HomeEffects, InstallSnippet, LiveWidgetButton } from "@/components/site/home-interactive";
import { AppWindow, Shot, shots, srcSet } from "@/components/site/home/shots";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { GithubIcon } from "@/components/site/home/icons";

/*
 * Home page, rebuilt around one reader and one promise (docs/decisions/
 * 2026-12-28-refonte-page-accueil.md): software run by one to five people, support without a
 * support team. Real captures only, one idea per section, the regular price from lib/pricing.ts.
 * The founder offer lives in the strip above the header and in FounderNote; both remove
 * themselves at the deadline.
 */

const pageTitle = "answel: customer support for solo founders and small teams";
const pageDescription = `Chat, email and a help center in one inbox, for software run by one to five people. The AI answers what your articles cover and hands you the rest. $${pricing.plan.month} a month for three seats.`;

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
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "answel" }],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: ["/og.png"],
  },
};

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

const mcpUrl = "https://mcp.answel.com/mcp";

/*
 * Clients documented in content/docs/mcp.mdx, each linked to its section. Logos state a
 * compatibility, never a customer (docs/decisions/2026-12-14-logos-homepage.md).
 */
const themed = (name: string) => ({
  onDark: `/logos/${name}-on-dark.svg`,
  onLight: `/logos/${name}-on-light.svg`,
});
const mcpClients: { name: string; href: string; mark: BrandMark }[] = [
  { name: "Claude", href: "/docs/mcp#claudeai-and-chatgpt", mark: { src: "/logos/claude.svg", size: 20 } },
  { name: "ChatGPT", href: "/docs/mcp#claudeai-and-chatgpt", mark: { src: themed("openai"), size: 30 } },
  { name: "Cursor", href: "/docs/mcp#cursor", mark: { src: themed("cursor"), size: 19 } },
  { name: "VS Code", href: "/docs/mcp#vs-code", mark: { src: "/logos/vscode.svg", size: 18 } },
];

/* An example on the demo workspace of the captures. The tool names are those of the MCP server. */
const session: { from: "you" | "claude"; text: string; tool?: string }[] = [
  { from: "you", text: "Anyone waiting for me?" },
  {
    from: "claude",
    tool: "list_conversations",
    text: "Three people. Priya's webhook checks fail since she rotated her secret: her app parses the JSON first. Sofia needs an invoice with her VAT number. Kenji gets no push on TestFlight.",
  },
  { from: "you", text: "Tell Priya to use express.raw() on that route." },
  { from: "claude", tool: "reply_to_conversation", text: "Sent, signed with your name." },
  { from: "you", text: "Write it up for the help center too." },
  {
    from: "claude",
    tool: "create_article",
    text: "Draft saved: \"Verify webhook signatures in Express\". Once you publish it, the AI can answer that question.",
  },
];

const included: { title: string; text: string; href: string }[] = [
  { title: "Email in the same inbox", text: "Forward your address, reply from one place.", href: "/features/shared-inbox" },
  { title: "Tickets", text: "For what takes more than one message.", href: "/features/tickets" },
  { title: "Product tours", text: "Show new users where to click.", href: "/features/product-tours" },
  { title: "Checklists", text: "The first steps, ticked off as they go.", href: "/features/checklists" },
  { title: "Surveys", text: "Ask one question at the right moment.", href: "/features/surveys" },
  { title: "Email campaigns", text: `${formatCount(pricing.includedCampaignEmails)} emails a month included.`, href: "/features/outbound" },
  { title: "Mobile SDKs", text: "The same chat in your iOS, Android or React Native app.", href: "/features/chat-widget" },
  { title: "API and webhooks", text: "Plug support into the rest of your product.", href: "/features/api-mcp" },
];

const faqItems = [
  {
    q: "What happens after the 14 days?",
    a: `You choose. Subscribe and nothing changes. If you do not, your workspace becomes read-only, the chat hides itself from your site, and the data is deleted ${pricing.deletionAfterDays} days later. We never ask for a card to start.`,
  },
  {
    q: `What if I need more than ${pricing.includedSeats} seats or ${formatCount(pricing.includedAiReplies)} AI replies?`,
    a: `An extra seat is ${usd(pricing.extraSeat.month)} a month. AI replies come in prepaid packs, from ${usd(pricing.aiPacks[0].price)} for ${formatCount(pricing.aiPacks[0].replies)}, valid ${pricing.aiPackValidityMonths} months. With no reply left, the AI passes every new conversation to you. Nothing is billed without you buying it.`,
  },
  {
    q: "What if I have no help articles yet?",
    a: "The chat and the inbox work without them. The AI only answers from your content, so it will pass everything to you at first. Turn the answers you repeat into articles, and it takes over those questions one by one.",
  },
  {
    q: "Can I host it myself?",
    a: "Yes. answel is under the GNU AGPL-3.0 and the code we run in production is published on GitHub.",
  },
  {
    q: "Who handles my users' data?",
    a: "Kirako, a company in Paris, France. The data processing agreement and the list of sub-processors are public. You can export or delete a visitor, or the whole workspace, from the app.",
  },
];

/* ---------- small building blocks ---------- */

function SectionHead({ title, intro }: { title: ReactNode; intro?: ReactNode }) {
  return (
    <div className="home-reveal flex max-w-[720px] flex-col gap-4">
      <h2 className="text-[34px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[44px] md:text-[54px]">
        {title}
      </h2>
      {intro && <p className="text-[17px] leading-relaxed text-pretty text-a-muted md:text-lg">{intro}</p>}
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  const className =
    "inline-flex min-h-8 items-center text-[15px] text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent";
  return href.startsWith("http") ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="home-reveal flex max-w-[440px] flex-col items-start gap-3">
      <h3 className="text-[24px] leading-[1.15] font-medium tracking-[-0.03em] md:text-[30px]">{title}</h3>
      <div className="flex flex-col items-start gap-3 text-[16px] leading-relaxed text-pretty text-a-muted md:text-[17px]">
        {children}
      </div>
    </div>
  );
}

function Hairline() {
  return <div className="home-hairline site-container !px-0" aria-hidden="true" />;
}

/* ---------- page ---------- */

export default function HomePage() {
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
        <div className="site-container pt-14 md:pt-20">
          <h1 className="home-rise max-w-[1100px] text-[44px] leading-[1] font-medium tracking-[-0.05em] text-balance sm:text-[64px] lg:text-[88px]">
            <span className="home-title">Support your users without a support team.</span>
          </h1>
          <div className="mt-7 flex flex-col gap-7 md:mt-9 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
            <p className="home-rise home-rise-2 max-w-[600px] text-[17px] leading-relaxed text-pretty text-a-muted md:text-[19px]">
              answel is the chat, the inbox and the help center for software run by one to five
              people. Its AI answers what your articles already cover. You get the rest.
            </p>
            <div className="home-rise home-rise-3 flex flex-none flex-col gap-3">
              <div className="flex flex-col gap-3 sm:flex-row">
                <a
                  href={links.signup}
                  className="site-btn-primary !min-h-12 !px-7 !text-base"
                  data-analytics-cta="home_hero"
                >
                  Start free trial
                </a>
                <a href="#how" className="site-btn-secondary !min-h-12 !px-7 !text-base">
                  See how it works
                </a>
              </div>
              <p className="text-center text-[13.5px] text-a-muted sm:text-left">
                {pricing.trialDays} days free, no card. Then {usd(pricing.plan.month)} a month.
              </p>
            </div>
          </div>
        </div>

        {/* The inbox on a wide screen, the conversation alone on a phone. */}
        <div className="home-stage mx-auto mt-10 w-full max-w-[1264px] px-4 sm:px-8 md:mt-14">
          <AppWindow url="app.answel.com" className="home-rise-img">
            <picture>
              <source
                media="(max-width: 639px)"
                srcSet={srcSet("conversation")}
                sizes="calc(100vw - 32px)"
                width={shots.conversation.w}
                height={shots.conversation.h}
              />
              <Shot
                name="inbox"
                alt="The answel inbox: a user asks why webhook checks fail, the AI answers from the help center, then a teammate adds the exact fix."
                sizes="(max-width: 1264px) calc(100vw - 64px), 1200px"
                priority
              />
            </picture>
          </AppWindow>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="site-container scroll-mt-16 py-24 md:py-36">
        <SectionHead title="Answer a question once." />

        <div className="mt-14 grid items-center gap-10 md:mt-20 lg:grid-cols-[1fr_1.25fr] lg:gap-20">
          <Step title="You write the answer down.">
            <p>
              Publish it in your help center, on your own domain. Your users can search it, and the
              AI reads it.
            </p>
            <TextLink href="/features/help-center">Help center</TextLink>
          </Step>
          <div className="home-reveal">
            <AppWindow url="help.lumen.dev">
              <Shot
                name="helpCenter"
                alt="A help center in the customer's own color, with a search field, three collections and a list of articles."
                sizes="(max-width: 1023px) calc(100vw - 64px), 620px"
              />
            </AppWindow>
          </div>
        </div>

        <div className="mt-20 grid items-center gap-10 md:mt-28 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
          <div className="home-reveal order-2 lg:order-1">
            <AppWindow url="app.answel.com/settings">
              <Shot
                name="settingsAi"
                alt="AI settings: the content the AI may use, a confidence threshold at 72%, its tone, and the message sent when it hands over."
                sizes="(max-width: 1023px) calc(100vw - 64px), 620px"
              />
            </AppWindow>
          </div>
          <div className="order-1 lg:order-2">
            <Step title="The AI gives it to the next person who asks.">
              <p>
                It answers in the chat on your site and shows the article it used. When it is not
                sure enough, it stops and passes the conversation to you. You set how sure it has to
                be.
              </p>
              {liveWidget ? <LiveWidgetButton /> : <TextLink href="/features/ai-agent">AI agent</TextLink>}
            </Step>
          </div>
        </div>
      </section>

      <Hairline />

      {/* ANSWER FROM CLAUDE */}
      <section id="claude" className="site-container scroll-mt-16 py-24 md:py-36">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
          <div className="flex flex-col items-start gap-8 lg:sticky lg:top-28 lg:self-start">
            <SectionHead
              title="Do your support from Claude."
              intro="Already working in Claude, ChatGPT or Cursor? Connect your workspace and go through your messages from there. It can read, reply, handle tickets and draft articles. Give it read-only access if you prefer to send replies yourself."
            />
            <ul className="home-reveal flex flex-wrap gap-x-6 gap-y-3">
              {mcpClients.map((c) => (
                <li key={c.name}>
                  <Link
                    href={c.href}
                    className="inline-flex min-h-8 items-center gap-2 text-[15px] text-a-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
                  >
                    <span className="grid size-7 place-items-center">
                      <BrandLogo mark={c.mark} />
                    </span>
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <figure className="home-terminal home-reveal m-0 min-w-0">
            <ol className="flex flex-col gap-6 p-6 text-[15.5px] leading-relaxed md:p-9 md:text-[16.5px]">
              {session.map((m) => (
                <li
                  key={m.text}
                  className={
                    m.from === "you"
                      ? "max-w-[85%] self-end rounded-2xl bg-white/[0.08] px-4 py-2.5 text-white"
                      : "max-w-[92%] text-white/75"
                  }
                >
                  <span className="sr-only">{m.from === "you" ? "You: " : "Claude: "}</span>
                  {m.tool && (
                    <span className="mb-1.5 block font-mono text-[12px] text-[#5ce1e6]">{m.tool}</span>
                  )}
                  {m.text}
                </li>
              ))}
            </ol>
            <figcaption className="flex items-center justify-between gap-3 border-t border-white/[0.07] py-2.5 pr-3 pl-6 md:pl-9">
              <span className="min-w-0 text-[13px] text-white/60">
                <span className="block">Example on our demo workspace. To connect yours:</span>
                <code className="block truncate font-mono text-[12.5px] text-white">{mcpUrl}</code>
              </span>
              <CopyButton text={mcpUrl} label="Copy the MCP server address" compact />
            </figcaption>
          </figure>
        </div>
      </section>

      <Hairline />

      {/* ALSO INCLUDED */}
      <section id="included" className="site-container scroll-mt-16 py-24 md:py-32">
        <SectionHead title="The rest is there when you need it." />
        <ul className="home-reveal mt-12 grid gap-x-16 md:mt-16 md:grid-cols-2">
          {included.map((f) => (
            <li key={f.title} className="border-t border-a-line">
              <Link
                href={f.href}
                className="group flex min-h-16 flex-col justify-center gap-0.5 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
              >
                <span className="flex-none text-[17px] font-medium underline-offset-4 group-hover:underline">
                  {f.title}
                </span>
                <span className="text-[15px] text-a-muted sm:text-right">{f.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* PRICING */}
      <section id="pricing" className="relative isolate scroll-mt-16">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <Hairline />
        <div className="site-container grid gap-16 py-24 md:py-36 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <div className="flex flex-col items-start gap-7">
            <SectionHead title="One price for the whole team." />
            <p className="home-reveal flex items-baseline gap-3">
              <span className="text-[80px] leading-none font-medium tracking-[-0.06em] tabular-nums md:text-[112px]">
                {usd(pricing.plan.month)}
              </span>
              <span className="text-[17px] text-a-muted">a month, excl. tax</span>
            </p>
            <FounderNote />
            <ul className="home-reveal grid gap-2.5 text-[16px] text-a-muted">
              {[
                "Every feature, no higher plan",
                `${pricing.includedSeats} seats`,
                `${formatCount(pricing.includedAiReplies)} AI replies a month`,
                `${formatCount(pricing.includedCampaignEmails)} campaign emails a month`,
              ].map((line) => (
                <li key={line} className="flex gap-3">
                  <Check />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="home-reveal flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <a href={links.signup} className="site-btn-primary !min-h-12 !px-7" data-analytics-cta="home_pricing">
                Start free trial
              </a>
              <Link href="/pricing" className="site-btn-secondary !min-h-12 !px-7">
                Pricing details
              </Link>
            </div>
          </div>

          <div className="home-reveal self-end">
            <h3 className="text-[19px] font-medium tracking-[-0.02em]">What a team of three pays each month</h3>
            <dl className="mt-5">
              <div className="flex items-baseline justify-between gap-6 border-t border-a-strong py-5">
                <div>
                  <dt className="text-[17px] font-medium text-a-accent">answel</dt>
                  <dd className="mt-0.5 text-[14.5px] text-a-muted">
                    Everything. {formatCount(pricing.includedAiReplies)} AI replies.
                  </dd>
                </div>
                <dd className="text-[28px] font-medium tracking-[-0.03em] text-a-accent tabular-nums">
                  {usd(pricing.plan.month)}
                </dd>
              </div>
              {teamOfThree.map((c) => (
                <div key={c.name} className="flex items-baseline justify-between gap-6 border-t border-a-line py-5">
                  <div>
                    <dt className="text-[17px] font-medium">{c.name}</dt>
                    <dd className="mt-0.5 text-[14.5px] text-pretty text-a-muted">{c.detail}</dd>
                  </div>
                  <dd className="text-[28px] font-medium tracking-[-0.03em] tabular-nums">{usd(c.month)}</dd>
                </div>
              ))}
            </dl>
            <p className="border-t border-a-line pt-5 text-[13.5px] leading-relaxed text-a-muted">
              Read on {comparedOn} on the pages of{" "}
              {competitors.map((c, i) => (
                <span key={c.name}>
                  <a href={c.pricingUrl} className="underline underline-offset-2 hover:text-a-text" rel="noopener">
                    {c.name}
                  </a>
                  {i === competitors.length - 1 ? "" : i === competitors.length - 2 ? " and " : ", "}
                </span>
              ))}
              . Crisp and Chatwoot also have a free plan for two people, without AI. Crisp has a $45 plan
              without a knowledge base, and Intercom starts new customers at $19 a seat.{" "}
              <Link href="/compare" className="text-a-accent underline underline-offset-2">
                Full comparison
              </Link>
            </p>
          </div>
        </div>
      </section>

      <Hairline />

      {/* WHO BUILDS IT */}
      <section id="founder" className="site-container scroll-mt-16 py-24 md:py-32">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-20">
          <div className="home-reveal flex flex-col gap-5">
            <p className="text-[24px] leading-[1.35] tracking-[-0.02em] text-pretty md:text-[32px]">
              I&apos;m Gauthier Huguenin. I run Kirako, a company in Paris that builds AI agents for
              businesses. answel launched in December 2026 and handles the chat on kirako.ai.
            </p>
            <p className="text-[16px] text-a-muted">
              <a
                href="https://x.com/leploutos"
                className="text-a-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                Gauthier on X
              </a>
            </p>
          </div>
          <div className="home-reveal flex flex-col items-start gap-5 text-[16px] leading-relaxed text-a-muted">
            <p>
              The code we run is public, under the AGPL. Read it, or host it yourself. Your data can
              be exported or deleted from the app at any time.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <a
                href={links.github}
                className="inline-flex min-h-8 items-center gap-2 text-[15px] text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                <GithubIcon /> Source code
              </a>
              <TextLink href="/security">Security</TextLink>
              <TextLink href={links.status}>Status</TextLink>
            </div>
            {/* Official "Powered by AWS" logo, unmodified, linked as the AWS co-marketing page asks. */}
            <a href="https://aws.amazon.com/what-is-cloud-computing" className="inline-flex" rel="noopener">
              <img
                src="/logos/powered-by-aws-on-dark.png"
                alt="Powered by AWS"
                width={100}
                height={36}
                className="logo-on-dark"
                loading="lazy"
                decoding="async"
              />
              <img
                src="/logos/powered-by-aws-on-light.png"
                alt="Powered by AWS"
                width={100}
                height={36}
                className="logo-on-light"
                loading="lazy"
                decoding="async"
              />
            </a>
          </div>
        </div>
      </section>

      <Hairline />

      {/* FAQ */}
      <section id="faq" className="site-container scroll-mt-16 grid gap-12 py-24 md:py-32 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
        <SectionHead
          title="Before you start."
          intro={
            <>
              Another question? Write to{" "}
              <a href={links.support} className="text-a-accent underline underline-offset-2">
                {links.supportEmail}
              </a>
              . {supportReplyPromise}
            </>
          }
        />
        <div className="home-faq home-reveal">
          {faqItems.map((item) => (
            <details key={item.q} name="faq">
              <summary>{item.q}</summary>
              <div className="home-faq-answer">
                <p className="pb-6 text-[16px] leading-relaxed text-a-muted">{item.a}</p>
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan !h-[560px]" aria-hidden="true" />
        <Hairline />
        <div className="site-container flex flex-col items-start gap-8 py-24 md:py-36">
          <h2 className="home-reveal max-w-[900px] text-[44px] leading-[1] font-medium tracking-[-0.05em] text-balance sm:text-[64px] lg:text-[80px]">
            <span className="home-title">One script tag and you are open.</span>
          </h2>
          <div className="home-reveal flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-12 !px-7 !text-base"
              data-analytics-cta="home_final"
            >
              Start free trial
            </a>
            <InstallSnippet />
          </div>
          <TextLink href="/docs/quickstart">Read the quickstart</TextLink>
        </div>
      </section>
    </div>
  );
}
