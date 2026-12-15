"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { comparedOn, competitors } from "@/lib/competitors";
import {
  formatCount,
  pricing,
  REFERENCE_PRICE_STYLE,
  type Currency,
  type Period,
} from "@/lib/pricing";

/*
 * Monthly and yearly cost of answel next to Intercom, Crisp and Chatwoot for a given team.
 * answel figures come from lib/pricing.ts, competitor figures from lib/competitors.ts (read on
 * the vendors' pricing pages on `comparedOn`). Competitor prices are published in US dollars and
 * always shown in US dollars. Every assumption is written out in "How these numbers are
 * calculated" below the bars.
 */

const logo = (name: string) => `/logos/${name}`;
const marks: Record<string, BrandMark> = {
  Intercom: { src: { onDark: logo("intercom-on-dark.svg"), onLight: logo("intercom-on-light.svg") }, size: 20 },
  Crisp: { src: logo("crisp.png"), size: 19 },
  Chatwoot: { src: logo("chatwoot.svg"), size: 20 },
};

// Vendor figures used in the formulas, as listed in lib/competitors.ts.
const intercom = { seat: 29, perOutcome: 0.99, proactiveAddon: 99 };
const crispPlans = [
  { name: "Essentials", price: 95, seats: 10 },
  { name: "Plus", price: 295, seats: 20 },
];
const crispExtraSeat = 10;
const chatwootPlans = [
  { name: "Startups", seat: 19, credits: 300 },
  { name: "Business", seat: 39, credits: 500 },
];
const chatwootPer1000 = 20;

const pricingUrl = (name: string) => competitors.find((c) => c.name === name)?.pricingUrl ?? "#";

const founderEndsAt = Date.parse(`${pricing.founder.endsAt}T23:59:59Z`);

/** Cheapest set of prepaid packs covering `replies` (packs are valid 12 months). */
function cheapestPacks(replies: number): number {
  if (replies <= 0) return 0;
  const [p1, p5, p20] = pricing.aiPacks;
  let best = Infinity;
  for (let a = 0; a <= Math.ceil(replies / p20.replies); a++) {
    const afterA = Math.max(0, replies - a * p20.replies);
    for (let b = 0; b <= Math.ceil(afterA / p5.replies); b++) {
      const afterB = Math.max(0, afterA - b * p5.replies);
      const c = Math.ceil(afterB / p1.replies);
      best = Math.min(best, a * p20.price + b * p5.price + c * p1.price);
    }
  }
  return best;
}

interface Row {
  name: string;
  /** Yearly total, in the row's own currency. */
  year: number;
  currency: Currency;
  detail: string;
  caveat?: string;
}

