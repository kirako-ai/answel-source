import type { Metadata } from "next";
import Link from "next/link";
import { comparedOn, competitors } from "@/lib/competitors";
import { formatPrice, pricing } from "@/lib/pricing";
import { links } from "@/lib/shared";
import { PageHero, Section } from "@/components/site/section";

export const metadata: Metadata = {
  title: "answel vs Intercom, Crisp and Chatwoot",
  description:
    "How answel's pricing compares with Intercom, Crisp and Chatwoot, with each figure taken from the vendor's own pricing page.",
  alternates: { canonical: "/compare" },
};

const usd = (n: number) => formatPrice(n, "usd");

const answel = {
  name: "answel",
  basis: "Per workspace",
  entry: `${usd(pricing.plan.month)}/month (${pricing.includedSeats} seats). Extra seat: ${usd(pricing.extraSeat.month)}/month.`,
  aiAgent: `${pricing.includedAiReplies} AI replies a month included, then prepaid packs from ${usd(pricing.aiPacks[0].price)} for ${pricing.aiPacks[0].replies.toLocaleString("en-US")} replies.`,
  helpCenter: "Included.",
  toursAndSurveys: "Included.",
  freeTrial: `${pricing.trialDays} days, no card. No free plan.`,
};

const rows: { key: keyof typeof answel; label: string }[] = [
  { key: "basis", label: "Pricing basis" },
  { key: "entry", label: "Plans" },
  { key: "aiAgent", label: "AI agent" },
  { key: "helpCenter", label: "Help center" },
  { key: "toursAndSurveys", label: "Product tours and surveys" },
  { key: "freeTrial", label: "Free trial" },
];

export default function ComparePage() {
  return (
    <>
      <PageHero
        label="Compare"
        title="answel, Intercom, Crisp and Chatwoot."
        lead={`answel is one plan at ${usd(pricing.plan.month)} a month per workspace, every feature included. Here is what the others list on their own pricing pages, in US dollars, excluding tax.`}
      />

      <section className="site-container pb-16 md:pb-24">
        <div
          className="overflow-x-auto rounded-2xl border border-a-line"
          tabIndex={0}
          aria-label="Pricing comparison table"
        >
          <table className="w-full min-w-[880px] border-collapse text-left text-sm">
            <caption className="sr-only">
              Pricing of answel, Intercom, Crisp and Chatwoot, read on {comparedOn}
            </caption>
            <thead>
              <tr className="border-b border-a-line">
                <th
                  scope="col"
                  className="w-[160px] p-4 font-mono text-xs font-medium text-a-muted"
                >
                  AS OF {comparedOn.toUpperCase()}
                </th>
                <th scope="col" className="bg-a-surface p-4 text-base font-medium">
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
              {rows.map((row) => (
                <tr key={row.key} className="border-b border-a-line last:border-b-0">
                  <th
                    scope="row"
                    className="p-4 align-top font-mono text-xs font-medium text-a-muted uppercase"
                  >
                    {row.label}
                  </th>
                  <td className="bg-a-surface p-4 align-top">{answel[row.key]}</td>
                  {competitors.map((c) => (
                    <td key={c.name} className="p-4 align-top text-a-muted">
                      {c[row.key as keyof typeof c]}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <th
                  scope="row"
                  className="p-4 align-top font-mono text-xs font-medium text-a-muted uppercase"
                >
                  Notes
                </th>
                <td className="bg-a-surface p-4 align-top">
                  Prices excluding tax. {formatPrice(pricing.plan.month, "eur")} in Europe.
                </td>
                {competitors.map((c) => (
                  <td key={c.name} className="p-4 align-top text-a-muted">
                    {c.note}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex flex-col gap-2 text-xs text-a-muted">
          <p>
            Sources, read on {comparedOn}:{" "}
            {competitors.map((c, i) => (
              <span key={c.name}>
                <a
                  href={c.pricingUrl}
                  className="text-a-accent underline underline-offset-2"
                  rel="noopener"
                >
                  {c.name} pricing
                </a>
                {i < competitors.length - 1 ? ", " : "."}
              </span>
            ))}{" "}
            Prices change: check the vendor&apos;s page before you decide. &quot;Not listed&quot;
            means we could not find it on that page, not that the product lacks it.
          </p>
        </div>
      </section>

      <Section label="In short" title="How they charge.">
        <div className="grid gap-5 md:grid-cols-3">
          <div className="flex flex-col gap-2 rounded-2xl border border-a-line p-6">
            <h3 className="font-medium">Intercom</h3>
            <p className="text-sm text-a-muted">
              Priced per seat. The AI agent is billed per outcome, and product tours, checklists and
              surveys come with a paid add-on.
            </p>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl border border-a-line p-6">
            <h3 className="font-medium">Crisp</h3>
            <p className="text-sm text-a-muted">
              Priced per workspace like answel, with features unlocked plan by plan: the knowledge
              base from Essentials, ticketing on Plus.
            </p>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl border border-a-line p-6">
            <h3 className="font-medium">Chatwoot</h3>
            <p className="text-sm text-a-muted">
              Open source and priced per agent in the cloud. If you would rather run the servers
              yourself, its Community Edition is free.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-2xl border border-a-accent p-6 md:flex-row md:items-center md:justify-between md:p-8">
          <div className="flex flex-col gap-1">
            <h3 className="text-xl font-medium tracking-[-0.02em]">
              answel: one plan, every feature.
            </h3>
            <p className="text-sm text-a-muted">
              Chat, inbox, tickets, help center, tours, surveys, campaigns, AI agent, API and MCP,
              for {usd(pricing.plan.month)} a month with {pricing.includedSeats} seats.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={links.signup} className="site-btn-primary">
              Start free trial
            </a>
            <Link href="/pricing" className="site-btn-secondary">
              See pricing
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
