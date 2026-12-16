import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { PricingCalculator } from "@/components/site/pricing-calculator";
import { CompareMatrix } from "@/components/site/compare-matrix";
import { PromoPrice } from "@/components/site/promo-price";
import { comparedOn, competitors } from "@/lib/competitors";
import { formatCount, formatPrice, pricing } from "@/lib/pricing";
import { links } from "@/lib/shared";

export const metadata: Metadata = {
  title: "answel vs Intercom, Crisp and Chatwoot",
  description:
    "Compare answel's flat price with Intercom, Crisp and Chatwoot: an interactive cost calculator and every figure taken from the vendor's own pricing page.",
  alternates: { canonical: "/compare" },
};

const usd = (n: number) => formatPrice(n, "usd");
const logo = (name: string) => `/logos/${name}`;

/* Competitor logos, by the name used in lib/competitors.ts (decision of 2026-12-14 on logos). */
const marks: Record<string, BrandMark> = {
  Intercom: { src: { onDark: logo("intercom-on-dark.svg"), onLight: logo("intercom-on-light.svg") }, size: 20 },
  Crisp: { src: logo("crisp.png"), size: 19 },
  Chatwoot: { src: logo("chatwoot.svg"), size: 20 },
};

function Mark({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span className={`home-logo-tile ${size === "sm" ? "home-logo-tile-sm" : ""}`} aria-hidden="true">
      {name === "answel" ? (
        <img src="/favicon.svg" alt="" width={18} height={18} decoding="async" draggable={false} />
      ) : (
        <BrandLogo mark={marks[name]} scale={0.9} />
      )}
    </span>
  );
}

/* ---------- pricing table ---------- */

const answelPricing = {
  basis: "Per workspace",
  entry: `${usd(pricing.plan.month)}/month (${pricing.includedSeats} seats). Extra seat: ${usd(pricing.extraSeat.month)}/month. Founder price ${usd(pricing.founder.month)}/month until ${pricing.founder.endsAtLabel}.`,
  aiAgent: `${formatCount(pricing.includedAiReplies)} AI replies a month included, then prepaid packs from ${usd(pricing.aiPacks[0].price)} for ${formatCount(pricing.aiPacks[0].replies)} replies.`,
  helpCenter: "Included.",
  toursAndSurveys: "Included.",
  freeTrial: `${pricing.trialDays} days, no card. No free plan.`,
};

const pricingRows: { key: keyof typeof answelPricing; label: string }[] = [
  { key: "basis", label: "Pricing basis" },
  { key: "entry", label: "Plans" },
  { key: "aiAgent", label: "AI agent" },
  { key: "helpCenter", label: "Help center" },
  { key: "toursAndSurveys", label: "Tours & surveys" },
  { key: "freeTrial", label: "Free trial" },
];

/* ---------- switching cards ---------- */

const switching: { from: string; title: string; body: string; points: string[] }[] = [
  {
    from: "Intercom",
    title: "Switching from Intercom",
    body: "Stop paying per seat, per AI resolution and again for tours.",
    points: [
      "$29 per seat a month on Essential, billed annually",
      "$0.99 for every Fin AI outcome",
      "From $99 a month for tours, checklists and surveys",
      `answel: ${usd(pricing.plan.month)} a month, ${pricing.includedSeats} seats and ${formatCount(pricing.includedAiReplies)} AI replies included`,
    ],
  },
  {
    from: "Crisp",
    title: "Switching from Crisp",
    body: "Help center, tickets, tours, surveys and MCP without climbing to the $295 Plus plan.",
    points: [
      "Knowledge base from Essentials, $95 a month",
      "Ticketing listed on Plus, $295 a month",
      "Tours and surveys not listed on the pricing page",
      `answel: every feature in one plan at ${usd(pricing.plan.month)} a month`,
    ],
  },
  {
    from: "Chatwoot",
    title: "Managed answel or self-hosted Chatwoot",
    body: "The same open-source transparency, without running the servers yourself.",
    points: [
      "GNU AGPL-3.0: the code we deploy is public on GitHub",
      "No servers, upgrades or backups to look after",
      "AI playground, tours, surveys and native mobile SDKs built in",
      "An MCP server for Claude, ChatGPT and Cursor",
    ],
  },
];

