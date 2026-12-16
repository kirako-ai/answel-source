import { siteUrl } from "@/lib/shared";

export const dynamic = "force-static";

interface SubprocessorChangelogEntry {
  id: string;
  title: string;
  pubDate: string;
  description: string;
}

// Add a new entry at the top whenever docs/juridique/sous-traitants.md changes (DPA section 7.2:
// at least 30 days before a new or replacement sub-processor starts processing customer data).
const entries: SubprocessorChangelogEntry[] = [
  {
    id: "2026-12-16-github-added",
    title: "GitHub, Inc. added as a sub-processor (nightly encrypted export)",
    pubDate: "Wed, 16 Dec 2026 00:00:00 GMT",
    description:
      "GitHub, Inc. (United States) is added to the list of sub-processors for the nightly encrypted export of the database: the export runs on a GitHub Actions runner, where the archive exists as plaintext only for the duration of the export step before it is encrypted and uploaded to encrypted backup storage in the European Union. Transfer mechanism: Data Privacy Framework (active certification) and the GitHub Data Protection Agreement. This export was already running and was omitted from the initial list. In line with section 7.2 of the DPA, this notice is given at least 30 days in advance: customers may object, in writing and with reasons, until 15 January 2027. Also on this date: Anthropic model inference is restricted to the United States (it no longer uses global routing).",
  },
  {
    id: "2026-12-13-initial-list",
    title: "Initial sub-processors list",
    pubDate: "Sun, 13 Dec 2026 00:00:00 GMT",
    description:
      "Published the initial list of answel sub-processors: Convex, Amazon Web Services (Lightsail and SES), Cloudflare (DNS, R2, geolocation Worker, Cloudflare for SaaS, EU encrypted backups), Anthropic, OpenAI, Resend, Better Stack, Expo, Apple (APNs), and Google (Firebase Cloud Messaging).",
  },
];

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function GET() {
  const pageUrl = `${siteUrl}/subprocessors`;
  const feedUrl = `${siteUrl}/subprocessors/feed.xml`;
  const lastBuildDate = entries[0]?.pubDate ?? new Date(0).toUTCString();

  const items = entries
    .map(
      (entry) => `    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(pageUrl)}</link>
      <guid isPermaLink="false">${escapeXml(`${pageUrl}#${entry.id}`)}</guid>
      <pubDate>${escapeXml(entry.pubDate)}</pubDate>
      <description>${escapeXml(entry.description)}</description>
    </item>`
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>answel Sub-processors</title>
    <link>${escapeXml(pageUrl)}</link>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <description>Updates to the list of sub-processors used by answel (Kirako).</description>
    <language>en</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
}
