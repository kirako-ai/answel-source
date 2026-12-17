import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteLink as Link } from "@/components/site/site-link";
import { Check } from "@/components/site/section";
import { FeatureIcon } from "@/components/site/feature-icon";
import { FeatureVisual } from "@/components/site/feature-visuals";
import { CodeWindow } from "@/components/site/home/code-frame";
import { Highlight } from "@/components/site/home/highlight";
import { TerminalIcon } from "@/components/site/home/icons";
import { PromoPrice } from "@/components/site/promo-price";
import {
  COMPETITOR_SOURCES,
  FEATURE_COMPARE_CHECKED_ON,
  featureGroups,
  featurePages,
  featurePagesBySlug,
  getFeaturePage,
} from "@/lib/feature-pages";
import { pricing } from "@/lib/pricing";
import { links, siteUrl } from "@/lib/shared";

export const dynamicParams = false;

export function generateStaticParams() {
  return featurePages.map((feature) => ({ slug: feature.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const feature = getFeaturePage(slug);
  if (!feature) return {};

  const canonicalPath = `/features/${feature.slug}`;
  const ogImagePath = `/og/features/${feature.slug}.png`;
  const ogImageAlt = `answel ${feature.name}: ${feature.ogSubtitle}`;

  return {
    title: feature.seoTitle,
    description: feature.seoDescription,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: "website",
      siteName: "answel",
      locale: "en_US",
      url: canonicalPath,
      title: feature.seoTitle,
      description: feature.seoDescription,
      images: [
        {
          url: ogImagePath,
          width: 1200,
          height: 630,
          alt: ogImageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: feature.seoTitle,
      description: feature.seoDescription,
      images: [ogImagePath],
    },
  };
}

export default async function FeatureDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const feature = getFeaturePage(slug);
  if (!feature) notFound();

  const group = featureGroups.find((g) => g.id === feature.group);
  const relatedFeatures = feature.related.map((relatedSlug) => featurePagesBySlug[relatedSlug]);
  const pageUrl = `${siteUrl}/features/${feature.slug}`;

  const softwareJsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `answel — ${feature.name}`,
    url: pageUrl,
    image: `${siteUrl}/og/features/${feature.slug}.png`,
    description: feature.seoDescription,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web, iOS, Android",
    license: "https://www.gnu.org/licenses/agpl-3.0.html",
    featureList: feature.highlights,
    publisher: {
      "@type": "Organization",
      name: "Kirako",
      url: siteUrl,
    },
    offers: {
      "@type": "Offer",
      price: String(pricing.plan.month),
      priceCurrency: "USD",
      url: `${siteUrl}/pricing`,
      availability: feature.comingSoon
        ? "https://schema.org/PreOrder"
        : "https://schema.org/InStock",
    },
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Features", item: `${siteUrl}/features` },
      { "@type": "ListItem", position: 3, name: feature.name, item: pageUrl },
    ],
  };

  const faqJsonLd =
    feature.faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: feature.faq.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.a,
            },
          })),
        }
      : null;

  return (
    <div className="home-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}

      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col gap-6 pt-12 pb-14 md:pt-16 md:pb-20">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-a-muted uppercase"
          >
            <Link href="/" className="hover:text-a-text">
              Home
            </Link>
            <span aria-hidden="true" className="text-a-strong">
              /
            </span>
            <Link href="/features" className="hover:text-a-text">
              Features
            </Link>
            {group && (
              <>
                <span aria-hidden="true" className="text-a-strong">
                  /
                </span>
                <Link href={`/features#${group.id}`} className="hover:text-a-text">
                  {group.label}
                </Link>
              </>
            )}
            <span aria-hidden="true" className="text-a-strong">
              /
            </span>
            <span className="text-a-accent" aria-current="page">
              {feature.name}
            </span>
          </nav>

          {/* Kicker & badge */}
          <div className="flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-lg border border-a-line bg-a-surface text-a-accent"
            >
              <FeatureIcon id={feature.icon} className="size-4" />
            </span>
            <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
              {feature.eyebrow}
            </p>
            {feature.comingSoon && (
              <span className="rounded-md border border-a-accent/35 bg-a-accent/10 px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-a-accent uppercase">
                Coming soon
              </span>
            )}
          </div>

          {/* H1 + one-sentence value */}
          <div className="flex max-w-[880px] flex-col gap-5">
            <h1 className="text-[36px] leading-[1.03] font-medium tracking-[-0.045em] text-balance sm:text-[52px] md:text-[62px]">
              <span className="home-title">{feature.headline}</span>
              {feature.headlineDim && (
                <>
                  {" "}
                  <span className="home-title-dim">{feature.headlineDim}</span>
                </>
              )}
            </h1>
            <p className="max-w-[680px] text-[17px] leading-relaxed text-a-muted md:text-lg">
              {feature.summary}
            </p>
          </div>

          {/* Hero CTAs */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta={`feature_${feature.slug}_hero`}
            >
              Start free trial
            </a>
            <Link href={feature.primaryDocsHref} className="site-btn-secondary">
              {feature.primaryDocsLabel}
            </Link>
          </div>

          {/* 3 factual proof highlights */}
          <ul className="mt-2 grid gap-3 border-t border-a-line pt-6 text-sm text-a-muted md:grid-cols-3">
            {feature.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* SEE IT */}
      <section className="relative isolate" aria-labelledby="see-it-heading">
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container py-16 md:py-20">
          <div className="mb-8 flex max-w-[740px] flex-col gap-3 md:mb-10">
            <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">SEE IT</p>
            <h2
              id="see-it-heading"
              className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] text-balance md:text-[38px]"
            >
              <span className="home-title">{feature.visualTitle}</span>
            </h2>
            <p className="text-[15.5px] leading-relaxed text-a-muted">{feature.visualLead}</p>
          </div>

          <FeatureVisual slug={feature.slug} />
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="relative isolate" aria-labelledby="how-heading">
        <div className="home-beam" aria-hidden="true" />
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container py-16 md:py-20">
          <div className="flex max-w-[720px] flex-col gap-3">
            <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
              HOW IT WORKS
            </p>
            <h2
              id="how-heading"
              className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] text-balance md:text-[38px]"
            >
              <span className="home-title">{feature.howTitle}</span>
            </h2>
            <p className="text-[15.5px] leading-relaxed text-a-muted">{feature.howLead}</p>
          </div>

          <ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line md:grid-cols-2">
            {feature.howSteps.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-3 bg-a-bg p-6 sm:p-7">
                <span className="font-mono text-xs tracking-[0.08em] text-a-accent tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="text-lg font-medium tracking-[-0.02em] text-a-text">
                  {step.title}
                </h3>
                <p className="text-[14.5px] leading-relaxed text-a-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* CONCRETE EXAMPLE */}
      <section className="relative isolate" aria-labelledby="example-heading">
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container py-16 md:py-20">
          <div className="grid items-start gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12">
            <div className="flex flex-col gap-4">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
                {feature.example.kicker}
              </p>
              <h2
                id="example-heading"
                className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] text-balance md:text-[36px]"
              >
                <span className="home-title">{feature.example.title}</span>
              </h2>
              <p className="text-[15px] leading-relaxed text-a-muted">{feature.example.scenario}</p>
              <Link
                href={feature.example.docsHref}
                className="mt-1 self-start font-mono text-xs font-medium text-a-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                {feature.example.docsLabel} →
              </Link>
            </div>

            <CodeWindow
              title={feature.example.file}
              icon={<TerminalIcon className="size-3.5 text-a-accent" />}
              footer={
                <>
                  <span>{feature.example.caption}</span>
                  <Link
                    href={feature.example.docsHref}
                    className="text-a-accent underline-offset-4 hover:underline"
                  >
                    Docs →
                  </Link>
                </>
              }
            >
              <Highlight code={feature.example.code} lang={feature.example.lang} />
            </CodeWindow>
          </div>
        </div>
      </section>

      {/* FACTUAL COMPARISON */}
      <section className="relative isolate" aria-labelledby="compare-heading">
        <div className="home-beam home-beam-cyan" aria-hidden="true" />
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container py-16 md:py-20">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="flex max-w-[700px] flex-col gap-3">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
                COMPARE · FACTUAL BREAKDOWN
              </p>
              <h2
                id="compare-heading"
                className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] text-balance md:text-[38px]"
              >
                <span className="home-title">{feature.compareTitle}</span>
              </h2>
              <p className="text-[15px] leading-relaxed text-a-muted">{feature.compareLead}</p>
            </div>
            <Link
              href="/compare"
              className="self-start font-mono text-xs font-medium text-a-accent underline-offset-4 hover:underline md:self-end"
            >
              Full 56-feature matrix →
            </Link>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-a-line bg-a-surface">
            <table className="w-full min-w-[720px] border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-a-line">
                  <th
                    scope="col"
                    className="w-[24%] px-4 py-4 font-mono text-[11px] font-medium tracking-[0.08em] text-a-muted uppercase"
                  >
                    Criterion
                  </th>
                  <th
                    scope="col"
                    className="w-[22%] border-t-2 border-t-a-accent bg-a-accent/[0.04] px-4 py-4 font-mono text-[11.5px] font-medium tracking-[0.06em] text-a-accent uppercase"
                  >
                    answel
                  </th>
                  <th
                    scope="col"
                    className="w-[18%] px-4 py-4 font-mono text-[11px] font-medium tracking-[0.06em] text-a-text uppercase"
                  >
                    Intercom
                  </th>
                  <th
                    scope="col"
                    className="w-[18%] px-4 py-4 font-mono text-[11px] font-medium tracking-[0.06em] text-a-text uppercase"
                  >
                    Crisp
                  </th>
                  <th
                    scope="col"
                    className="w-[18%] px-4 py-4 font-mono text-[11px] font-medium tracking-[0.06em] text-a-text uppercase"
                  >
                    Chatwoot
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {feature.compareRows.map((row) => (
                  <tr key={row.criterion}>
                    <th scope="row" className="px-4 py-3.5 align-top font-medium text-a-text">
                      {row.criterion}
                    </th>
                    <td className="bg-a-accent/[0.03] px-4 py-3.5 align-top font-medium text-a-text">
                      {row.answel}
                    </td>
                    <td className="px-4 py-3.5 align-top text-a-muted">{row.intercom}</td>
                    <td className="px-4 py-3.5 align-top text-a-muted">{row.crisp}</td>
                    <td className="px-4 py-3.5 align-top text-a-muted">{row.chatwoot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-a-muted">
            Objective comparison based on official vendor pricing and documentation checked on{" "}
            {FEATURE_COMPARE_CHECKED_ON} (USD, excluding tax):{" "}
            {feature.compareSources.map((sourceKey, idx) => {
              const source = COMPETITOR_SOURCES[sourceKey];
              return (
                <span key={sourceKey}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-a-accent underline underline-offset-2"
                  >
                    {source.label}
                  </a>
                  {idx < feature.compareSources.length - 1 ? ", " : "."}
                </span>
              );
            })}{" "}
            Verify current pricing directly on each vendor&apos;s website.
          </p>
        </div>
      </section>

      {/* FEATURE FAQ */}
      {feature.faq.length > 0 && (
        <section className="relative isolate" aria-labelledby="faq-heading">
          <div className="home-hairline site-container !px-0" aria-hidden="true" />
          <div className="site-container grid gap-10 py-16 md:py-20 lg:grid-cols-[0.75fr_1.25fr]">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">FAQ</p>
              <h2
                id="faq-heading"
                className="text-[28px] leading-[1.08] font-medium tracking-[-0.035em] md:text-[36px]"
              >
                <span className="home-title">Common questions.</span>
              </h2>
              <p className="text-sm leading-relaxed text-a-muted">
                Need another detail? Read the{" "}
                <Link href={feature.primaryDocsHref} className="text-a-accent underline underline-offset-2">
                  documentation
                </Link>{" "}
                or write to{" "}
                <a href={links.support} className="text-a-accent underline underline-offset-2">
                  {links.supportEmail}
                </a>
                .
              </p>
            </div>
            <div className="home-faq">
              {feature.faq.map((item) => (
                <details key={item.q} name={`faq-${feature.slug}`}>
                  <summary>{item.q}</summary>
                  <div className="home-faq-answer">
                    <p className="pb-6 text-[15px] leading-relaxed text-a-muted">{item.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* RELATED FEATURES & DOCS */}
      <section className="relative isolate" aria-labelledby="related-heading">
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container py-16 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs tracking-[0.08em] text-a-accent uppercase">
                KEEP EXPLORING
              </p>
              <h2
                id="related-heading"
                className="text-[26px] leading-[1.1] font-medium tracking-[-0.03em] md:text-[34px]"
              >
                <span className="home-title">Related features &amp; documentation.</span>
              </h2>
            </div>
            <Link
              href="/features"
              className="font-mono text-xs font-medium text-a-accent underline-offset-4 hover:underline"
            >
              All 13 features →
            </Link>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {relatedFeatures.map((related) => (
              <Link
                key={related.slug}
                href={`/features/${related.slug}`}
                className="home-card group flex flex-col justify-between gap-4 p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                <div className="flex flex-col gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-9 items-center justify-center rounded-xl border border-a-line bg-a-surface text-a-muted transition-colors group-hover:border-a-accent/40 group-hover:text-a-accent"
                  >
                    <FeatureIcon id={related.icon} className="size-4" />
                  </span>
                  <h3 className="text-lg font-medium tracking-[-0.02em] text-a-text">
                    {related.name}
                  </h3>
                  <p className="text-sm leading-relaxed text-a-muted">{related.menuDescription}</p>
                </div>
                <span className="font-mono text-xs text-a-accent">Explore →</span>
              </Link>
            ))}
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3">
            {feature.docs.map((doc) => (
              <Link
                key={doc.href}
                href={doc.href}
                className="flex flex-col gap-1.5 rounded-xl border border-a-line bg-a-surface/50 p-4 transition-colors hover:border-a-strong hover:bg-a-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent"
              >
                <span className="font-mono text-[10.5px] tracking-[0.06em] text-a-muted uppercase">
                  DOCS · {doc.href}
                </span>
                <span className="text-sm font-medium text-a-text">{doc.label} →</span>
                <span className="text-xs leading-relaxed text-a-muted">{doc.description}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="relative isolate overflow-hidden">
        <div className="home-beam home-beam-cyan !h-[520px]" aria-hidden="true" />
        <div className="home-hairline site-container !px-0" aria-hidden="true" />
        <div className="site-container flex flex-col items-center gap-6 py-20 text-center md:py-24">
          <h2 className="max-w-[820px] text-[34px] leading-[1.03] font-medium tracking-[-0.045em] text-balance sm:text-[52px] md:text-[62px]">
            <span className="home-title">Try {feature.name} free for {pricing.trialDays} days.</span>
          </h2>
          <p className="max-w-[560px] text-[17px] text-a-muted">
            No credit card required. Every feature included for <PromoPrice suffix="/month" />{" "}
            (founder price until {pricing.founder.endsAtLabel}).
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={links.signup}
              className="site-btn-primary"
              data-analytics-cta={`feature_${feature.slug}_bottom`}
            >
              Start free trial
            </a>
            <Link href="/pricing" className="site-btn-secondary">
              See full pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
