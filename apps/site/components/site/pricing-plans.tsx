"use client";
import { useState, type ReactNode } from "react";
import { SiteLink as Link } from "./site-link";
import { formatCount, formatPrice, pricing, type Currency, type Period } from "@/lib/pricing";
import { links } from "@/lib/shared";
import { Check } from "./section";
import { FounderSpots, useFounderOffer } from "./founder-spots";
import { PromoPrice } from "./promo-price";
import { ReferenceNote } from "./reference-price";

const included = [
  `${pricing.includedSeats} seats included`,
  `${formatCount(pricing.includedAiReplies)} AI replies a month`,
  `${formatCount(pricing.includedCampaignEmails)} campaign emails a month`,
  "Chat widget, web and mobile",
  "Shared inbox and tickets",
  "Help center on your domain",
  "Tours, tooltips, checklists",
  "Surveys and in-app messages",
  "AI agent for users and visitors",
  "Automatic translation",
  "REST API, webhooks, MCP",
  "iOS and Android apps (coming soon)",
];

const replaces = [
  { name: "Live Chat & Shared Inbox", elsewhere: "$45–$145/mo elsewhere" },
  { name: "AI Support & Visitor Agent", elsewhere: "$0.99/resolution elsewhere" },
  { name: "Custom-Domain Help Center", elsewhere: "$49–$99/mo elsewhere" },
  { name: "Product Tours, Checklists & Surveys", elsewhere: "$99–$249/mo elsewhere" },
  { name: "Email Campaigns, Push & MCP Server", elsewhere: "$49–$199/mo elsewhere" },
];

/* Cheapest set of prepaid packs that covers `need` units (pack counts stay tiny, so brute force). */
function packCost(need: number, packs: readonly { size: number; price: number }[]): number {
  if (need <= 0) return 0;
  let best = Infinity;
  const walk = (i: number, covered: number, cost: number) => {
    if (covered >= need) {
      best = Math.min(best, cost);
      return;
    }
    if (i >= packs.length || cost >= best) return;
    const max = Math.ceil((need - covered) / packs[i].size);
    for (let n = 0; n <= max; n++) walk(i + 1, covered + n * packs[i].size, cost + n * packs[i].price);
  };
  walk(0, 0, 0);
  return best;
}

const aiPackList = pricing.aiPacks.map((p) => ({ size: p.replies, price: p.price }));
const emailPackList = pricing.emailPacks.map((p) => ({ size: p.emails, price: p.price }));

