import type { Metadata } from "next";
import Link from "next/link";
import { developerFeatures, productAreas, type ProductArea } from "@/lib/features";
import { links } from "@/lib/shared";
import { Check, PageHero, Section } from "@/components/site/section";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Chat widget, shared inbox, tickets, help center, product tours, surveys, email campaigns and an AI agent. Plus a REST API, webhooks and an MCP server.",
  alternates: { canonical: "/features" },
};

function AreaCard({ area }: { area: ProductArea }) {
  return (
    <article className="flex flex-col gap-4 bg-a-bg p-6 md:p-8">
      <p className={`font-mono text-xs ${area.accent ? "text-a-accent" : "text-a-muted"}`}>
        {area.label}
      </p>
      <h3 className="text-2xl leading-tight font-medium tracking-[-0.02em]">{area.title}</h3>
      <ul className="flex flex-col gap-2 text-sm">
        {area.details.map((d) => (
          <li key={d} className="flex gap-2.5">
            <Check />
            <span className="text-a-muted">{d}</span>
          </li>
        ))}
      </ul>
      {area.docs && (
        <Link
          href={area.docs}
          className="mt-auto self-start font-mono text-xs text-a-accent underline underline-offset-2"
        >
          READ THE DOCS →
        </Link>
      )}
    </article>
  );
}

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        label="Product"
        title="Everything you need to talk to your users."
        lead="Chat, inbox, tickets, help center, tours, surveys, campaigns and an AI agent. One install, one plan, every feature included."
      >
        <div className="flex flex-wrap gap-3">
          <a href={links.signup} className="site-btn-primary">
            Start free trial
          </a>
          <Link href="/pricing" className="site-btn-secondary">
            See pricing
          </Link>
        </div>
      </PageHero>

      <Section label="01 · Talk to your users" title="From the first visit to the support ticket.">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line md:grid-cols-2">
          {productAreas.map((area) => (
            <AreaCard key={area.label} area={area} />
          ))}
        </div>
      </Section>

      <Section
        label="02 · Developers"
        title="Built for code, and for agents."
        intro="Everything you can do in the app, your code and your agents can do too."
      >
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line md:grid-cols-2">
          {developerFeatures.map((area) => (
            <AreaCard key={area.label} area={area} />
          ))}
        </div>
      </Section>
    </>
  );
}
