"use client";

import { SiteLink as Link } from "@/components/site/site-link";
import { links } from "@/lib/shared";
import { Check } from "@/components/site/section";
import { ReferencePrice } from "@/components/site/reference-price";
import { offer, pad, useCountdown, type Remaining } from "./countdown";
import { FounderBar } from "./founder-bar";

/*
 * The /founder page (#406, direction B "Big clock"): huge digits, bold offer cards and a CTA bar
 * that follows the scroll, kept inside the answel tokens. Loud, but every number on screen is true:
 * the clock targets the real deadline and the page turns neutral once it is reached.
 */

function BigClock({ r }: { r: Remaining | null }) {
  const cells: [string, string][] = r
    ? [
        [pad(r.days), "days"],
        [pad(r.hours), "hours"],
        [pad(r.minutes), "minutes"],
        [pad(r.seconds), "seconds"],
      ]
    : [
        ["--", "days"],
        ["--", "hours"],
        ["--", "minutes"],
        ["--", "seconds"],
      ];
  return (
    <div className="grid w-full max-w-[720px] grid-cols-4 gap-2 sm:gap-4" role="timer" aria-live="off">
      {cells.map(([v, l]) => (
        <div
          key={l}
          className="founder-b-tile flex flex-col items-center gap-1 rounded-2xl border border-a-strong py-4 sm:py-6"
        >
          <span
            className="text-[44px] leading-none font-semibold tracking-[-0.04em] tabular-nums sm:text-[88px]"
            suppressHydrationWarning
          >
            {v}
          </span>
          <span className="font-mono text-[10px] tracking-[0.12em] text-a-muted uppercase sm:text-[11px]">
            {l}
          </span>
        </div>
      ))}
    </div>
  );
}

function Ended() {
  return (
    <section className="site-container flex flex-col items-center gap-6 py-24 text-center md:py-32">
      <h1 className="text-[34px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[48px]">
        The founder offer has ended
      </h1>
      <p className="max-w-[560px] text-a-muted">
        It closed on {offer.deadlineLabel}. Workspaces that subscribed before then keep $
        {offer.founderMonth}/month for as long as they stay subscribed. answel is now $
        {offer.regularMonth}/month, with the same {offer.trialDays}-day free trial.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={links.signup}
          className="site-btn-primary"
          data-analytics-cta="founder_ended_signup"
        >
          Start free trial
        </a>
        <Link href="/pricing" className="site-btn-secondary">
          See pricing
        </Link>
      </div>
    </section>
  );
}

export function FounderPage() {
  const r = useCountdown();
  if (r?.done) return <Ended />;
  return (
    <>
      <section className="founder-b-hero relative overflow-hidden">
        <div className="site-container relative flex flex-col items-center gap-7 pt-14 pb-16 text-center md:pt-20 md:pb-24">
          <span className="rounded-full border border-a-accent/40 bg-a-accent/10 px-3 py-1 font-mono text-[11px] tracking-[0.1em] text-a-accent uppercase">
            Founder offer · ends {offer.deadlineShort}
          </span>
          <h1 className="flex flex-col items-center gap-2">
            <span className="flex items-start gap-3">
              <span className="founder-b-price text-[112px] leading-[0.9] font-semibold tracking-[-0.06em] md:text-[184px]">
                ${offer.founderMonth}
              </span>
              <span className="mt-4 text-[20px] font-medium text-a-muted md:mt-8 md:text-[28px]">
                /mo
              </span>
            </span>
            <ReferencePrice
              amount={offer.regularMonth}
              per="/mo"
              className="font-mono text-[13px] tracking-[0.06em] text-a-muted uppercase"
            />
            <span className="text-[28px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
              Every feature. Locked while you stay.
            </span>
          </h1>
          <BigClock r={r} />
          <a
            href={links.signup}
            className="site-btn-primary founder-b-cta !min-h-14 !px-8 !text-[17px]"
            data-analytics-cta="founder_hero_signup"
            data-analytics-plan="founder"
          >
            Start free and lock ${offer.founderMonth}/mo →
          </a>
          <p className="text-sm text-a-muted">
            {offer.trialDays}-day trial, no card · $0 until the trial ends · cancel in one click
          </p>
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container grid gap-4 py-16 md:grid-cols-2 md:py-24">
          {[
            {
              name: "Monthly",
              price: offer.founderMonth,
              was: offer.regularMonth,
              per: "/mo",
              note: `Saves $${offer.savedPerYear} every year, compared with $${offer.regularMonth}/mo from January 1, 2027.`,
              hero: true,
            },
            {
              name: "Yearly",
              price: offer.founderYear,
              was: offer.regularYear,
              per: "/yr",
              note: `$${(offer.founderYear / 12).toFixed(2)} a month, billed once a year. Kept while subscribed.`,
              hero: false,
            },
          ].map((p) => (
            <div
              key={p.name}
              className={`relative flex flex-col gap-5 rounded-3xl border p-7 md:p-9 ${
                p.hero ? "founder-b-card border-a-accent/50" : "border-a-strong bg-a-surface"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-lg font-medium">{p.name}</span>
                <span className="rounded-full bg-a-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-a-on-accent uppercase">
                  Founder
                </span>
              </div>
              <p className="flex items-baseline gap-2">
                <span className="text-[64px] leading-none font-semibold tracking-[-0.05em]">
                  ${p.price}
                </span>
                <span className="text-a-muted">{p.per}</span>
                <ReferencePrice amount={p.was} per={p.per} className="ml-2 text-base text-a-muted" />
              </p>
              <p className="text-a-muted">{p.note}</p>
              <a
                href={links.signup}
                className={p.hero ? "site-btn-primary" : "site-btn-secondary"}
                data-analytics-cta={`founder_${p.name.toLowerCase()}_signup`}
                data-analytics-plan={`founder_${p.name.toLowerCase()}`}
              >
                Lock {p.name.toLowerCase()} founder price
              </a>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container flex flex-col gap-8 py-16 md:py-24">
          <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
            All of it. For ${offer.founderMonth}.
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {offer.included.map((item) => (
              <li key={item} className="flex gap-3 rounded-2xl border border-a-line bg-a-surface p-4">
                <Check />
                {item}
              </li>
            ))}
          </ul>
          <p className="text-sm text-a-muted">
            Extra seats and prepaid packs stay at their regular price. Same amount in euros,
            excluding tax.
          </p>
        </div>
      </section>

      <section className="border-t border-a-line">
        <div className="site-container grid gap-10 py-16 md:grid-cols-[1fr_1.4fr] md:py-24">
          <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em]">
            Straight answers
          </h2>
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

      <FounderBar />
    </>
  );
}
