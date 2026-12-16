// Guard on the requests the backend sends to addresses a customer, an API key holder or a
// visitor can choose (#267): the visitor agent's crawler, outgoing webhooks, OAuth client
// metadata documents. The backend runs on Convex Cloud, where the network cannot be filtered:
// every such request goes through `fetchPublic`, which refuses anything but https on the default
// port of a public host, resolves the host name (DNS over HTTPS, since the Convex runtime has no
// DNS lookup) and refuses it when one of its addresses is private, reserved or local, and follows
// redirects by hand, checking each address again.
//
// Residual limit (DNS rebinding): fetch resolves the name again when it connects, and the
// runtime offers no way to connect to the address checked (TLS needs the name). A name whose
// owner answers a public address to the check and a private one a moment later can still get
// through. The check stops every name that resolves to a private address the usual way.

/** Why an address is refused, for the logs and the messages shown to the customer. */
export type EgressRefusal =
  | "invalid_url"
  | "not_https"
  | "port"
  | "credentials"
  | "blocked_host"
  | "private_address"
  | "unresolved"
  | "too_many_redirects"
  | "not_allowed";

const REFUSAL_MESSAGES: Record<EgressRefusal, string> = {
  invalid_url: "the address is not a valid URL",
  not_https: "only https addresses are allowed",
  port: "only the default https port (443) is allowed",
  credentials: "the address must not contain a user name or password",
  blocked_host: "the host is local, private or reserved",
  private_address: "the host name points to a private, local or reserved network address",
  unresolved: "the host name could not be resolved",
  too_many_redirects: "too many redirects",
  not_allowed: "the address is outside what may be read",
};

export function describeEgressRefusal(reason: EgressRefusal): string {
  return REFUSAL_MESSAGES[reason];
}

export class EgressRefusedError extends Error {
  constructor(
    readonly reason: EgressRefusal,
    readonly url: string
  ) {
    super(`Address refused: ${describeEgressRefusal(reason)}`);
    this.name = "EgressRefusedError";
  }
}

// ---- Addresses ----

// Reserved IPv4 ranges (RFC 6890 and later): never a public host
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

/** A dotted-decimal IPv4 address as a number, or null. Other spellings are left to the URL parser. */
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

/** Whether a resolved address may be reached: anything that is not a public IP is refused. */
export function isBlockedAddress(address: string): boolean {
  const text = address.trim().toLowerCase();
  if (text.includes(":")) {
    const groups = parseIPv6(text);
    return groups === null || isBlockedIPv6(groups);
  }
  const ipv4 = parseIPv4(text);
  return ipv4 === null || isBlockedIPv4(ipv4);
}

function normalizeHost(hostname: string): string {
  // A trailing dot ("localhost.", "127.0.0.1.") names the same host
  return hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
}

function isIpLiteral(host: string): boolean {
  return host.includes(":") || parseIPv4(host) !== null;
}

/** Hosts never reached, from their name alone: local names, private, reserved and link-local addresses. */
export function isBlockedHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (!host) {
    return true;
  }
  if (isIpLiteral(host)) {
    return isBlockedAddress(host);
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

/** The refusal of an address from its text alone (no DNS): https, default port, no credentials, public host. */
export function urlRefusal(url: URL): EgressRefusal | null {
  if (url.protocol !== "https:") return "not_https";
  // The URL parser drops the default port: an explicit :443 is accepted, any other refused
  if (url.port !== "") return "port";
  if (url.username || url.password) return "credentials";
  if (isBlockedHost(url.hostname)) return "blocked_host";
  return null;
}

// ---- DNS ----

/** The IPv4 and IPv6 addresses of a host name; an empty list when the name does not exist. */
export type HostResolver = (hostname: string, signal?: AbortSignal) => Promise<string[]>;

// Cloudflare only (already a sub-processor, docs/juridique/sous-traitants.md): the second
// endpoint reaches the same service by IP when the name cannot be used
const DOH_ENDPOINTS = ["https://cloudflare-dns.com/dns-query", "https://1.1.1.1/dns-query"];
const DNS_TIMEOUT_MS = 5_000;
const DNS_TYPES = { A: 1, AAAA: 28 } as const;

type DohAnswer = { Status?: number; Answer?: Array<{ type?: number; data?: string }> };

async function queryDoh(
  fetchImpl: typeof fetch,
  endpoint: string,
  hostname: string,
  type: keyof typeof DNS_TYPES,
  signal: AbortSignal
): Promise<string[]> {
  const response = await fetchImpl(
    `${endpoint}?name=${encodeURIComponent(hostname)}&type=${type}`,
    { headers: { accept: "application/dns-json" }, signal }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`DNS over HTTPS answered ${response.status}`);
  }
  const answer = (await response.json()) as DohAnswer;
  // NXDOMAIN: the name does not exist
  if (answer.Status === 3) {
    return [];
  }
  if (answer.Status !== 0) {
    throw new Error(`DNS over HTTPS status ${String(answer.Status)}`);
  }
  // CNAME records of the chain are skipped: only the final addresses count
  return (answer.Answer ?? [])
    .filter((record) => record.type === DNS_TYPES[type] && typeof record.data === "string")
    .map((record) => record.data as string);
}

