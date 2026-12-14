// answel geolocation Worker, served on geo.answel.com (#109).
// Returns the approximate location of the caller from the data Cloudflare already attaches to
// each request (`request.cf`). The visitor IP is not sent to any third party, and nothing is
// stored or logged here.
// Licensed under AGPL-3.0, like the rest of the repository.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Workspace-Id",
  "Access-Control-Max-Age": "86400",
};

// Codes Cloudflare uses when it does not know the country: XX (unknown), T1 (Tor).
const UNKNOWN_COUNTRY_CODES = new Set(["XX", "T1"]);

function countryName(code) {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function locationFromCf(cf) {
  const code = typeof cf?.country === "string" ? cf.country.toUpperCase() : null;
  const countryCode = code && !UNKNOWN_COUNTRY_CODES.has(code) ? code : null;
  return {
    city: (countryCode && cf?.city) || null,
    region: (countryCode && cf?.region) || null,
    country: countryCode ? countryName(countryCode) : null,
    countryCode,
  };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET" || new URL(request.url).pathname !== "/") {
      return new Response("Not found", { status: 404, headers: CORS_HEADERS });
    }
    return new Response(JSON.stringify(locationFromCf(request.cf)), {
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
      },
    });
  },
};
