"use client";
import { useState, type ReactNode } from "react";
import { formatCount, formatPrice, pricing, type Currency, type Period } from "@/lib/pricing";
import { links } from "@/lib/shared";
import { Check } from "./section";
import { FounderSpots } from "./founder-spots";

const included = [
  `${pricing.includedSeats} seats included`,
  `${pricing.includedAiReplies} AI replies a month`,
  "Chat widget, web and mobile",
  "Shared inbox and tickets",
  "Help center on your domain",
  "Tours, tooltips, checklists",
  "Surveys and in-app messages",
  "Email campaigns",
  "AI agent for users and visitors",
  "Automatic translation",
  "REST API, webhooks, MCP",
  "iOS and Android apps",
];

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

export function PricingPlans() {
  const [period, setPeriod] = useState<Period>("month");
  const [currency, setCurrency] = useState<Currency>("usd");
  const fmt = (n: number) => formatPrice(n, currency);
  const per = period === "month" ? "month" : "year";

  return (
    <>
      <div className="site-container -mt-4 flex flex-wrap justify-center gap-3">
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

      <div className="site-container mt-12 grid gap-5 pb-16 md:pb-24 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-5 rounded-2xl border border-a-strong bg-a-surface p-6 md:p-8">
          <div className="flex items-center justify-between gap-3">
            <h2 className="answel-label">answel</h2>
            <span className="rounded-md border border-a-line px-2 py-0.5 font-mono text-[11px] text-a-muted">
              PER WORKSPACE
            </span>
          </div>
          <p className="flex flex-wrap items-baseline gap-2.5" aria-live="polite">
            <span className="text-[56px] leading-none font-medium tracking-[-0.045em] md:text-[76px]">
              {fmt(pricing.plan[period])}
            </span>
            <span className="text-a-muted">/ {per}, excl. tax</span>
          </p>
          <a href={links.signup} className="site-btn-primary">
            Start free trial
          </a>
          <p className="text-center font-mono text-xs text-a-muted">
            {pricing.trialDays} DAYS FREE · NO CARD · CANCEL ANYTIME
          </p>
          <ul className="grid gap-x-6 gap-y-2.5 border-t border-a-line pt-5 text-sm sm:grid-cols-2">
            {included.map((item) => (
              <li key={item} className="flex gap-2.5">
                <Check />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 rounded-2xl border border-a-accent p-6 md:p-7">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="font-mono text-xs tracking-[0.08em] text-a-accent">FOUNDER PRICE</h2>
              <FounderSpots />
            </div>
            <p className="flex items-baseline gap-2.5">
              <span className="text-[40px] leading-none font-medium tracking-[-0.035em]">
                {fmt(pricing.founder[period])}
              </span>
              <span className="text-a-muted">/ {per}, excl. tax</span>
            </p>
            <p className="text-sm text-a-muted">
              The first {pricing.founder.slots} paying workspaces keep this price as long as they
              stay subscribed. Applies to the plan, not to add-ons.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-a-line p-6 md:p-7">
            <h2 className="answel-label">Add-ons</h2>
            <div className="flex justify-between gap-4 border-b border-a-line pb-3.5">
              <div className="flex flex-col">
                <span className="font-medium">Extra seat</span>
                <span className="text-sm text-a-muted">
                  Beyond the {pricing.includedSeats} included
                </span>
              </div>
              <span className="font-mono text-sm whitespace-nowrap">
                {fmt(pricing.extraSeat[period])} / {per}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-medium">AI reply packs</span>
              <span className="text-sm text-a-muted">
                Prepaid, used after the {pricing.includedAiReplies} included. Valid{" "}
                {pricing.aiPackValidityMonths} months.
              </span>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {pricing.aiPacks.map((pack) => (
                <li
                  key={pack.replies}
                  className="flex flex-col gap-0.5 rounded-[10px] border border-a-line p-3"
                >
                  <span className="font-mono text-xs text-a-muted">
                    {formatCount(pack.replies)}
                  </span>
                  <span className="text-xl font-medium tracking-[-0.02em]">{fmt(pack.price)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
