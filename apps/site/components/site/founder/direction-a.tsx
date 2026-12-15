"use client";

import { links } from "@/lib/shared";
import { Check } from "@/components/site/section";
import { compact, offer, pad, type Remaining } from "./countdown";

/*
 * Direction A, "Launch window": the urgency is told the Terminal way. A thin mono strip, a
 * status readout that counts down like a process, a receipt of what the price locks. Calm
 * surfaces, cyan only on the clock and the main action.
 */

export function StripA({ r }: { r: Remaining | null }) {
  if (r?.done) return null;
  return (
    <div className="border-b border-a-line bg-a-surface">
      <a
        href={links.signup}
        className="site-container flex min-h-9 items-center justify-center gap-2 py-1.5 font-mono whitespace-nowrap sm:gap-3 text-[12px] tracking-[0.02em] text-a-muted hover:text-a-text"
      >
        <span className="text-a-accent" aria-hidden="true">
          ●
        </span>
        <span className="text-a-text">FOUNDER<span className="hidden sm:inline"> PRICE</span></span>
        <span className="hidden sm:inline">
          ${offer.founderMonth}/mo instead of ${offer.regularMonth}, kept while subscribed
        </span>
        <span className="sm:hidden">${offer.founderMonth}/mo</span>
        <span aria-hidden="true">·</span>
        <span>
          closes in{" "}
          <span className="text-a-accent tabular-nums" suppressHydrationWarning>
            {compact(r)}
          </span>
        </span>
        <span className="hidden text-a-text md:inline">Lock it →</span>
      </a>
    </div>
  );
}

function Readout({ r }: { r: Remaining | null }) {
  const rows: [string, string][] = [
    ["plan", "answel, everything included"],
    ["price", `$${offer.founderMonth}/mo  (from Jan 1, 2027: $${offer.regularMonth}/mo)`],
    ["kept", "while your subscription stays active"],
    ["trial", `${offer.trialDays} days, no card, $0 until it ends`],
    ["window", `closes 2026-12-31 23:59 UTC`],
  ];
  return (
    <div className="founder-a-term overflow-hidden rounded-2xl border border-a-strong bg-a-surface">
      <div className="flex items-center gap-2 border-b border-a-line px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-a-strong" />
        <span className="size-2.5 rounded-full bg-a-strong" />
        <span className="size-2.5 rounded-full bg-a-strong" />
        <span className="ml-2 font-mono text-[12px] text-a-muted">founder-price</span>
      </div>
      <div className="flex flex-col gap-1.5 p-5 font-mono text-[13px] leading-6 sm:p-6">
        <p className="text-a-muted">
          <span className="text-a-accent">$</span> answel founder --status
        </p>
        {rows.map(([k, v]) => (
          <p key={k} className="grid grid-cols-[72px_1fr] gap-3">
            <span className="text-a-muted">{k}</span>
            <span className="text-a-text">{v}</span>
          </p>
        ))}
        <div className="mt-4 border-t border-dashed border-a-line pt-4">
          <p className="text-[11px] tracking-[0.08em] text-a-muted uppercase">Remaining</p>
          <p
            className="mt-1 text-[34px] leading-none font-medium tracking-[-0.02em] text-a-accent tabular-nums sm:text-[44px]"
            suppressHydrationWarning
            aria-live="off"
          >
            {r ? (
              <>
                {r.days}
                <span className="text-a-muted">d </span>
                {pad(r.hours)}
                <span className="text-a-muted">:</span>
                {pad(r.minutes)}
                <span className="text-a-muted">:</span>
                {pad(r.seconds)}
              </>
            ) : (
              "--d --:--:--"
            )}
            <span className="founder-a-cursor ml-1 inline-block h-[0.8em] w-[0.45em] translate-y-[0.08em] bg-a-accent" />
          </p>
        </div>
      </div>
    </div>
  );
}

const steps = [
  { n: "01", t: "Start the free trial", d: `${offer.trialDays} days, every feature, no card.` },
  {
    n: "02",
    t: "Add a card before Dec 31",
    d: "Nothing is charged until your trial ends. Cancel in one click.",
  },
  {
    n: "03",
    t: `Keep $${offer.founderMonth}/mo`,
    d: `For as long as you stay subscribed. Everyone else pays $${offer.regularMonth} from January 1.`,
  },
];

