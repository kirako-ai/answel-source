import type { Metadata } from "next";
import { SiteLink as Link } from "@/components/site/site-link";
import { Check } from "@/components/site/section";
import { FeatureIcon } from "@/components/site/feature-icon";
import { PromoPrice } from "@/components/site/promo-price";
import { featureGroups, featurePages, getFeaturesByGroup } from "@/lib/feature-pages";
import { formatCount, pricing } from "@/lib/pricing";
import { links, siteUrl } from "@/lib/shared";

const pageTitle = "Features: Chat, Shared Inbox, AI Agent, Help Center, Tours & MCP";
const pageDescription =
  "Explore all 13 answel features: shared inbox, chat widget, AI support & visitor agent, custom-domain help center, tickets, product tours, checklists, surveys, outbound campaigns, mobile SDKs, REST API, webhooks, MCP server and GNU AGPL-3.0 open source.";

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  alternates: { canonical: "/features" },
  openGraph: {
    type: "website",
    siteName: "answel",
    locale: "en_US",
    url: "/features",
    title: pageTitle,
    description: pageDescription,
    images: [
      {
        url: "/og/features.png",
        width: 1200,
        height: 630,
        alt: "answel features: every feature in one flat plan",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: ["/og/features.png"],
  },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
    { "@type": "ListItem", position: 2, name: "Features", item: `${siteUrl}/features` },
  ],
};

const itemListJsonLd = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "answel product features",
  itemListElement: featurePages.map((feature, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: feature.name,
    url: `${siteUrl}/features/${feature.slug}`,
    description: feature.menuDescription,
  })),
};

export default function FeaturesIndexPage() {
  return (
    <div className="home-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />

      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-5 pt-14 pb-12 text-center md:pt-20 md:pb-16">
          <nav aria-label="Breadcrumb" className="font-mono text-[11px] tracking-[0.06em] text-a-muted uppercase">
            <Link href="/" className="hover:text-a-text">
              Home
            </Link>
            <span className="mx-2 text-a-strong" aria-hidden="true">
              /
            </span>
            <span className="text-a-accent" aria-current="page">
              Features
            </span>
          </nav>

          <h1 className="max-w-[900px] text-[36px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[54px] md:text-[66px]">
            <span className="home-title">Every feature.</span>{" "}
            <span className="home-title-dim">One flat plan.</span>
          </h1>
          <p className="max-w-[640px] text-lg text-a-muted text-balance">
            Chat, shared inbox, AI agent, help center, tickets, onboarding tours, surveys, email
            campaigns, mobile SDKs, REST API and MCP—all included for{" "}
            <PromoPrice suffix="/month" /> with {pricing.includedSeats} seats and{" "}
            {formatCount(pricing.includedAiReplies)} AI replies.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta="features_hero"
            >
              Start free trial
            </a>
            <Link href="/compare" className="site-btn-secondary">
              Compare with Intercom, Crisp &amp; Chatwoot
            </Link>
          </div>
        </div>
      </section>

      {/* STICKY GROUP JUMP NAV */}
      <div className="sticky top-14 z-30 border-y border-a-line bg-a-bg/75 backdrop-blur-xl backdrop-saturate-150">
        <nav aria-label="Feature groups" className="site-container flex gap-1 overflow-x-auto py-2">
          {featureGroups.map((group) => (
            <a
              key={group.id}
              href={`#${group.id}`}
              className="inline-flex min-h-9 flex-none items-center rounded-full px-4 font-mono text-xs tracking-[0.06em] text-a-muted uppercase transition-colors hover:bg-a-surface hover:text-a-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
            >
              {group.label}
            </a>
          ))}
        </nav>
      </div>

      {/* GROUPED FEATURE DIRECTORY */}
      {featureGroups.map((group, groupIndex) => {
        const items = getFeaturesByGroup(group.id);
        return (
          <section key={group.id} id={group.id} className="relative isolate scroll-mt-28">
            {groupIndex % 2 === 1 && (
              <div className="home-beam home-beam-cyan" aria-hidden="true" />
            )}
            <div className="home-hairline site-container !px-0" aria-hidden="true" />
            <div className="site-container py-16 md:py-20">
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div className="flex max-w-[640px] flex-col gap-2.5">
                  <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
                    {String(groupIndex + 1).padStart(2, "0")} · {group.label}
                  </p>
                  <h2 className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] text-a-text md:text-[36px]">
                    {group.description}
                  </h2>
                </div>
                <p className="font-mono text-xs text-a-muted tabular-nums">
                  {items.length} {items.length === 1 ? "feature" : "features"}
                </p>
              </div>

              <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {items.map((feature) => (
                  <article
                    key={feature.slug}
                    className="home-card group flex flex-col justify-between gap-5 p-6 transition-colors"
                  >
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-3">
                        <span
                          aria-hidden="true"
                          className="flex size-9 items-center justify-center rounded-xl border border-a-line bg-a-surface text-a-muted transition-colors group-hover:border-a-accent/40 group-hover:text-a-accent"
                        >
                          <FeatureIcon id={feature.icon} className="size-4" />
                        </span>
                        {feature.comingSoon ? (
                          <span className="rounded-md border border-a-line bg-a-surface px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-a-muted uppercase">
                            Coming soon
                          </span>
                        ) : (
                          <span className="font-mono text-[10.5px] tracking-[0.08em] text-a-muted uppercase">
                            Included
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xl font-medium tracking-[-0.02em] text-a-text">
                          <Link
                            href={`/features/${feature.slug}`}
                            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-a-accent"
                          >
                            {feature.name}
                          </Link>
                        </h3>
                        <p className="mt-2 text-[14.5px] leading-relaxed text-a-muted">
                          {feature.menuDescription}
                        </p>
                      </div>

                      <ul className="flex flex-col gap-2 border-t border-a-line pt-4 text-[13px] text-a-muted">
                        {feature.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <Check />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <Link
                        href={`/features/${feature.slug}`}
                        className="font-mono text-xs font-medium text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
                      >
                        Explore {feature.name} →
                      </Link>
                      <Link
                        href={feature.primaryDocsHref}
                        className="font-mono text-[11px] text-a-muted underline-offset-4 hover:text-a-text hover:underline"
                      >
                        Docs
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );
      })}

      {/* FINAL CALL TO ACTION */}
      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan !h-[560px]" aria-hidden="true" />
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-6 py-20 text-center md:py-28">
          <h2 className="max-w-[820px] text-[36px] leading-[1.02] font-medium tracking-[-0.05em] text-balance sm:text-[56px] md:text-[68px]">
            <span className="home-title">One workspace. Zero feature gates.</span>
          </h2>
          <p className="max-w-[560px] text-lg text-a-muted">
            <PromoPrice suffix="/month" />, {pricing.trialDays} days free, no card. Founder price
            available until {pricing.founder.endsAtLabel}, kept as long as you stay subscribed.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta="features_bottom"
            >
              Start free trial
            </a>
            <Link href="/pricing" className="site-btn-secondary">
              See pricing &amp; quotas
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
