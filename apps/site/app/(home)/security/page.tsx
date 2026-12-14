import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { links } from "@/lib/shared";
import { Check } from "@/components/site/section";
import { HomeEffects } from "@/components/site/home-interactive";

export const metadata: Metadata = {
  title: "Security and source code",
  description:
    "Where answel runs, how your data is protected, and where to read the exact code deployed in production (AGPL-3.0).",
  alternates: { canonical: "/security" },
};

// Only measures in place today (DPA, annex 2, and docs/security.md). Nothing is listed here that
// the DPA still marks "to be confirmed". Provider names stay on /subprocessors.
const pillars = [
  { href: links.github, k: "GNU AGPL-3.0", v: "Auditable code" },
  { href: "#widget", k: "HMAC-SHA256", v: "Identity and webhooks" },
  { href: "/dpa", k: "GDPR", v: "Published DPA" },
  { href: "#privacy", k: "Your data", v: "Self-service export and deletion" },
];

const hosting = [
  { name: "Convex", role: "Database and backend", where: "United States" },
  {
    name: "Amazon Web Services",
    role: "Web app server (Lightsail)",
    where: "United States (Virginia)",
  },
  { name: "Cloudflare", role: "DNS, widget delivery", where: "Global network" },
];

function Facts({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-2.5 text-[15px]">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5">
          <Check />
          <span className="text-a-muted">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function TrustCard({
  id,
  label,
  title,
  children,
}: {
  id: string;
  label: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <article id={id} className="home-card home-reveal flex scroll-mt-24 flex-col gap-5 p-7 md:p-9">
      <p className="font-mono text-xs text-a-accent">{label}</p>
      <h2 className="text-2xl leading-tight font-medium tracking-[-0.02em]">{title}</h2>
      {children}
    </article>
  );
}

export default function SecurityPage() {
  return (
    <div className="home-page">
      <HomeEffects />
      <section className="relative isolate overflow-hidden">
        <div className="home-hero-light" aria-hidden="true" />
        <div className="home-grain" aria-hidden="true" />
        <div className="site-container flex flex-col gap-5 pt-16 md:pt-20">
          <p className="answel-label">Security</p>
          <h1 className="max-w-[14em] text-[40px] leading-[1.02] font-medium tracking-[-0.045em] text-balance md:text-[64px]">
            <span className="home-title">The code we run is public.</span>{" "}
            <span className="home-title-dim">So is how we run it.</span>
          </h1>
          <p className="max-w-[640px] text-lg text-a-muted">
            answel is open source under the GNU AGPL-3.0. The exact code deployed in production is
            published, so you can read what handles your users&apos; messages.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href={links.github} className="site-btn-primary">
              View the source code
            </a>
            <Link href="/subprocessors" className="site-btn-secondary">
              Sub-processors
            </Link>
          </div>
        </div>

        <div className="site-container mt-10 pb-6 md:mt-14 md:pb-8">
          <div className="home-proof md:grid-cols-4">
            {pillars.map((pillar) => {
              const body = (
                <>
                  <span className="text-[14px] font-medium text-a-text">{pillar.k}</span>
                  <span className="text-[13px] text-a-muted">{pillar.v} →</span>
                </>
              );
              return pillar.href.startsWith("http") ? (
                <a key={pillar.k} href={pillar.href}>
                  {body}
                </a>
              ) : (
                <Link key={pillar.k} href={pillar.href}>
                  {body}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="site-container py-16 md:py-24" aria-labelledby="protection-title">
        <div className="flex max-w-[640px] flex-col gap-3">
          <p className="answel-label">Protection</p>
          <h2
            id="protection-title"
            className="text-[32px] leading-[1.1] font-medium tracking-[-0.035em] md:text-[40px]"
          >
            What is in place today.
          </h2>
        </div>

        <div data-spotlight className="mt-10 grid gap-4 md:mt-14 md:grid-cols-2">
          <TrustCard id="access" label="01 · Access" title="Authentication and access control">
            <Facts
              items={[
                "Every record belongs to one workspace. Server functions check that the caller is a member before any read or write.",
                "Four roles per workspace: owner, admin, agent and viewer. Permission checks fail closed: when in doubt, the action is refused.",
                "Sign in with a password or a one-time code sent by email. Teammates join by named invitation.",
                "An audit log records sensitive actions in each workspace.",
                "API keys are scoped to one workspace. Keys and secrets live in the hosting environment, never in the code or the repository.",
                "The MCP server accepts a workspace API key or OAuth 2.1, so connectors never see a password.",
                "Widget visitors authenticate with signed session tokens. Each call checks the token, its expiry and the workspace. A visitor id on its own is refused.",
              ]}
            />
          </TrustCard>

          <TrustCard id="widget" label="02 · Widget" title="Widget and data protection">
            <Facts
              items={[
                "Identity verification: sign a user's id with HMAC-SHA256 on your server, so nobody can impersonate them in a conversation.",
                "Allowed origins: restrict the domains on which your widget runs.",
                "Webhook deliveries follow the Standard Webhooks specification. Each one carries an HMAC-SHA256 signature, so you can check that a request comes from answel.",
                "All traffic with the app, the API and the widget goes over HTTPS. The app refuses an unencrypted backend address.",
              ]}
            />
          </TrustCard>

          <TrustCard id="privacy" label="03 · Privacy" title="Privacy and GDPR">
            <Facts
              items={[
                "answel is made by Kirako SASU, in Paris, France.",
                "Export a visitor's data, or your whole workspace, as JSON from the app. Delete a visitor, or your whole workspace, at any time.",
                "Without a subscription, a workspace becomes read-only and is deleted 90 days later.",
                "The service is hosted in the United States. Transfers of personal data are covered by the data processing agreement.",
                "Requests for AI replies, translation and search embeddings go to the model providers named on the sub-processors page, with our own API keys. Under their published terms, those providers do not train their models on data sent through the API by default. They keep API data for up to 30 days, with the exceptions described in the data processing agreement.",
              ]}
            />
            <ul className="flex flex-col border-t border-a-line text-sm">
              {hosting.map((row) => (
                <li
                  key={row.name}
                  className="flex flex-col gap-1 border-b border-a-line py-4 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6"
                >
                  <span className="font-medium text-a-text">{row.name}</span>
                  <span className="text-a-muted sm:ml-auto">{row.role}</span>
                  <span className="font-mono text-xs text-a-muted">{row.where}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-a-muted">
              The{" "}
              <Link href="/dpa" className="text-a-accent underline underline-offset-2">
                data processing agreement
              </Link>{" "}
              is published. The full provider list, with each role and the safeguards for transfers,
              is on the{" "}
              <Link href="/subprocessors" className="text-a-accent underline underline-offset-2">
                sub-processors
              </Link>{" "}
              page, which has an{" "}
              <a
                href="/subprocessors/feed.xml"
                className="text-a-accent underline underline-offset-2"
              >
                RSS feed
              </a>
              . See also the{" "}
              <Link href="/privacy" className="text-a-accent underline underline-offset-2">
                privacy policy
              </Link>
              .
            </p>
          </TrustCard>

          <TrustCard id="source" label="04 · Source" title="Open source auditability">
            <Facts
              items={[
                "Each production release is published to a public repository. The app and the widget link to it.",
                "answel is licensed under the GNU Affero General Public License, version 3. The copyright notices of its authors are kept in the code.",
                "Report a bug or a security issue. We do not accept outside pull requests for now.",
                "Every code change goes through a pull request and automated tests before production.",
                "Availability of the app, API, CDN and MCP server is monitored, with alerts.",
                "Error reports are filtered of visitor data before they leave, and stored in the European Union.",
              ]}
            />
            <p className="text-sm text-a-muted">
              Found a vulnerability? Write to{" "}
              <a href="mailto:security@answel.com" className="text-a-accent underline underline-offset-2">
                security@answel.com
              </a>{" "}
              or{" "}
              <a href={links.support} className="text-a-accent underline underline-offset-2">
                {links.supportEmail}
              </a>{" "}
              with the details and the steps to reproduce. Please give us time to fix it before you
              make it public. For questions about personal data:{" "}
              <a
                href={`mailto:${links.privacyEmail}`}
                className="text-a-accent underline underline-offset-2"
              >
                {links.privacyEmail}
              </a>
              .
            </p>
          </TrustCard>
        </div>
      </section>
    </div>
  );
}