function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase">{children}</p>;
}

function Heading({ label, title, intro }: { label: string; title: ReactNode; intro?: ReactNode }) {
  return (
    <div className="flex max-w-[720px] flex-col gap-3">
      <Label>{label}</Label>
      <h2 className="text-[32px] leading-[1.08] font-medium tracking-[-0.04em] text-balance md:text-[44px]">
        <span className="home-title">{title}</span>
      </h2>
      {intro && <p className="text-a-muted text-balance">{intro}</p>}
    </div>
  );
}

function Sources() {
  return (
    <p className="text-xs leading-relaxed text-a-muted">
      Sources, read on {comparedOn}:{" "}
      {competitors.map((c, i) => (
        <span key={c.name}>
          <a href={c.pricingUrl} className="text-a-accent underline underline-offset-2" rel="noopener">
            {c.name} pricing
          </a>
          {i < competitors.length - 1 ? ", " : "."}
        </span>
      ))}{" "}
      US dollars, excluding tax. Prices change: check the vendor&apos;s page before you decide. &quot;Not listed&quot;
      means we could not find it on that page, not that the product lacks it.
    </p>
  );
}

export default function ComparePage() {
  return (
    <div className="home-page">
      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col items-center pt-14 pb-12 text-center md:pt-20 md:pb-16">
          <Label>Compare</Label>
          <h1 className="mt-5 max-w-[980px] text-[40px] leading-[1.02] font-medium tracking-[-0.05em] text-balance sm:text-[56px] md:text-[72px]">
            <span className="home-title">One flat price.</span>
            <br />
            <span className="home-title-dim">Zero per-resolution AI surprises.</span>
          </h1>
          <p className="mt-5 max-w-[640px] text-[17px] leading-relaxed text-balance text-a-muted md:text-[19px]">
            answel is one plan at <PromoPrice suffix="/month" /> per workspace, with {pricing.includedSeats} seats,{" "}
            {formatCount(pricing.includedAiReplies)} AI replies and every feature included. Move the sliders and see what
            the same team pays elsewhere.
          </p>
          <ul className="mt-8 flex flex-wrap items-center justify-center gap-2.5" aria-label="Products compared">
            {["answel", ...competitors.map((c) => c.name)].map((name, i) => (
              <li key={name} className="flex items-center gap-2.5">
                {i === 1 && (
                  <span className="mr-0.5 font-mono text-[11px] text-a-muted uppercase" aria-hidden="true">
                    vs
                  </span>
                )}
                <span
                  className={`flex items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-medium ${
                    name === "answel"
                      ? "text-a-accent shadow-[inset_0_0_0_1px_rgb(92_225_230/0.45),0_0_24px_rgb(92_225_230/0.15)]"
                      : "text-a-text shadow-[inset_0_0_0_1px_var(--answel-border)]"
                  }`}
                >
                  <Mark name={name} />
                  {name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CALCULATOR */}
      <section id="calculator" className="site-container pb-16 md:pb-20">
        <PricingCalculator variant="full" />
      </section>

      <div className="home-hairline" aria-hidden="true" />

      {/* FULL 56-FEATURE MATRIX */}
      <section id="matrix" className="site-container flex flex-col gap-8 py-16 md:py-20">
        <Heading
          label="Feature-by-feature"
          title={
            <>
              56 features in one plan at <PromoPrice suffix="/month" />.
            </>
          }
          intro="Filter by category, search any capability, or toggle only the differences where answel includes what others gate behind higher tiers, add-ons, or leave out. The iOS and Android admin apps are coming soon."
        />
        <CompareMatrix />
      </section>

      <div className="home-hairline" aria-hidden="true" />

      {/* PRICING TABLE */}
      <section id="pricing" className="site-container flex flex-col gap-8 py-16 md:py-20">
        <Heading
          label="Vendor pricing pages"
          title="Exact terms as published."
          intro={`Every figure comes from the vendor's own pricing page, read on ${comparedOn}, in US dollars excluding tax.`}
        />
        <div className="home-card">
          <div
            className="home-compare-wrap overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Pricing comparison between answel, Intercom, Crisp and Chatwoot"
          >
            <table className="home-compare w-full min-w-[880px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Pricing of answel, Intercom, Crisp and Chatwoot, read on {comparedOn}
              </caption>
              <thead>
                <tr className="border-b border-a-line">
                  <th scope="col" className="w-[150px] p-4 font-mono text-[11px] font-medium text-a-muted">
                    As of {comparedOn}
                  </th>
                  <th scope="col" className="home-col p-4 text-base font-medium text-a-accent">
                    <span className="flex items-center gap-2.5">
                      <Mark name="answel" />
                      answel
                    </span>
                  </th>
                  {competitors.map((c) => (
                    <th key={c.name} scope="col" className="p-4 text-base font-medium">
                      <span className="flex items-center gap-2.5">
                        <Mark name={c.name} />
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pricingRows.map((row) => (
                  <tr key={row.key} className="border-b border-a-line">
                    <th scope="row" className="p-4 align-top font-mono text-[11px] font-medium text-a-muted uppercase">
                      {row.label}
                    </th>
                    <td className="home-col p-4 align-top font-medium text-a-text">{answelPricing[row.key]}</td>
                    {competitors.map((c) => (
                      <td key={c.name} className="p-4 align-top text-a-text/90">
                        {c[row.key]}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="p-4 align-top font-mono text-[11px] font-medium text-a-muted uppercase">
                    Notes
                  </th>
                  <td className="home-col p-4 align-top text-a-text">
                    Excluding tax. {formatPrice(pricing.plan.month, "eur")} in Europe.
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
        </div>
        <Sources />
      </section>

      <div className="home-hairline" aria-hidden="true" />

      {/* SWITCHING */}
      <section id="switching" className="site-container flex flex-col gap-10 py-20 md:py-28">
        <Heading label="Switching" title="Coming from somewhere else?" />
        <div className="grid gap-4 md:grid-cols-3">
          {switching.map((s) => (
            <article key={s.from} className="home-card flex flex-col gap-5 p-6 md:p-7">
              <div className="flex items-center gap-3">
                <Mark name={s.from} size="md" />
                <span aria-hidden="true" className="font-mono text-a-muted">
                  →
                </span>
                <Mark name="answel" size="md" />
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-xl font-medium tracking-[-0.02em]">{s.title}</h3>
                <p className="text-sm text-a-muted">{s.body}</p>
              </div>
              <ul className="mt-auto flex flex-col gap-2.5 border-t border-a-line pt-5 text-[13px]">
                {s.points.map((p, i) => (
                  <li key={p} className="flex gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`mt-[7px] size-1.5 flex-none rounded-full ${i === s.points.length - 1 || s.from === "Chatwoot" ? "bg-a-accent" : "bg-a-muted/50"}`}
                    />
                    <span className={i === s.points.length - 1 || s.from === "Chatwoot" ? "text-a-text" : "text-a-muted"}>
                      {p}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="site-container pb-24 md:pb-32">
        <div className="home-card home-card-founder flex flex-col gap-8 p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div className="flex max-w-[620px] flex-col gap-3">
            <Label>Founder price</Label>
            <h2 className="text-[30px] leading-[1.08] font-medium tracking-[-0.04em] md:text-[40px]">
              <span className="home-title">One plan, every feature.</span>
            </h2>
            <p className="text-a-muted">
              {usd(pricing.founder.month)} a month ({formatPrice(pricing.founder.month, "eur")} in Europe) instead of{" "}
              {usd(pricing.plan.month)}, available until {pricing.founder.endsAtLabel} and kept for as long as you stay
              subscribed. It applies to the plan, not to add-ons. {pricing.trialDays}-day free trial, no card.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-12 !px-7 !text-base"
              data-analytics-cta="compare_bottom"
            >
              Start free trial
            </a>
            <Link href="/pricing" className="site-btn-secondary !min-h-12 !px-7 !text-base">
              See pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
