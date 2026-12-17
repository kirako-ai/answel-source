// Response policy for the launch site Worker (answel.com).
// Licensed under AGPL-3.0, like the rest of the repository.

export const APEX_HOST = "answel.com";

// The marketing site is static. Third parties a page may call:
// - widget CDN and production Convex deployment (founder counter, support widget)
// - Google Tag Manager / GA4 / Google Ads (Consent Mode v2) and X Pixel (advertising consent only, #434).
//   pagead2.googlesyndication.com and ad.doubleclick.net receive the Consent Mode pings (ccm/collect) of the Google tag.
// HSTS stays on this host only: includeSubDomains on the apex would cover every
// answel.com subdomain.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' https://cdn.answel.com https://www.googletagmanager.com https://static.ads-twitter.com",
  "style-src 'self' 'unsafe-inline' https://cdn.answel.com",
  "img-src 'self' data: https://cdn.answel.com https://colorless-pigeon-374.convex.cloud https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://*.g.doubleclick.net https://ad.doubleclick.net https://pagead2.googlesyndication.com https://www.googleadservices.com https://static.ads-twitter.com https://analytics.twitter.com https://t.co",
  "font-src 'self' https://cdn.answel.com",
  "connect-src 'self' https://cdn.answel.com https://geo.answel.com https://api.answel.com https://colorless-pigeon-374.convex.cloud wss://colorless-pigeon-374.convex.cloud https://colorless-pigeon-374.convex.site wss://colorless-pigeon-374.convex.site https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://*.g.doubleclick.net https://ad.doubleclick.net https://pagead2.googlesyndication.com https://www.googleadservices.com https://analytics.twitter.com https://ads-api.twitter.com https://t.co",
  "frame-src https://www.googletagmanager.com https://*.g.doubleclick.net https://*.google.com",
].join("; ");

export const SECURITY_HEADERS = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

export const PREVIEW_ROBOTS = "User-agent: *\nDisallow: /\n";
export const PREVIEW_ROBOTS_HEADER = "noindex, nofollow";

/**
 * www.answel.com becomes the apex, same path and query, HTTPS.
 * @param {URL} url
 * @returns {URL | null}
 */
export function apexRedirect(url) {
  if (url.hostname !== `www.${APEX_HOST}`) return null;
  const dest = new URL(url.href);
  dest.protocol = "https:";
  dest.hostname = APEX_HOST;
  dest.port = "";
  return dest;
}

/**
 * @param {string} pathname
 * @param {string} contentType
 * @param {number} status
 */
const REVALIDATED = "public, max-age=0, must-revalidate";

export function cacheControl(pathname, contentType, status) {
  if (status >= 300 && status < 400) return "public, max-age=300";
  // Content-hashed by the Next.js build. Safe to keep for a year.
  if (pathname.startsWith("/_next/static/")) return "public, max-age=31536000, immutable";
  if (
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/llms.txt" ||
    pathname === "/llms-full.txt" ||
    pathname.endsWith("/feed.xml")
  ) {
    return "public, max-age=3600";
  }
  // HTML and the Next.js flight payloads next to it (.txt) change together on each deploy.
  if (
    contentType.toLowerCase().includes("text/html") ||
    pathname.endsWith(".txt") ||
    pathname.includes("/__next.")
  ) {
    return REVALIDATED;
  }
  if (/\.(?:svg|png|jpe?g|webp|gif|ico|woff2?)$/i.test(pathname)) return "public, max-age=86400";
  return REVALIDATED;
}

/**
 * @param {Response} response
 * @param {{ pathname: string, preview: boolean }} options
 */
export function applyHeaders(response, { pathname, preview }) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  headers.set(
    "Cache-Control",
    cacheControl(pathname, headers.get("content-type") ?? "", response.status),
  );
  if (preview) headers.set("X-Robots-Tag", PREVIEW_ROBOTS_HEADER);
  else headers.delete("X-Robots-Tag");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
