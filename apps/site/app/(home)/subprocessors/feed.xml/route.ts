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
    <description>Updates to the list of sub-processors used by answel (Kirako SASU).</description>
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
