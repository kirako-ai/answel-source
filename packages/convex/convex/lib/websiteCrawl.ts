import { htmlToPlainText } from "../utils/strings";

// Reading a customer's website and documentation for the visitor agent (#250). Pure helpers:
// the crawl itself lives in `websiteSourcesActions.ts`.

export const MAX_WEBSITE_SOURCES_PER_WORKSPACE = 5;
export const MAX_WEBSITE_PAGES_PER_WORKSPACE = 500;
export const MAX_CHUNKS_PER_PAGE = 8;
export const WEBSITE_CHUNK_MAX_CHARS = 1500;
export const MAX_PAGE_BYTES = 1_000_000;
export const WEBSITE_RECRAWL_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

// Files that are never pages
const NON_PAGE_EXTENSION =
  /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|gz|tar|mp4|mp3|webm|woff2?|ttf|otf|css|js|json|xml|txt|csv|xlsx?|docx?|pptx?)$/i;

// Reserved IPv4 ranges (RFC 6890 and later): never a public website
const BLOCKED_IPV4_RANGES: Array<[string, number]> = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // shared address space (carrier-grade NAT)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
];

function parseIPv4(host: string): number | null {
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) {
    return null;
  }
  const bytes = parts.map(Number);
  if (bytes.some((byte) => byte > 255)) {
    return null;
  }
  return ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
}

function isBlockedIPv4(address: number): boolean {
  return BLOCKED_IPV4_RANGES.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (address & mask) >>> 0 === ((parseIPv4(base) ?? 0) & mask) >>> 0;
  });
}

