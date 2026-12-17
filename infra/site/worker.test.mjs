import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker from "./index.mjs";
import { cacheControl } from "./headers.mjs";

function config(name) {
  return readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
}

function assets(routes) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const hit = routes[url.pathname];
      if (!hit) {
        return new Response("<html><head></head><body>missing</body></html>", {
          status: 404,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response(hit.body, { status: hit.status ?? 200, headers: hit.headers });
    },
  };
}

const site = assets({
  "/pricing": {
    body: "<html><head></head><body>pricing</body></html>",
    headers: { "content-type": "text/html; charset=utf-8" },
  },
  "/robots.txt": {
    body: "User-agent: *\nAllow: /\nSitemap: https://answel.com/sitemap.xml\n",
    headers: { "content-type": "text/plain; charset=utf-8" },
  },
  "/_next/static/chunks/app.js": {
    body: "console.log(1)",
    headers: { "content-type": "application/javascript" },
  },
});

test("www redirects to the apex and keeps the path", async () => {
  const response = await worker.fetch(new Request("https://www.answel.com/pricing?plan=founder"), {
    ASSETS: assets({}),
  });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("Location"), "https://answel.com/pricing?plan=founder");
  assert.equal(response.headers.get("X-Robots-Tag"), null);
  assert.match(response.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
});

test("production pages are indexable and carry security and cache headers", async () => {
  const response = await worker.fetch(new Request("https://answel.com/pricing"), { ASSETS: site });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<html><head></head><body>pricing</body></html>");
  assert.equal(response.headers.get("X-Robots-Tag"), null);
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.equal(response.headers.get("Strict-Transport-Security"), "max-age=31536000");
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
  assert.doesNotMatch(response.headers.get("Strict-Transport-Security") ?? "", /includeSubDomains/);
});

test("production robots.txt is the export, not a disallow-all", async () => {
  const response = await worker.fetch(new Request("https://answel.com/robots.txt"), { ASSETS: site });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Allow: \//);
  assert.equal(response.headers.get("X-Robots-Tag"), null);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=3600");
});

test("hashed assets stay cacheable for a year", async () => {
  const response = await worker.fetch(new Request("https://answel.com/_next/static/chunks/app.js"), {
    ASSETS: site,
  });
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
});

test("a missing page keeps the 404 from the asset binding", async () => {
  const response = await worker.fetch(new Request("https://answel.com/missing"), { ASSETS: site });
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
});

test("preview answers are not indexable", async () => {
  const page = await worker.fetch(new Request("https://answel-site-preview.example.workers.dev/pricing"), {
    ASSETS: site,
    SITE_PREVIEW: "1",
  });
  assert.equal(page.headers.get("X-Robots-Tag"), "noindex, nofollow");

  const robots = await worker.fetch(
    new Request("https://answel-site-preview.example.workers.dev/robots.txt"),
    { ASSETS: site, SITE_PREVIEW: "1" },
  );
  assert.equal(robots.status, 200);
  assert.equal(await robots.text(), "User-agent: *\nDisallow: /\n");
  assert.equal(robots.headers.get("X-Robots-Tag"), "noindex, nofollow");
});

test("other methods are refused", async () => {
  const response = await worker.fetch(new Request("https://answel.com/pricing", { method: "POST" }), {
    ASSETS: site,
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "GET, HEAD");
});

test("cache durations", () => {
  assert.equal(cacheControl("/sitemap.xml", "application/xml", 200), "public, max-age=3600");
  assert.equal(
    cacheControl("/subprocessors/feed.xml", "application/rss+xml", 200),
    "public, max-age=3600",
  );
  assert.equal(cacheControl("/og.png", "image/png", 200), "public, max-age=86400");
  assert.equal(cacheControl("/pricing.txt", "text/plain", 200), "public, max-age=0, must-revalidate");
  assert.equal(cacheControl("/pricing/", "", 308), "public, max-age=300");
});

test("launch config takes the apex and www, and does not force noindex", () => {
  const launch = config("wrangler.launch.jsonc");
  assert.match(launch, /"pattern": "answel.com"/);
  assert.match(launch, /"pattern": "www.answel.com"/);
  assert.match(launch, /"workers_dev": false/);
  assert.match(launch, /"preview_urls": false/);
  assert.doesNotMatch(launch, /SITE_PREVIEW/);
});

test("preview config has no custom domain and stays noindex", () => {
  const preview = config("wrangler.preview.jsonc");
  assert.match(preview, /"name": "answel-site-preview"/);
  assert.match(preview, /"workers_dev": true/);
  assert.match(preview, /"SITE_PREVIEW": "1"/);
  assert.doesNotMatch(preview, /custom_domain/);
  assert.doesNotMatch(preview, /answel\.com"/);
});

test("CSP allows Google Tag Manager, GA4/Ads and X Pixel without script wildcards", async () => {
  const response = await worker.fetch(new Request("https://answel.com/pricing"), { ASSETS: site });
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  const scriptSrc = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("script-src "));
  assert.ok(scriptSrc, "script-src directive must exist");
  assert.match(scriptSrc, /https:\/\/www\.googletagmanager\.com/);
  assert.match(scriptSrc, /https:\/\/static\.ads-twitter\.com/);
  assert.doesNotMatch(scriptSrc, /\*/);
  assert.doesNotMatch(scriptSrc, /unsafe-eval/);
  assert.match(csp, /connect-src [^;]*https:\/\/api\.answel\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/analytics\.twitter\.com/);
  // Consent Mode pings (ccm/collect) sent by the Google tag: blocked before the #434 fix.
  for (const host of ["pagead2.googlesyndication.com", "ad.doubleclick.net", "www.google.com"]) {
    const escaped = host.replace(/\./g, "\\.");
    assert.match(csp, new RegExp(`connect-src [^;]*https://${escaped}`));
    assert.match(csp, new RegExp(`img-src [^;]*https://${escaped}`));
  }
});