export function PageA({ r }: { r: Remaining | null }) {
  const closed = r?.done;
  return (
    <>
      <section className="site-container grid items-center gap-12 pt-14 pb-16 md:grid-cols-[1.05fr_1fr] md:pt-20 md:pb-24">
        <div className="flex flex-col gap-6">
          <p className="answel-label">
            <span className="text-a-accent">●</span> Founder price · closes {offer.deadlineShort}
          </p>
          <h1 className="text-[44px] leading-[1.02] font-medium tracking-[-0.045em] md:text-[64px]">
            Lock ${offer.founderMonth}/mo.
            <br />
            <span className="text-a-muted">For as long as you stay.</span>
          </h1>
          <p className="max-w-[520px] text-lg text-a-muted">
            answel is ${offer.regularMonth}/mo from January 1, 2027. Subscribe before the window
            closes and your workspace keeps ${offer.founderMonth}/mo, every feature included. Start
            with {offer.trialDays} free days, no card.
          </p>
          <div className="flex flex-wrap gap-3">
            {closed ? (
              <a href={links.signup} className="site-btn-secondary">
                The founder window is closed. Start free trial
              </a>
            ) : (
              <a href={links.signup} className="site-btn-primary">
                Start free, lock ${offer.founderMonth}/mo →
              </a>
            )}
            <a href="#included" className="site-btn-secondary">
              What&apos;s included
            </a>
          </div>
          <p className="font-mono text-[12px] text-a-muted">
            Same price in euros: {offer.founderMonth} € instead of {offer.regularMonth} €, excl.
            tax.
          </p>
        </div>
        <Readout r={r} />
      </section>

      <section id="included" className="border-t border-a-line">
        <div className="site-container grid gap-12 py-16 md:grid-cols-2 md:py-24">
          <div className="flex flex-col gap-3">
            <p className="answel-label">What the price locks</p>
            <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
              One plan. Nothing held back.
            </h2>
            <p className="text-a-muted">
              The founder price is the full plan. Extra seats and prepaid packs stay at their
              regular price.
            </p>
          </div>
          <div className="rounded-2xl border border-a-line bg-a-surface p-6 font-mono text-[13px]">
            <ul className="flex flex-col">
              {offer.included.map((item) => (
                <li
                  key={item}
                  className="flex items-center justify-between gap-4 border-b border-dashed border-a-line py-2.5"
                >
                  <span className="text-a-text">{item}</span>
                  <span className="text-a-muted">included</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-a-muted">TOTAL / MONTH</span>
              <span className="text-[22px] text-a-text">
                <s className="mr-2 text-[15px] text-a-muted">${offer.regularMonth}</s>
                <span className="text-a-accent">${offer.founderMonth}</span>
              </span>
            </div>
            <p className="mt-2 text-right text-[12px] text-a-muted">
              or ${offer.founderYear}/yr instead of ${offer.regularYear}
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container grid gap-6 py-16 md:grid-cols-3 md:py-24">
          {steps.map((s) => (
            <div key={s.n} className="flex flex-col gap-3 rounded-2xl border border-a-line p-6">
              <span className="font-mono text-[12px] text-a-accent">{s.n}</span>
              <h3 className="text-lg font-medium">{s.t}</h3>
              <p className="text-a-muted">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container grid gap-10 py-16 md:grid-cols-[1fr_1.4fr] md:py-24">
          <div className="flex flex-col gap-3">
            <p className="answel-label">The fine print, upfront</p>
            <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em]">
              Questions
            </h2>
          </div>
          <div className="flex flex-col">
            {offer.faq.map((f) => (
              <details key={f.q} className="group border-b border-a-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="font-mono text-a-muted group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-a-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container flex flex-col items-start justify-between gap-6 py-14 md:flex-row md:items-center">
          <p className="font-mono text-[15px]">
            <span className="text-a-muted">window closes in </span>
            <span className="text-a-accent tabular-nums" suppressHydrationWarning>
              {compact(r)}
            </span>
          </p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-a-muted">
            {["No card for the trial", "Cancel in one click", "Price kept while subscribed"].map(
              (g) => (
                <li key={g} className="flex gap-2">
                  <Check />
                  {g}
                </li>
              )
            )}
          </ul>
          {!closed && (
            <a href={links.signup} className="site-btn-primary">
              Lock ${offer.founderMonth}/mo →
            </a>
          )}
        </div>
      </section>
    </>
  );
}