/** The eight 16-bit groups of an IPv6 literal, or null when it is not one. */
function parseIPv6(host: string): number[] | null {
  let text = host;
  // An embedded IPv4 tail (::ffff:1.2.3.4) becomes two groups
  const v4Tail = text.match(/:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4Tail) {
    const v4 = parseIPv4(v4Tail[1]);
    if (v4 === null) return null;
    text = `${text.slice(0, -v4Tail[1].length)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) {
    return null;
  }
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) {
    return null;
  }
  return groups.map((group) => parseInt(group, 16));
}

/**
 * Only global unicast (2000::/3) is allowed, minus the ranges that reach IPv4 or are reserved:
 * NAT64 (64:ff9b::/96 is outside 2000::/3 anyway), Teredo and IETF assignments (2001::/23),
 * documentation (2001:db8::/32, 3fff::/20) and 6to4 (2002::/16), which embeds an IPv4 address.
 * Everything else (loopback, unspecified, IPv4-mapped or compatible, ULA, link-local, multicast)
 * is outside 2000::/3.
 */
function isBlockedIPv6(groups: number[]): boolean {
  const [first, second] = groups;
  if (first < 0x2000 || first > 0x3fff) return true;
  if (first === 0x2001 && second < 0x0200) return true;
  if (first === 0x2001 && second === 0x0db8) return true;
  if (first === 0x2002) return true;
  if (first === 0x3fff && second < 0x1000) return true;
  return false;
}

/** Hosts the crawler never fetches: local names, private, reserved and link-local addresses. */
export function isBlockedHost(hostname: string): boolean {
  // A trailing dot ("localhost.", "127.0.0.1.") names the same host
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!host) {
    return true;
  }
  if (host.includes(":")) {
    const groups = parseIPv6(host);
    return groups === null || isBlockedIPv6(groups);
  }
  const ipv4 = parseIPv4(host);
  if (ipv4 !== null) {
    return isBlockedIPv4(ipv4);
  }
  // Only plain DNS names: a numeric last label is a malformed address
  if (!host.includes(".") || /^\d+$/.test(host.slice(host.lastIndexOf(".") + 1))) {
    return true;
  }
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  );
}

/** Whether a fetched address may be read: https, default port, no credentials, public host. */
export function isFetchableUrl(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    !isBlockedHost(url.hostname)
  );
}

/**
 * The normalized https address of a source, or null when it cannot be crawled. A bare domain
 * gets https://. Credentials, other ports and private hosts are refused.
 */
export function normalizeSourceUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!isFetchableUrl(url)) {
    return null;
  }
  url.hash = "";
  url.search = "";
  return url.toString();
}

/** A page address worth keeping: same origin, under the source's path, not a file. */
export function normalizePageUrl(
  candidate: string,
  base: string,
  sourceUrl: string
): string | null {
  let url: URL;
  try {
    url = new URL(candidate, base);
  } catch {
    return null;
  }
  const source = new URL(sourceUrl);
  if (url.protocol !== "https:" || url.origin !== source.origin) {
    return null;
  }
  const sourcePath = source.pathname.endsWith("/")
    ? source.pathname
    : source.pathname.replace(/[^/]*$/, "");
  if (!url.pathname.startsWith(sourcePath) && url.pathname !== source.pathname) {
    return null;
  }
  if (NON_PAGE_EXTENSION.test(url.pathname)) {
    return null;
  }
  url.hash = "";
  url.search = "";
  return url.toString();
}

function decodeAttribute(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#47;/g, "/");
}

/** Links of a page, resolved against the page address and kept when under the source. */
export function extractLinks(html: string, pageUrl: string, sourceUrl: string): string[] {
  const links = new Set<string>();
  const pattern = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for (const match of html.matchAll(pattern)) {
    const href = decodeAttribute(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!href || /^(mailto|tel|javascript|data):/i.test(href)) {
      continue;
    }
    const url = normalizePageUrl(href, pageUrl, sourceUrl);
    if (url) {
      links.add(url);
    }
  }
  return [...links];
}

/** Page addresses of a sitemap, and whether it is a sitemap index (pointing to sitemaps). */
export function parseSitemap(xml: string): { urls: string[]; isIndex: boolean } {
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((match) =>
    decodeAttribute(match[1])
  );
  return { urls, isIndex: /<sitemapindex\b/i.test(xml) };
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function extractTitle(html: string, fallback: string): string {
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const raw = title ?? heading;
  const cleaned = raw
    ? decodeBasicEntities(raw.replace(/<[^>]*>/g, ""))
        .replace(/\s+/g, " ")
        .trim()
    : "";
  return (cleaned || fallback).slice(0, 200);
}

/** Whether the page asks robots not to index it. */
export function isNoIndex(html: string): boolean {
  return /<meta\b[^>]*name\s*=\s*["']robots["'][^>]*content\s*=\s*["'][^"']*noindex/i.test(html);
}

/**
 * The readable text of a page: its main content when marked up, without navigation, header,
 * footer, scripts or forms.
 */
export function extractPageText(html: string): string {
  const withoutChrome = html.replace(
    /<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|template|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ""
  );
  const main =
    withoutChrome.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1] ??
    withoutChrome.match(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/i)?.[1] ??
    withoutChrome.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ??
    withoutChrome;
  return htmlToPlainText(main);
}

/** Text cut into chunks of about `maxChars`, on paragraph or sentence breaks when possible. */
export function splitPageIntoChunks(
  text: string,
  maxChars: number = WEBSITE_CHUNK_MAX_CHARS,
  maxChunks: number = MAX_CHUNKS_PER_PAGE
): string[] {
  const normalized = text.trim();
  if (!normalized) {
    return [];
  }
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length && chunks.length < maxChunks) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const window = normalized.slice(start, end);
      const minBreak = Math.floor(maxChars * 0.5);
      const breakAt = [
        window.lastIndexOf("\n\n"),
        window.lastIndexOf("\n"),
        window.lastIndexOf(". "),
      ].find((index) => index >= minBreak);
      if (breakAt !== undefined) {
        end = start + breakAt + 1;
      }
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    start = end;
  }
  return chunks;
}

/** Stable short hash of a page's text (FNV-1a), to skip pages that did not change. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${text.length}`;
}

// robots.txt (RFC 9309), read with the user-agent token "answel"
export const ROBOTS_USER_AGENT_TOKEN = "answel";

export type RobotsRules = { allow: string[]; disallow: string[] };

export const ALLOW_ALL_ROBOTS: RobotsRules = { allow: [], disallow: [] };

/** The rules of robots.txt that apply to answel: its own group, otherwise the "*" group. */
export function parseRobotsTxt(text: string): RobotsRules {
  type Group = { agents: string[]; rules: RobotsRules };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: { allow: [], disallow: [] } };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current || (field !== "allow" && field !== "disallow")) continue;
    // An empty Disallow allows everything: no rule to add
    if (value) {
      current.rules[field].push(value);
    }
  }
  const matches = (agent: string) =>
    agent === ROBOTS_USER_AGENT_TOKEN ||
    agent.startsWith(`${ROBOTS_USER_AGENT_TOKEN}-`) ||
    agent.startsWith(`${ROBOTS_USER_AGENT_TOKEN}/`);
  const own = groups.filter((group) => group.agents.some(matches));
  const chosen = own.length > 0 ? own : groups.filter((group) => group.agents.includes("*"));
  return {
    allow: chosen.flatMap((group) => group.rules.allow),
    disallow: chosen.flatMap((group) => group.rules.disallow),
  };
}

function robotsPatternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/** Whether a path (with its query) may be read: the longest matching rule wins, allow on ties. */
export function isAllowedByRobots(rules: RobotsRules, pathAndQuery: string): boolean {
  let allowLength = -1;
  let disallowLength = -1;
  for (const pattern of rules.allow) {
    if (robotsPatternToRegExp(pattern).test(pathAndQuery)) {
      allowLength = Math.max(allowLength, pattern.length);
    }
  }
  for (const pattern of rules.disallow) {
    if (robotsPatternToRegExp(pattern).test(pathAndQuery)) {
      disallowLength = Math.max(disallowLength, pattern.length);
    }
  }
  return disallowLength < 0 || allowLength >= disallowLength;
}