/** A resolver over DNS over HTTPS (JSON API of Cloudflare). Throws when no endpoint answers. */
export function createDohResolver(
  fetchImpl: typeof fetch = (input, init) => fetch(input, init)
): HostResolver {
  return async (hostname, signal) => {
    const timeout = signal ?? AbortSignal.timeout(DNS_TIMEOUT_MS);
    let lastError: unknown = new Error("No DNS over HTTPS endpoint");
    for (const endpoint of DOH_ENDPOINTS) {
      try {
        const [v4, v6] = await Promise.all([
          queryDoh(fetchImpl, endpoint, hostname, "A", timeout),
          queryDoh(fetchImpl, endpoint, hostname, "AAAA", timeout),
        ]);
        return [...v4, ...v6];
      } catch (error) {
        lastError = error;
        if (timeout.aborted) break;
      }
    }
    throw lastError;
  };
}

const defaultResolver = createDohResolver();
let activeResolver: HostResolver = defaultResolver;

/** Tests only: answer DNS lookups without the network. `null` restores DNS over HTTPS. */
export function setHostResolverForTests(resolver: HostResolver | null): void {
  activeResolver = resolver ?? defaultResolver;
}

/**
 * The refusal of an address, its host name resolved: every address of the name must be public,
 * and a name that cannot be resolved is refused (the check fails closed).
 */
export async function publicUrlRefusal(
  url: URL,
  signal?: AbortSignal
): Promise<EgressRefusal | null> {
  const refusal = urlRefusal(url);
  if (refusal) {
    return refusal;
  }
  const host = normalizeHost(url.hostname);
  if (isIpLiteral(host)) {
    return null;
  }
  let addresses: string[];
  try {
    addresses = await activeResolver(host, signal);
  } catch {
    return "unresolved";
  }
  if (addresses.length === 0) {
    return "unresolved";
  }
  return addresses.some(isBlockedAddress) ? "private_address" : null;
}

// ---- Requests ----

export type PublicFetchInit = RequestInit & {
  /** Redirects followed by hand, each target checked again. 0: a 3xx answer is returned as is. */
  maxRedirects?: number;
  /** An extra check on each address of the redirect chain (same origin, robots.txt...). */
  isAllowed?: (url: URL) => boolean;
};

export type PublicFetchResult = {
  response: Response;
  /** The address that answered, after the redirects followed. */
  url: string;
};

/**
 * fetch for addresses chosen by a customer, an API key holder or a visitor. Throws
 * `EgressRefusedError` before any request to a refused address (the first one or a redirect
 * target); network errors and timeouts are thrown as fetch throws them. Redirects are followed
 * with the same request, so only for GET. Timeouts and size limits stay with the caller, which
 * passes its `signal` (it also bounds the DNS lookup).
 */
export async function fetchPublic(
  input: string,
  init: PublicFetchInit = {}
): Promise<PublicFetchResult> {
  const { maxRedirects = 0, isAllowed, ...requestInit } = init;
  let current = input;
  for (let hop = 0; ; hop++) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new EgressRefusedError("invalid_url", current);
    }
    const refusal = await publicUrlRefusal(url, requestInit.signal ?? undefined);
    if (refusal) {
      throw new EgressRefusedError(refusal, current);
    }
    if (isAllowed && !isAllowed(url)) {
      throw new EgressRefusedError("not_allowed", current);
    }
    const response = await fetch(url.toString(), { ...requestInit, redirect: "manual" });
    const location = response.headers.get("location");
    const isRedirect = response.status >= 300 && response.status < 400 && location !== null;
    if (!isRedirect || maxRedirects === 0) {
      return { response, url: url.toString() };
    }
    await response.body?.cancel();
    if (hop >= maxRedirects) {
      throw new EgressRefusedError("too_many_redirects", current);
    }
    try {
      current = new URL(location, url).toString();
    } catch {
      throw new EgressRefusedError("invalid_url", location);
    }
  }
}