function compute(opts: {
  seats: number;
  ai: number;
  tours: boolean;
  founder: boolean;
  currency: Currency;
  period: Period;
}): Row[] {
  const { seats, ai, tours, founder, currency, period } = opts;
  const plan = founder ? pricing.founder : pricing.plan;
  const extraSeats = Math.max(0, seats - pricing.includedSeats);
  const planYear = period === "year" ? plan.year : plan.month * 12;
  const seatYear = extraSeats * (period === "year" ? pricing.extraSeat.year : pricing.extraSeat.month * 12);
  const extraAiPerMonth = Math.max(0, ai - pricing.includedAiReplies);
  const packsYear = cheapestPacks(extraAiPerMonth * 12);

  const answel: Row = {
    name: "answel",
    year: planYear + seatYear + packsYear,
    currency,
    detail: [
      `${founder ? "Founder" : "Standard"} plan`,
      extraSeats > 0 ? `${extraSeats} extra seat${extraSeats > 1 ? "s" : ""}` : `${seats} seat${seats > 1 ? "s" : ""} included`,
      extraAiPerMonth > 0 ? "prepaid AI packs" : `${formatCount(ai)} AI replies included`,
      tours ? "tours & surveys included" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };

  const intercomMonth = intercom.seat * seats + intercom.perOutcome * ai + (tours ? intercom.proactiveAddon : 0);
  const intercomRow: Row = {
    name: "Intercom",
    year: intercomMonth * 12,
    currency: "usd",
    detail: [
      `Essential · ${seats} × $${intercom.seat}`,
      ai > 0 ? `${formatCount(ai)} Fin outcomes × $${intercom.perOutcome}` : null,
      tours ? `Proactive Support Plus $${intercom.proactiveAddon}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    caveat: period === "month" ? "Seat price billed annually; monthly price not listed." : undefined,
  };

  const crispPlan = crispPlans.find((p) => seats <= p.seats) ?? crispPlans[crispPlans.length - 1];
  const crispSeats = Math.max(0, seats - crispPlan.seats);
  const crispRow: Row = {
    name: "Crisp",
    year: (crispPlan.price + crispSeats * crispExtraSeat) * 12,
    currency: "usd",
    detail: [
      `${crispPlan.name} $${crispPlan.price}`,
      crispSeats > 0 ? `${crispSeats} extra seats` : null,
      ai > 0 ? "AI credits capped per plan" : null,
    ]
      .filter(Boolean)
      .join(" · "),
    caveat: tours ? "Tours and surveys not listed on the pricing page." : undefined,
  };

  const chatwootOptions = chatwootPlans.map((p) => ({
    plan: p,
    packs: Math.ceil(Math.max(0, ai - p.credits) / 1000),
    month: p.seat * seats + chatwootPer1000 * Math.ceil(Math.max(0, ai - p.credits) / 1000),
  }));
  const cw = chatwootOptions.reduce((a, b) => (b.month < a.month ? b : a));
  const chatwootRow: Row = {
    name: "Chatwoot",
    year: cw.month * 12,
    currency: "usd",
    detail: [
      `${cw.plan.name} · ${seats} × $${cw.plan.seat}`,
      cw.packs > 0 ? `${formatCount(cw.packs * 1000)} extra credits` : `${cw.plan.credits} credits included`,
    ].join(" · "),
    caveat: tours ? "Tours and surveys not listed on the pricing page." : undefined,
  };

  return [answel, intercomRow, crispRow, chatwootRow];
}

function money(amount: number, currency: Currency): string {
  const n = Math.round(amount).toLocaleString("en-US");
  return currency === "eur" ? `${n} €` : `$${n}`;
}

/* ---------- controls ---------- */

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase">{label}</span>
      <div role="group" aria-label={label} className="flex rounded-full bg-a-surface-2 p-1 shadow-[inset_0_0_0_1px_var(--answel-border)]">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              disabled={o.disabled}
              onClick={() => onChange(o.value)}
              className={`min-h-9 flex-1 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${
                active ? "bg-a-text text-a-bg" : "text-a-muted hover:text-a-text"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  format: (n: number) => string;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase">
          {label}
        </label>
        <output htmlFor={id} className="text-2xl font-medium tracking-[-0.03em] text-a-text tabular-nums">
          {format(value)}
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
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-a-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-a-accent"
        style={{
          background: `linear-gradient(90deg, var(--answel-accent) ${pct}%, var(--answel-border-strong) ${pct}%)`,
        }}
      />
      <div className="flex justify-between font-mono text-[11px] text-a-muted tabular-nums">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  );
}

/* ---------- calculator ---------- */

export function PricingCalculator({ variant = "full" }: { variant?: "full" | "compact" }) {
  const full = variant === "full";
  const [seats, setSeats] = useState<number>(pricing.includedSeats);
  const [ai, setAi] = useState(500);
  const [tours, setTours] = useState(true);
  const [plan, setPlan] = useState<"standard" | "founder">("founder");
  const [currency, setCurrency] = useState<Currency>("usd");
  const [period, setPeriod] = useState<Period>("month");
  // The founder price can only be taken until its end date: checked in the browser, not at build.
  const [founderOpen, setFounderOpen] = useState(true);
  useEffect(() => {
    if (Date.now() > founderEndsAt) {
      setFounderOpen(false);
      setPlan("standard");
    }
  }, []);

  const rows = compute({ seats, ai, tours, founder: plan === "founder", currency, period });
  const [answel, ...others] = rows;
  const intercomRow = others[0];
  // Savings are computed on the same number: answel costs the same amount in euros and dollars.
  const saving = intercomRow.year - answel.year;
  const maxYear = Math.max(...rows.map((r) => r.year));

  return (
    <div className="home-card" data-calculator>
      <div className={`grid gap-0 ${full ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : ""}`}>
        {/* Controls */}
        <div className={`flex flex-col gap-7 p-6 md:p-8 ${full ? "border-b border-a-line lg:border-r lg:border-b-0" : "border-b border-a-line"}`}>
          <Slider label="Team seats" value={seats} min={1} max={20} step={1} onChange={setSeats} format={(n) => String(n)} />
          <Slider
            label="AI replies / month"
            value={ai}
            min={0}
            max={5000}
            step={100}
            onChange={setAi}
            format={(n) => formatCount(n)}
          />
          <div className="flex items-center justify-between gap-4">
            <span id="tours-label" className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase">
                Tours, checklists & surveys
              </span>
              <span className="text-[13px] text-a-muted">Included in answel. A paid add-on elsewhere.</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={tours}
              aria-labelledby="tours-label"
              onClick={() => setTours((t) => !t)}
              className={`relative h-7 w-12 flex-none rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent motion-reduce:transition-none ${
                tours ? "bg-a-accent" : "bg-a-strong"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
                  tours ? "translate-x-5" : ""
                }`}
              />
            </button>
          </div>
          {full && (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
                <Segmented
                  label="answel plan"
                  value={plan}
                  onChange={setPlan}
                  options={[
                    { value: "standard", label: `Standard · ${money(pricing.plan.month, currency)}` },
                    {
                      value: "founder",
                      label: `Founder · ${money(pricing.founder.month, currency)}`,
                      disabled: !founderOpen,
                    },
                  ]}
                />
                <p className="mt-2 text-[12px] text-a-muted">
                  {founderOpen
                    ? `Founder price: open until ${pricing.founder.endsAtLabel}, kept for as long as you stay subscribed. Applies to the plan, not to add-ons.`
                    : `The founder price closed on ${pricing.founder.endsAtLabel}.`}
                </p>
              </div>
              <Segmented
                label="Currency"
                value={currency}
                onChange={setCurrency}
                options={[
                  { value: "usd", label: "USD" },
                  { value: "eur", label: "EUR" },
                ]}
              />
              <Segmented
                label="Billing"
                value={period}
                onChange={setPeriod}
                options={[
                  { value: "month", label: "Monthly" },
                  { value: "year", label: "Yearly" },
                ]}
              />
            </div>
          )}
        </div>

        {/* Results */}
        <div className="flex flex-col gap-7 p-6 md:p-8">
          <div aria-live="polite" className="flex flex-col gap-1">
            {saving > 0 ? (
              <>
                <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase">
                  Every year, compared with Intercom
                </p>
                <p className="text-[40px] leading-[1.05] font-medium tracking-[-0.045em] text-a-accent tabular-nums [text-shadow:0_0_32px_rgb(92_225_230/0.35)] md:text-[52px]">
                  Save {money(saving, currency)}
                  <span className="text-[0.5em] tracking-[-0.02em] text-a-muted"> / year</span>
                </p>
                {currency === "eur" && (
                  <p className="text-[12px] text-a-muted">
                    Intercom publishes prices in US dollars. answel costs the same number in euros, so the gap is the same.
                  </p>
                )}
              </>
            ) : (
              <p className="text-xl font-medium text-a-text">At this size, answel and Intercom cost about the same.</p>
            )}
          </div>

          <ul className="flex flex-col gap-5">
            {rows.map((r) => {
              const isAnswel = r.name === "answel";
              const shown = period === "year" ? r.year : r.year / 12;
              const width = maxYear > 0 ? Math.max(3, (r.year / maxYear) * 100) : 3;
              const showStruck =
                isAnswel && plan === "founder" && founderOpen && REFERENCE_PRICE_STYLE === "strike";
              const stdRow = showStruck
                ? compute({ seats, ai, tours, founder: false, currency, period })[0]
                : null;
              const stdShown = stdRow ? (period === "year" ? stdRow.year : stdRow.year / 12) : 0;
              return (
                <li key={r.name} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="home-logo-tile home-logo-tile-sm" aria-hidden="true">
                        {isAnswel ? (
                          <img src="/favicon.svg" alt="" width={18} height={18} decoding="async" draggable={false} />
                        ) : (
                          <BrandLogo mark={marks[r.name]} scale={0.9} />
                        )}
                      </span>
                      <span className={`font-medium ${isAnswel ? "text-a-accent" : "text-a-text"}`}>{r.name}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="inline-flex items-baseline gap-1.5 text-lg font-medium">
                        {showStruck && (
                          <s className="text-[13px] font-normal text-a-muted/75">
                            {money(stdShown, r.currency)}
                          </s>
                        )}
                        <span className={showStruck ? "text-a-accent" : isAnswel ? "text-a-text" : "text-a-text/90"}>
                          {money(shown, r.currency)}
                        </span>
                      </span>
                      <span className="text-[13px] text-a-muted">{period === "year" ? " / year" : " / month"}</span>
                      <span className="block text-[12px] text-a-muted">
                        {period === "year"
                          ? `${money(r.year / 12, r.currency)} / month`
                          : `${money(r.year, r.currency)} / year`}
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-a-surface-2" aria-hidden="true">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${
                        isAnswel ? "bg-a-accent shadow-[0_0_18px_rgb(92_225_230/0.6)]" : "bg-a-muted/40"
                      }`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <p className="text-[12px] leading-snug text-a-muted">
                    {r.detail}
                    {r.caveat && <span className="block text-a-muted/80">{r.caveat}</span>}
                  </p>
                </li>
              );
            })}
          </ul>

          <p className="text-[12px] text-a-muted">
            Excluding tax. answel in {currency === "eur" ? "euros" : "US dollars"}, competitors in US dollars as published on
            their pricing pages on {comparedOn}.
          </p>
        </div>
      </div>

      {full && (
        <details className="group border-t border-a-line">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 text-sm font-medium text-a-text focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-a-accent md:px-8 [&::-webkit-details-marker]:hidden">
            How these numbers are calculated
            <span aria-hidden="true" className="text-a-muted transition-transform group-open:rotate-45 motion-reduce:transition-none">
              +
            </span>
          </summary>
          <div className="grid gap-6 px-6 pb-8 text-[13px] leading-relaxed text-a-muted md:grid-cols-2 md:px-8">
            <div className="flex flex-col gap-1.5">
              <h3 className="font-medium text-a-text">answel</h3>
              <p>
                Plan: {pricing.plan.month} a month or {pricing.plan.year} a year (founder price {pricing.founder.month} a month or{" "}
                {pricing.founder.year} a year until {pricing.founder.endsAtLabel}), same number in euros and dollars. Includes{" "}
                {pricing.includedSeats} seats, then {pricing.extraSeat.month} a month ({pricing.extraSeat.year} a year) per extra
                seat. Includes {formatCount(pricing.includedAiReplies)} AI replies a month; beyond that, the cheapest mix of
                prepaid packs ({pricing.aiPacks.map((p) => `${formatCount(p.replies)} for ${p.price}`).join(", ")}, valid{" "}
                {pricing.aiPackValidityMonths} months) covering a year of extra replies, spread over 12 months. Tours, checklists
                and surveys are in the plan.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-medium text-a-text">
                <a href={pricingUrl("Intercom")} rel="noopener" className="underline underline-offset-2 hover:text-a-accent">
                  Intercom
                </a>
              </h3>
              <p>
                Essential plan: ${intercom.seat} per seat a month, the price shown billed annually (monthly billing is not
                shown; new customers are offered $19). Fin AI Agent: ${intercom.perOutcome} per outcome, counting each AI
                reply as one outcome. Tours, checklists and surveys: Proactive Support Plus add-on, from $
                {intercom.proactiveAddon} a month.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-medium text-a-text">
                <a href={pricingUrl("Crisp")} rel="noopener" className="underline underline-offset-2 hover:text-a-accent">
                  Crisp
                </a>
              </h3>
              <p>
                Essentials (${crispPlans[0].price} a month, {crispPlans[0].seats} seats) is the first plan with a knowledge
                base, so it is the starting point; Plus (${crispPlans[1].price}, {crispPlans[1].seats} seats) above{" "}
                {crispPlans[0].seats} seats, then ${crispExtraSeat} per extra seat. AI credits are included per plan and
                capped; extra AI usage is not priced here. Tours and surveys are not listed on the pricing page.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-medium text-a-text">
                <a href={pricingUrl("Chatwoot")} rel="noopener" className="underline underline-offset-2 hover:text-a-accent">
                  Chatwoot
                </a>
              </h3>
              <p>
                The cheaper of Startups (${chatwootPlans[0].seat} per agent, {chatwootPlans[0].credits} Captain AI credits)
                and Business (${chatwootPlans[1].seat}, {chatwootPlans[1].credits} credits), then ${chatwootPer1000} per 1,000
                credits, counting one credit per AI reply. Tours and surveys are not listed on the pricing page. The
                self-hosted Community Edition is free; you run the servers.
              </p>
            </div>
            <p className="md:col-span-2">
              Competitor prices read on their pricing pages on {comparedOn}, excluding tax. Prices change: check each
              vendor&apos;s page before you decide.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
