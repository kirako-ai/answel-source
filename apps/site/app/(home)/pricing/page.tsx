import type { Metadata } from "next";
import { PricingPlans } from "@/components/site/pricing-plans";
import { PageHero } from "@/components/site/section";
import { pricing } from "@/lib/pricing";
import { links } from "@/lib/shared";

export const metadata: Metadata = {
  title: "Pricing",
  description: `One plan at $${pricing.plan.month} a month per workspace (${pricing.plan.month} € in Europe), excluding tax: every feature, ${pricing.includedSeats} seats and ${pricing.includedAiReplies} AI replies a month. ${pricing.trialDays}-day free trial, no card.`,
  alternates: { canonical: "/pricing" },
};

const faq = [
  {
    q: "What happens when the trial ends?",
    a: `Without a subscription, your workspace becomes read-only and the widget is hidden. Your data is deleted ${pricing.deletionAfterDays} days later. Subscribe at any point to pick up where you left off.`,
  },
  {
    q: "Euros or dollars?",
    a: "Euros if you are billed in the European Economic Area, Switzerland or the United Kingdom, dollars everywhere else. Prices exclude tax; tax is calculated at checkout.",
  },
  {
    q: "What counts as an AI reply?",
    a: "Each answer the AI agent sends. Translating a conversation does not count. When you run out, the agent hands the conversation to your team until you add a pack or the month resets.",
  },
  {
    q: "Can I cancel?",
    a: "Anytime, from the app. You keep full access until the end of the period you paid for. Payments are not refunded.",
  },
  {
    q: "How does a seat work?",
    a: "A seat is a member of the workspace, whatever their role. An extra seat is billed pro rata when you add it and leaves the next invoice when you remove it.",
  },
];

export default function PricingPage() {
  return (
    <>
      <PageHero
        center
        label="Pricing"
        title="One plan. Everything included."
        lead={`No tiers, no feature gates, no sales call. Try it free for ${pricing.trialDays} days, no card needed.`}
      />
      <PricingPlans />

      <section className="border-t border-a-line">
        <div className="site-container grid gap-12 py-16 md:py-24 lg:grid-cols-2">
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
              .
            </p>
          </div>
          <dl className="flex flex-col">
            {faq.map((item) => (
              <div
                key={item.q}
                className="flex flex-col gap-1.5 border-t border-a-line py-5 last:border-b"
              >
                <dt className="font-medium">{item.q}</dt>
                <dd className="text-sm text-a-muted">{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