function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
  mono = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  mono?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 rounded-full border border-a-line p-1"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`min-h-9 cursor-pointer rounded-full px-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
              mono ? "font-mono text-xs" : "text-[13px]"
            } ${active ? "bg-a-text text-a-bg" : "text-a-muted hover:text-a-text"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  note,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  note: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <output htmlFor={id} className="font-mono text-sm text-a-accent tabular-nums">
          {formatCount(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-6 w-full cursor-pointer accent-[var(--answel-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
      />
      <p className="text-xs text-a-muted">{note}</p>
    </div>
  );
}

export function PricingPlans() {
  const [period, setPeriod] = useState<Period>("month");
  const [currency, setCurrency] = useState<Currency>("usd");
  const [seats, setSeats] = useState<number>(pricing.includedSeats);
  const [aiReplies, setAiReplies] = useState(500);
  const [emails, setEmails] = useState(2000);
  const offer = useFounderOffer();
  const founderOpen = offer ? offer.available : true;

  const fmt = (n: number) => formatPrice(n, currency);
  const per = period === "month" ? "month" : "year";
  const perShort = period === "month" ? "mo" : "yr";
  const periods = period === "month" ? 1 : 12;

  // Estimate. Packs are prepaid one-off purchases: shown as the cost of covering each month of usage.
  const extraSeats = Math.max(0, seats - pricing.includedSeats);
  const seatsCost = extraSeats * pricing.extraSeat[period];
  const aiCost = packCost(aiReplies - pricing.includedAiReplies, aiPackList) * periods;
  const emailCost = packCost(emails - pricing.includedCampaignEmails, emailPackList) * periods;
  const addOns = seatsCost + aiCost + emailCost;
  const totalStandard = pricing.plan[period] + addOns;
  const totalFounder = pricing.founder[period] + addOns;

  const rows: { label: string; detail: string; standard: number; founder: number }[] = [
    {
      label: "Base plan",
      detail: `${pricing.includedSeats} seats, ${formatCount(pricing.includedAiReplies)} AI replies, ${formatCount(pricing.includedCampaignEmails)} emails`,
      standard: pricing.plan[period],
      founder: pricing.founder[period],
    },
    {
      label: "Extra seats",
      detail: extraSeats ? `${extraSeats} × ${fmt(pricing.extraSeat[period])}` : "Included",
      standard: seatsCost,
      founder: seatsCost,
    },
    {
      label: "AI reply packs",
      detail: aiCost ? "Prepaid packs beyond the included replies" : "Covered by the included replies",
      standard: aiCost,
      founder: aiCost,
    },
    {
      label: "Email packs",
      detail: emailCost ? "Prepaid packs beyond the included emails" : "Covered by the included emails",
      standard: emailCost,
      founder: emailCost,
    },
  ];

  return (
    <>
      <div className="site-container flex flex-wrap justify-center gap-3">
        <Toggle
          label="Billing period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "month", label: "Monthly" },
            { value: "year", label: "Yearly · 2 months free" },
          ]}
        />
        <Toggle
          label="Currency"
          value={currency}
          onChange={setCurrency}
          mono
          options={[
            { value: "usd", label: "USD" },
            { value: "eur", label: "EUR" },
          ]}
        />
      </div>

      {/* Single flagship plan + transparent add-ons (zero duplication) */}
      <div
        data-spotlight
        className="site-container mt-10 grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]"
      >
        <div className="home-card home-card-founder flex flex-col gap-6 p-7 md:p-9">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-medium text-a-accent">
              {founderOpen ? "Founder price · All-in-one plan" : "All-in-one plan"}
            </h2>
            {founderOpen ? (
              <FounderSpots />
            ) : (
              <span className="rounded-md px-2 py-0.5 font-mono text-[11px] text-a-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
                PER WORKSPACE
              </span>
            )}
          </div>
          <p className="flex flex-wrap items-baseline gap-2.5" aria-live="polite">
            <span className="text-[52px] leading-none font-medium tracking-[-0.05em] tabular-nums md:text-[72px]">
              <PromoPrice
                currency={currency}
                period={period}
                accent
                strikeClassName="text-[32px] md:text-[42px]"
              />
            </span>
            <span className="text-a-muted">/ {per}, excl. tax</span>
          </p>
          {founderOpen && (
            <ReferenceNote
              amount={pricing.plan[period]}
              founderAmount={pricing.founder[period]}
              currency={currency}
              per={`/${perShort}`}
            />
          )}
          {founderOpen && (
            <p className="text-sm leading-relaxed text-a-muted">
              Start your {pricing.trialDays}-day free trial with no card. Subscribe on or before{" "}
              {pricing.founder.endsAtLabel} to lock {fmt(pricing.founder[period])}/{per} instead of{" "}
              {fmt(pricing.plan[period])}/{per} — {fmt(0)} is charged until your trial ends, and
              you keep the Founder rate for as long as your subscription stays active. Applies to
              the plan, not to add-ons.{" "}
              <Link href="/founder" className="site-link text-a-accent underline underline-offset-2">
                See the founder offer
              </Link>
            </p>
          )}
          <div className="flex flex-col gap-3">
            <a
              href={links.signup}
              className="site-btn-primary !min-h-12 !text-base"
              data-analytics-cta="pricing_plan_card"
              data-analytics-plan={founderOpen ? `founder_${period}` : `standard_${period}`}
            >
              Start {pricing.trialDays}-day free trial
            </a>
            <p className="text-center font-mono text-xs text-a-muted">
              {pricing.trialDays} DAYS FREE · NO CARD · CANCEL ANYTIME
            </p>
          </div>
          <ul className="grid gap-x-6 gap-y-2.5 border-t border-white/[0.07] pt-6 text-sm sm:grid-cols-2">
            {included.map((item) => (
              <li key={item} className="flex gap-2.5">
                <Check />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-3 gap-2.5 border-t border-white/[0.07] pt-5">
            {[
              { k: "SEATS", v: `${pricing.includedSeats} included` },
              { k: "AI REPLIES", v: `${formatCount(pricing.includedAiReplies)} / mo` },
              { k: "EMAILS", v: `${formatCount(pricing.includedCampaignEmails)} / mo` },
            ].map((q) => (
              <div key={q.k} className="rounded-xl border border-a-line bg-a-bg/50 px-3 py-2.5">
                <p className="font-mono text-[10px] tracking-[0.06em] text-a-muted">{q.k}</p>
                <p className="mt-0.5 font-mono text-[13px] font-medium text-a-text tabular-nums">
                  {q.v}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-5">

          <div className="home-card flex flex-col gap-5 p-7 md:p-8">
            <h2 className="answel-label">Transparent add-ons</h2>
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div className="flex flex-col">
                <span className="font-medium">Extra seat</span>
                <span className="text-sm text-a-muted">
                  Beyond the {pricing.includedSeats} included
                </span>
              </div>
              <span className="font-mono text-sm whitespace-nowrap tabular-nums">
                {fmt(pricing.extraSeat[period])} / {per}
              </span>
            </div>
            <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4">
              <div className="flex flex-col">
                <span className="font-medium">AI reply packs</span>
                <span className="text-sm text-a-muted">
                  Prepaid, used after the {formatCount(pricing.includedAiReplies)} included. Valid{" "}
                  {pricing.aiPackValidityMonths} months.
                </span>
              </div>
              <ul className="grid grid-cols-3 gap-2">
                {pricing.aiPacks.map((pack) => (
                  <li
                    key={pack.replies}
                    className="flex flex-col gap-0.5 rounded-[10px] p-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
                  >
                    <span className="font-mono text-xs text-a-muted tabular-nums">
                      {formatCount(pack.replies)}
                    </span>
                    <span className="text-xl font-medium tracking-[-0.02em] tabular-nums">
                      {fmt(pack.price)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col">
                <span className="font-medium">Campaign email packs</span>
                <span className="text-sm text-a-muted">
                  Prepaid, used after the {formatCount(pricing.includedCampaignEmails)} included
                  each month. Valid {pricing.emailPackValidityMonths} months. Inbox replies and
                  translations never count toward any quota.
                </span>
              </div>
              <ul className="grid grid-cols-3 gap-2">
                {pricing.emailPacks.map((pack) => (
                  <li
                    key={pack.emails}
                    className="flex flex-col gap-0.5 rounded-[10px] p-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
                  >
                    <span className="font-mono text-xs text-a-muted tabular-nums">
                      {formatCount(pack.emails)}
                    </span>
                    <span className="text-xl font-medium tracking-[-0.02em] tabular-nums">
                      {fmt(pack.price)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* What the plan replaces */}
      <section className="site-container mt-5" aria-labelledby="replaces-title">
        <div className="home-card flex flex-col gap-6 p-7 md:p-9">
          <div className="flex flex-col gap-2">
            <p className="answel-label">CONSOLIDATION</p>
            <h2
              id="replaces-title"
              className="text-[26px] leading-[1.1] font-medium tracking-[-0.03em] md:text-[32px]"
            >
              What <PromoPrice currency={currency} suffix="/mo" /> replaces
            </h2>
            <p className="max-w-[640px] text-sm text-a-muted">
              Five products you stop paying for separately. Prices are typical public list prices
              for comparable standalone tools.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {replaces.map((item, i) => (
              <li
                key={item.name}
                className="flex flex-col gap-2 rounded-xl p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
              >
                <span className="font-mono text-[11px] text-a-accent">0{i + 1}</span>
                <span className="text-sm font-medium">{item.name}</span>
                <span className="font-mono text-xs text-a-muted">{item.elsewhere}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-5">
            <p className="flex items-center gap-2 text-[15px] font-medium">
              <Check />
              <span>
                All 5 included in one <PromoPrice currency={currency} suffix="/mo" /> workspace
              </span>
            </p>
            <Link
              href="/compare"
              className="text-sm text-a-accent underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              Compare vs Intercom, Crisp &amp; Chatwoot →
            </Link>
          </div>
        </div>
      </section>

      {/* Estimate your real bill */}
      <section className="site-container mt-5 pb-16 md:pb-24" aria-labelledby="estimate-title">
        <div className="home-card grid gap-10 p-7 md:p-9 lg:grid-cols-[1fr_1.1fr]">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <p className="answel-label">CALCULATOR</p>
              <h2
                id="estimate-title"
                className="text-[26px] leading-[1.1] font-medium tracking-[-0.03em] md:text-[32px]"
              >
                Estimate your real bill
              </h2>
              <p className="text-sm text-a-muted">
                Move the sliders. Shown per {per}, excluding tax, in{" "}
                {currency === "eur" ? "euros" : "dollars"}.
              </p>
            </div>
            <Slider
              id="calc-seats"
              label="Team seats"
              value={seats}
              min={1}
              max={20}
              step={1}
              onChange={setSeats}
              note={`${pricing.includedSeats} included, then ${fmt(pricing.extraSeat[period])} / ${per} each.`}
            />
            <Slider
              id="calc-ai"
              label="AI replies / month"
              value={aiReplies}
              min={0}
              max={5000}
              step={100}
              onChange={setAiReplies}
              note={`${formatCount(pricing.includedAiReplies)} included. Translations never count.`}
            />
            <Slider
              id="calc-emails"
              label="Campaign emails / month"
              value={emails}
              min={0}
              max={25000}
              step={1000}
              onChange={setEmails}
              note={`${formatCount(pricing.includedCampaignEmails)} included. Inbox replies never count.`}
            />
          </div>

          <div className="flex flex-col gap-4" aria-live="polite">
            <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-5 gap-y-3 text-sm">
              <span className="font-mono text-[11px] text-a-muted">BREAKDOWN</span>
              <span className="text-right font-mono text-[11px] text-a-muted">STANDARD</span>
              <span className="text-right font-mono text-[11px] text-a-accent">FOUNDER</span>
              {rows.map((row) => (
                <div key={row.label} className="contents">
                  <span className="flex flex-col">
                    <span className="font-medium">{row.label}</span>
                    <span className="text-xs text-a-muted">{row.detail}</span>
                  </span>
                  <span className="text-right font-mono tabular-nums">{fmt(row.standard)}</span>
                  <span className="text-right font-mono tabular-nums">{fmt(row.founder)}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-[1fr_auto_auto] items-baseline gap-x-5 border-t border-white/[0.07] pt-4">
              <span className="font-medium">Estimated total</span>
              <span className="text-right text-2xl font-medium tracking-[-0.03em] tabular-nums">
                {fmt(totalStandard)}
                <span className="text-xs text-a-muted">/{perShort}</span>
              </span>
              <span className="text-right text-2xl font-medium tracking-[-0.03em] text-a-accent tabular-nums">
                {fmt(totalFounder)}
                <span className="text-xs text-a-muted">/{perShort}</span>
              </span>
            </div>
            <p className="text-xs leading-relaxed text-a-muted">
              {addOns === 0
                ? "Everything fits in the base plan: no hidden fees. "
                : "Only extra seats and prepaid packs are billed on top of the plan. "}
              Packs are one-off purchases, valid {pricing.aiPackValidityMonths} months; here they
              are spread as the cost of covering each month of usage. The Founder rate applies to
              the plan only.
            </p>
            <a
              href={links.signup}
              className="site-btn-primary self-start"
              data-analytics-cta="pricing_calculator"
              data-analytics-plan={founderOpen ? `founder_${period}` : `standard_${period}`}
            >
              Start free trial
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
