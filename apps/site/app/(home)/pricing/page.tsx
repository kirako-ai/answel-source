import type { Metadata } from "next";
import { SiteLink as Link } from "@/components/site/site-link";
import { HomeEffects } from "@/components/site/home-interactive";
import { PricingPlans } from "@/components/site/pricing-plans";
import { FounderBar } from "@/components/site/founder/founder-bar";
import { Check } from "@/components/site/section";
import { formatCount, pricing } from "@/lib/pricing";
import { links, supportReplyPromise } from "@/lib/shared";

export const metadata: Metadata = {
  title: "Pricing",
  description: `One plan at $${pricing.plan.month} a month per workspace (${pricing.plan.month} € in Europe), excluding tax: every feature, ${pricing.includedSeats} seats and ${pricing.includedAiReplies} AI replies a month. ${pricing.trialDays}-day free trial, no card.`,
  alternates: { canonical: "/pricing" },
};

const guarantees = [
  "No per-resolution AI fees",
  "No feature gates",
  `${pricing.trialDays}-day free trial, no card`,
  "GNU AGPL-3.0 open source",
];

const faq = [
  {
    q: "What happens when the trial ends?",
    a: `Without a subscription, your workspace becomes read-only and the widget is hidden. Your data is deleted ${pricing.deletionAfterDays} days later. Subscribe at any point to pick up where you left off. The trial needs no card, so nothing is charged by surprise.`,
  },
  {
    q: "Euros or dollars?",
    a: "Euros if you are billed in the European Economic Area, Switzerland or the United Kingdom, dollars everywhere else. The amount is the same in both currencies. Prices exclude tax; tax is calculated at checkout.",
  },
  {
    q: "What counts as an AI reply?",
    a: `Each answer the AI agent sends. Your plan includes ${formatCount(pricing.includedAiReplies)} a month. Translating a conversation and replies written by your team never count. When you run out, the agent hands the conversation to your team until you add a prepaid pack or the month resets.`,
  },
  {
    q: "How long does the Founder price last?",
    a: `Start your ${pricing.trialDays}-day free trial with no card. Subscribe on or before ${pricing.founder.endsAtLabel} to lock $${pricing.founder.month}/month (${pricing.founder.month} € in Europe) — nothing is charged until your free trial ends (as long as more than 48 hours remain), and you can cancel in one click. You keep that price for as long as your subscription stays active. The Founder price covers the plan, not add-ons such as extra seats or packs.`,
  },
  {
    q: "Can I cancel?",
    a: "Anytime, from the app. You keep full access until the end of the period you paid for. Payments are not refunded.",
  },
  {
    q: "How does a seat work?",
    a: `A seat is a member of the workspace, whatever their role. ${pricing.includedSeats} are included. An extra seat is billed pro rata when you add it and leaves the next invoice when you remove it.`,
  },
  {
    q: "Can I self-host answel? What about GDPR?",
    a: `Yes. answel is open source under the GNU AGPL-3.0 and the code is public, so you can run it yourself. The hosted version is the paid plan above. For GDPR, we publish a data processing agreement and the list of subprocessors, and you can delete your account and data from the app. Write to ${links.privacyEmail} for anything specific.`,
  },
];

export default function PricingPage() {
  return (
    <div className="home-page">
      <HomeEffects />

      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-5 pt-16 pb-14 text-center md:pt-20">
          <p className="answel-label">PRICING</p>
          <h1 className="home-title max-w-[900px] text-[40px] leading-[1.05] font-medium tracking-[-0.05em] md:text-[64px]">
            One plan. Everything included.
          </h1>
          <p className="max-w-[640px] text-lg text-a-muted">
            No tiers, no feature gates, no sales call. Try every feature free for{" "}
            {pricing.trialDays} days, no card needed, then pay one flat price per workspace.
          </p>
          <ul className="mt-3 flex max-w-[900px] flex-wrap justify-center gap-x-6 gap-y-3 text-sm text-a-muted">
            {guarantees.map((g) => (
              <li key={g} className="flex items-center gap-2">
                <Check />
                <span className="text-a-text">{g}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <PricingPlans />

      <section className="border-t border-white/[0.07]">
        <div className="site-container grid gap-12 py-16 md:py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="flex flex-col gap-3">
            <p className="answel-label">FAQ</p>
            <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
              Questions, answered.
            </h2>
            <p className="text-a-muted">
              Something else? Write to{" "}
              <a href={links.support} className="text-a-accent underline underline-offset-2">
                {links.supportEmail}
              </a>
              . {supportReplyPromise}
            </p>
          </div>
          <div className="home-faq">
            {faq.map((item) => (
              <details key={item.q} name="pricing-faq">
                <summary>{item.q}</summary>
                <div className="home-faq-answer">
                  <p className="pb-6 text-[15px] leading-relaxed text-a-muted">{item.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <div className="home-hairline" />
        <div className="site-container flex flex-col items-center gap-6 py-20 text-center md:py-24">
          <h2 className="home-title max-w-[720px] text-[36px] leading-[1.05] font-medium tracking-[-0.045em] md:text-[52px]">
            Start your {pricing.trialDays}-day free trial
          </h2>
          <p className="max-w-[520px] text-a-muted">
            Every feature, no card. Cancel anytime from the app.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-12 !px-7 !text-base"
              data-analytics-cta="pricing_bottom"
            >
              Start your {pricing.trialDays}-day free trial
            </a>
            <Link href="/compare" className="site-btn-secondary !min-h-12 !px-7 !text-base">
              Compare competitors
            </Link>
          </div>
        </div>
      </section>
      <FounderBar />
    </div>
  );
}
