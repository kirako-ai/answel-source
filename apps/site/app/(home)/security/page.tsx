import type { Metadata } from "next";
import Link from "next/link";
import { links } from "@/lib/shared";
import { Check, PageHero, Section } from "@/components/site/section";

export const metadata: Metadata = {
  title: "Security and source code",
  description:
    "Where answel runs, how your data is protected, and where to read the exact code deployed in production (AGPL-3.0).",
  alternates: { canonical: "/security" },
};

// Only measures in place today (DPA, annex 2, and docs/security.md). Nothing is listed here that
// the DPA still marks "to be confirmed".
const groups = [
  {
    label: "ACCESS",
    title: "Who can see what",
    items: [
      "Every record belongs to one workspace. Server functions check that the user is a member before any read or write.",
      "Four roles per workspace (owner, admin, agent, viewer). Permission checks fail closed: when in doubt, the action is refused.",
      "Sign in with a password or a one-time code sent by email. Teammates join by named invitation.",
      "An audit log records sensitive actions in each workspace.",
    ],
  },
  {
    label: "WIDGET",
    title: "Protecting your visitors",
    items: [
      "Identity verification: sign your users' identity on your server so nobody can impersonate them in a conversation.",
      "Allowed origins: restrict the domains on which your widget runs.",
      "All traffic with the app, the API and the widget goes over HTTPS. The app refuses an unencrypted backend address.",
    ],
  },
  {
    label: "DEVELOPERS",
    title: "Keys and integrations",
    items: [
      "API keys are scoped to one workspace.",
      "Webhooks are signed, so you can check that a request comes from answel.",
      "The MCP server accepts an API key or OAuth, so connectors never see a password.",
      "Keys and secrets live in the hosting environment, never in the code or the repository.",
    ],
  },
  {
    label: "AI",
    title: "What happens to messages sent to the AI",
    items: [
      "Requests go directly to Anthropic (replies, translation) and OpenAI (search embeddings), with our own API keys.",
      "Under their published terms, neither provider trains its models on data sent through its API by default.",
      "Both keep API data for up to 30 days, with exceptions described in our data processing agreement.",
    ],
  },
  {
    label: "YOUR DATA",
    title: "Export, delete, leave",
    items: [
      "Export a visitor's data, or your whole workspace, as JSON from the app.",
      "Delete a visitor, or your whole workspace, at any time.",
      "Without a subscription, a workspace becomes read-only and is deleted 90 days later.",
    ],
  },
  {
    label: "OPERATIONS",
    title: "Running the service",
    items: [
      "Every code change goes through a pull request and automated tests before production.",
      "Availability of the app, API, CDN and MCP server is monitored, with alerts.",
      "Error reports are filtered of visitor data before they leave, and stored in the European Union.",
    ],
  },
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

export default function SecurityPage() {
  return (
    <>
      <PageHero
        label="Security"
        title="The code we run is public. So is how we run it."
        lead="answel is open source under the GNU AGPL-3.0. The exact code deployed in production is published, so you can read what handles your users' messages."
      >
        <div className="flex flex-wrap gap-3">
          <a href={links.github} className="site-btn-primary">
            View the source code
          </a>
          <Link href="/subprocessors" className="site-btn-secondary">
            Sub-processors
          </Link>
        </div>
      </PageHero>

      <Section label="01 · Source code" title="Read it, check it, fork it.">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              t: "The deployed code",
              d: "Each production release is published to a public repository. The app and the widget link to it.",
            },
            {
              t: "AGPL-3.0",
              d: "answel is licensed under the GNU Affero General Public License, version 3. The copyright notices of its authors are kept in the code.",
            },
            {
              t: "Issues welcome",
              d: "Report a bug or a security issue. We do not accept outside pull requests for now.",
            },
          ].map((c) => (
            <div key={c.t} className="flex flex-col gap-2 rounded-2xl border border-a-line p-6">
              <h3 className="font-medium">{c.t}</h3>
              <p className="text-sm text-a-muted">{c.d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section label="02 · Protection" title="How your data is protected.">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-a-line bg-a-line md:grid-cols-2">
          {groups.map((g) => (
            <article key={g.label} className="flex flex-col gap-4 bg-a-bg p-6 md:p-8">
              <p className="font-mono text-xs text-a-muted">{g.label}</p>
              <h3 className="text-xl font-medium tracking-[-0.02em]">{g.title}</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {g.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check />
                    <span className="text-a-muted">{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </Section>

      <Section
        label="03 · Hosting"
        title="Where answel runs."
        intro="The service is hosted in the United States. Transfers of personal data are covered by our data processing agreement."
      >
        <ul className="flex flex-col overflow-hidden rounded-2xl border border-a-line">
          {hosting.map((h) => (
            <li
              key={h.name}
              className="flex flex-col gap-1 border-b border-a-line p-5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="font-medium">{h.name}</span>
              <span className="text-sm text-a-muted">{h.role}</span>
              <span className="font-mono text-xs text-a-muted">{h.where}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-a-muted">
          The full list, with the role of each provider and the safeguards for transfers, is on the{" "}
          <Link href="/subprocessors" className="text-a-accent underline underline-offset-2">
            sub-processors
          </Link>{" "}
          page. See also the{" "}
          <Link href="/dpa" className="text-a-accent underline underline-offset-2">
            data processing agreement
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" className="text-a-accent underline underline-offset-2">
            privacy policy
          </Link>
          .
        </p>
      </Section>

      <Section label="04 · Report" title="Found a vulnerability?">
        <p className="max-w-[640px] text-a-muted">
          Write to{" "}
          <a href={links.support} className="text-a-accent underline underline-offset-2">
            {links.supportEmail}
          </a>{" "}
          with the details and the steps to reproduce. Please give us time to fix it before you make
          it public. For questions about personal data:{" "}
          <a
            href={`mailto:${links.privacyEmail}`}
            className="text-a-accent underline underline-offset-2"
          >
            {links.privacyEmail}
          </a>
          .
        </p>
      </Section>
    </>
  );
}
