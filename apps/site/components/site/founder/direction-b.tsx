"use client";

import { links } from "@/lib/shared";
import { Check } from "@/components/site/section";
import { compact, offer, pad, type Remaining } from "./countdown";

/*
 * Direction B, "Big clock": the energy of AI product launches (huge digits, a filled cyan
 * strip, bold offer cards, a CTA bar that follows the scroll), kept inside the answel tokens.
 * Loud, but every number on screen is true.
 */

function Chip({ v, label, tone = "dark" }: { v: string; label: string; tone?: "dark" | "accent" }) {
  return (
    <span
      className={
        tone === "accent"
          ? "inline-flex items-baseline gap-0.5 rounded-md bg-a-on-accent px-1.5 py-0.5 font-mono text-[12px] font-semibold text-a-accent tabular-nums"
          : "inline-flex items-baseline gap-0.5 rounded-md border border-a-strong bg-a-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-a-text tabular-nums"
      }
      suppressHydrationWarning
    >
      {v}
      <span className="text-[10px] opacity-70">{label}</span>
    </span>
  );
}

export function StripB({ r }: { r: Remaining | null }) {
  if (r?.done) return null;
  const parts = r
    ? [
        [String(r.days), "d"],
        [pad(r.hours), "h"],
        [pad(r.minutes), "m"],
        [pad(r.seconds), "s"],
      ]
    : [
        ["--", "d"],
        ["--", "h"],
        ["--", "m"],
        ["--", "s"],
      ];
  return (
    <a
      href={links.signup}
      className="block bg-a-accent text-a-on-accent transition-[filter] hover:brightness-110"
    >
      <span className="site-container flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-1 py-1.5 text-[13px] font-semibold">
        <span className="hidden font-mono text-[11px] tracking-[0.1em] uppercase sm:inline">
          Founder price ends in
        </span>
        <span className="flex gap-1">
          {parts.map(([v, l]) => (
            <Chip key={l} v={v} label={l} tone="accent" />
          ))}
        </span>
        <span>
          ${offer.founderMonth}/mo instead of ${offer.regularMonth}
          <span className="hidden md:inline">, kept while subscribed</span>
        </span>
        <span className="rounded-full bg-a-on-accent px-2.5 py-0.5 text-[12px] text-a-accent">
          Lock it →
        </span>
      </span>
    </a>
  );
}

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

export function PageB({ r }: { r: Remaining | null }) {
  const closed = r?.done;
  return (
    <>
      <section className="founder-b-hero relative overflow-hidden">
        <div className="site-container relative flex flex-col items-center gap-7 pt-14 pb-16 text-center md:pt-20 md:pb-24">
          <span className="rounded-full border border-a-accent/40 bg-a-accent/10 px-3 py-1 font-mono text-[11px] tracking-[0.1em] text-a-accent uppercase">
            Founder offer · ends {offer.deadlineShort}
          </span>
          <h1 className="flex flex-col items-center gap-2">
            <span className="flex items-start gap-3">
              <s className="mt-4 text-[28px] font-medium text-a-muted decoration-2 md:mt-8 md:text-[44px]">
                ${offer.regularMonth}
              </s>
              <span className="founder-b-price text-[112px] leading-[0.9] font-semibold tracking-[-0.06em] md:text-[184px]">
                ${offer.founderMonth}
              </span>
              <span className="mt-4 text-[20px] font-medium text-a-muted md:mt-8 md:text-[28px]">
                /mo
              </span>
            </span>
            <span className="text-[28px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]">
              Every feature. Locked while you stay.
            </span>
          </h1>
          <BigClock r={r} />
          {closed ? (
            <a href={links.signup} className="site-btn-secondary">
              The founder offer has ended. Start free trial
            </a>
          ) : (
            <a href={links.signup} className="site-btn-primary founder-b-cta !min-h-14 !px-8 !text-[17px]">
              Start free and lock ${offer.founderMonth}/mo →
            </a>
          )}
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
                <s className="ml-2 text-xl text-a-muted">${p.was}</s>
              </p>
              <p className="text-a-muted">{p.note}</p>
              <a href={links.signup} className={p.hero ? "site-btn-primary" : "site-btn-secondary"}>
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
        <div className="site-container grid gap-10 py-16 pb-32 md:grid-cols-[1fr_1.4fr] md:py-24 md:pb-36">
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

      {!closed && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-a-strong bg-a-bg/85 backdrop-blur-md">
          <div className="site-container flex min-h-16 items-center justify-between gap-3 py-2">
            <div className="flex flex-col">
              <span className="text-[15px] font-semibold">
                ${offer.founderMonth}/mo <s className="font-normal text-a-muted">${offer.regularMonth}</s>
              </span>
              <span className="font-mono text-[12px] text-a-accent tabular-nums" suppressHydrationWarning>
                ends in {compact(r)}
              </span>
            </div>
            <a href={links.signup} className="site-btn-primary">
              Lock my price →
            </a>
          </div>
        </div>
      )}
    </>
  );
}
