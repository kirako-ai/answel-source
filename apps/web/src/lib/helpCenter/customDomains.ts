import { NextResponse } from "next/server";
import { runServerQuery, serverQueryRef } from "@/lib/convex/server";

/**
 * Convex lookups of the help center custom domains (#190), called by the middleware. Answers
 * are kept in memory for a minute, so a page view does not wait on Convex each time. A failed
 * lookup is not kept and returns `undefined`: the request is then served as before.
 */

const RESOLVE_HOSTNAME_REF = serverQueryRef<{ hostname: string }, { helpCenterSlug: string } | null>(
  "helpCenterDomains:resolveHostname"
);
const GET_ACTIVE_DOMAIN_REF = serverQueryRef<
  { helpCenterSlug: string },
  { hostname: string } | null
>("helpCenterDomains:getActiveDomain");

export const CUSTOM_DOMAIN_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 1000;

type CacheEntry = { value: string | null; expiresAt: number };

const hostCache = new Map<string, CacheEntry>();
const identifierCache = new Map<string, CacheEntry>();

async function cached(
  cache: Map<string, CacheEntry>,
  key: string,
  load: () => Promise<string | null>
): Promise<string | null | undefined> {
  const now = Date.now();
  const entry = cache.get(key);
  if (entry && entry.expiresAt > now) {
    return entry.value;
  }
  try {
    const value = await load();
    if (cache.size >= MAX_CACHE_ENTRIES) {
      cache.clear();
    }
    cache.set(key, { value, expiresAt: now + CUSTOM_DOMAIN_CACHE_TTL_MS });
    return value;
  } catch (error) {
    console.error("[help-center] custom domain lookup failed", error);
    return undefined;
  }
}

/**
 * Help center identifier served at this host when it is an active custom domain, null when it
 * is not (unknown or still being set up), undefined when the lookup failed.
 */
export async function lookupCustomDomainIdentifier(
  host: string
): Promise<string | null | undefined> {
  const hostname = host.trim().toLowerCase().replace(/:\d+$/, "");
  return await cached(hostCache, hostname, async () => {
    const result = await runServerQuery(RESOLVE_HOSTNAME_REF, { hostname });
    return result?.helpCenterSlug ?? null;
  });
}

/** Active custom domain of a help center, for the redirect from its shared address. */
export async function lookupActiveCustomDomain(identifier: string): Promise<string | null> {
  const hostname = await cached(identifierCache, identifier, async () => {
    const result = await runServerQuery(GET_ACTIVE_DOMAIN_REF, { helpCenterSlug: identifier });
    return result?.hostname ?? null;
  });
  return hostname ?? null;
}

const PENDING_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Help center being set up</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#fafafa;color:#18181b}
main{max-width:28rem;padding:2rem;text-align:center}
h1{font-size:1.25rem;font-weight:600;margin:0 0 .75rem}
p{margin:0;color:#52525b;line-height:1.5}
</style>
</head>
<body>
<main>
<h1>This help center is being set up</h1>
<p>This domain is being connected to its help center. It usually takes a few minutes. Please come back shortly.</p>
</main>
</body>
</html>`;

/**
 * Page served on a host outside answel's domain that is not an active custom domain (#190),
 * for example while its certificate is being issued. 503 with Retry-After: temporary for
 * visitors and search engines.
 */
export function pendingCustomDomainResponse(): NextResponse {
  return new NextResponse(PENDING_PAGE_HTML, {
    status: 503,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": "300",
    },
  });
}

/** Tests only. */
export function clearCustomDomainCache(): void {
  hostCache.clear();
  identifierCache.clear();
}
