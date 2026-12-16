import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockEmbedMany = vi.fn();

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  embedMany: (args: { values: string[] }) => mockEmbedMany(args),
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: vi.fn(() => ({ embedding: () => ({}) })),
}));

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import {
  extractLinks,
  extractPageText,
  extractTitle,
  isAllowedByRobots,
  normalizePageUrl,
  normalizeSourceUrl,
  parseRobotsTxt,
  parseSitemap,
  splitPageIntoChunks,
} from "../convex/lib/websiteCrawl";
import { startWorkspaceTrial } from "../convex/billing/access";
import { isBlockedHost, setHostResolverForTests } from "../convex/lib/egressGuard";

/** Website and documentation of the customer, read for the visitor agent (#250). */

const modules = import.meta.glob("../convex/**/*.ts");

describe("crawl helpers", () => {
  it("accepts public https addresses only", () => {
    expect(normalizeSourceUrl("acme.example")).toBe("https://acme.example/");
    expect(normalizeSourceUrl("https://docs.acme.example/guide?x=1#top")).toBe(
      "https://docs.acme.example/guide"
    );
    expect(normalizeSourceUrl("http://acme.example")).toBeNull();
    expect(normalizeSourceUrl("https://user:pass@acme.example")).toBeNull();
    expect(normalizeSourceUrl("https://acme.example:8443")).toBeNull();
    expect(normalizeSourceUrl("https://localhost")).toBeNull();
    expect(normalizeSourceUrl("https://192.168.1.10")).toBeNull();
    expect(normalizeSourceUrl("https://169.254.169.254/latest")).toBeNull();
    expect(normalizeSourceUrl("https://[::1]")).toBeNull();
    expect(normalizeSourceUrl("not a url")).toBeNull();
  });

  it("blocks private and local hosts", () => {
    expect(isBlockedHost("10.0.0.1")).toBe(true);
    expect(isBlockedHost("172.20.1.1")).toBe(true);
    expect(isBlockedHost("intranet")).toBe(true);
    expect(isBlockedHost("api.internal")).toBe(true);
    expect(isBlockedHost("8.8.8.8")).toBe(false);
    expect(isBlockedHost("acme.example")).toBe(false);
  });

  it("blocks reserved addresses, whatever their spelling", () => {
    for (const host of [
      "localhost.",
      "127.0.0.1.",
      "api.internal.",
      "[::7f00:1]",
      "[::ffff:7f00:1]",
      "[::]",
      "[64:ff9b::7f00:1]",
      "[fe80::1]",
      "[febf::1]",
      "[fec0::1]",
      "[ff02::1]",
      "[fd00::1]",
      "[2001:db8::1]",
      "[2001::1]",
      "[2002:7f00:1::1]",
      "198.18.0.1",
      "198.19.255.255",
      "192.0.0.8",
      "192.0.2.1",
      "203.0.113.9",
      "100.64.0.1",
      "240.0.0.1",
      "255.255.255.255",
      "1.2.3",
    ]) {
      expect(isBlockedHost(host), host).toBe(true);
    }
    for (const host of ["acme.example.", "[2606:4700:4700::1111]", "1.1.1.1", "198.20.0.1"]) {
      expect(isBlockedHost(host), host).toBe(false);
    }
    // The URL parser turns other spellings into these forms
    expect(normalizeSourceUrl("https://0x7f.1/")).toBeNull();
    expect(normalizeSourceUrl("https://[::ffff:127.0.0.1]/")).toBeNull();
    expect(normalizeSourceUrl("https://localhost./")).toBeNull();
  });

  it("reads the robots.txt group of answel, otherwise the * group", () => {
    const robots = parseRobotsTxt(
      "User-agent: *\nDisallow: /\n\nUser-agent: answel\nUser-agent: other\nDisallow: /private\nAllow: /private/faq$\nDisallow: /*.php\n"
    );
    expect(isAllowedByRobots(robots, "/")).toBe(true);
    expect(isAllowedByRobots(robots, "/private/plans")).toBe(false);
    expect(isAllowedByRobots(robots, "/private/faq")).toBe(true);
    expect(isAllowedByRobots(robots, "/private/faq/more")).toBe(false);
    expect(isAllowedByRobots(robots, "/index.php?x=1")).toBe(false);
    const generic = parseRobotsTxt("User-agent: *\nDisallow: /admin\nDisallow:\n");
    expect(isAllowedByRobots(generic, "/admin/x")).toBe(false);
    expect(isAllowedByRobots(generic, "/pricing")).toBe(true);
    expect(isAllowedByRobots(parseRobotsTxt(""), "/anything")).toBe(true);
  });

  it("keeps the links of the same site, under the source's path, that are pages", () => {
    const html = `<a href="/docs/start">Start</a><a href='guide#install'>Guide</a>
      <a href="https://other.example/docs/x">Other</a><a href="/blog/post">Blog</a>
      <a href="/docs/file.pdf">PDF</a><a href="mailto:a@b.c">Mail</a><a href=/docs/faq?ref=nav>FAQ</a>`;
    expect(extractLinks(html, "https://acme.example/docs/", "https://acme.example/docs/")).toEqual([
      "https://acme.example/docs/start",
      "https://acme.example/docs/guide",
      "https://acme.example/docs/faq",
    ]);
    expect(
      normalizePageUrl(
        "http://acme.example/docs/a",
        "https://acme.example/",
        "https://acme.example/docs/"
      )
    ).toBeNull();
  });

  it("reads sitemaps and sitemap indexes", () => {
    expect(
      parseSitemap(
        `<urlset><url><loc>https://acme.example/</loc></url><url><loc> https://acme.example/pricing </loc></url></urlset>`
      )
    ).toEqual({ urls: ["https://acme.example/", "https://acme.example/pricing"], isIndex: false });
    expect(
      parseSitemap(
        `<sitemapindex><sitemap><loc>https://acme.example/s1.xml</loc></sitemap></sitemapindex>`
      ).isIndex
    ).toBe(true);
  });

  it("extracts the main text and the title, without navigation or scripts", () => {
    const html = `<html><head><title>Pricing &amp; plans</title></head><body>
      <nav><a href="/">Home</a></nav><header>Menu</header>
      <main><h1>Pricing</h1><p>29 per month.</p><script>track()</script></main>
      <footer>Legal</footer></body></html>`;
    expect(extractTitle(html, "fallback")).toBe("Pricing & plans");
    expect(extractPageText(html)).toBe("Pricing\n\n29 per month.");
  });

  it("cuts long pages into a bounded number of chunks", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${"word ".repeat(60)}`).join(
      "\n\n"
    );
    const chunks = splitPageIntoChunks(text, 1500, 8);
    expect(chunks).toHaveLength(8);
    expect(chunks.every((chunk) => chunk.length <= 1500)).toBe(true);
    expect(splitPageIntoChunks("   ")).toEqual([]);
  });
});

type Site = Record<string, { status?: number; body?: string; location?: string; type?: string }>;

function stubSite(site: Site) {
  const requested: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      requested.push(input);
      const page = site[input];
      if (!page) {
        return new Response("not found", { status: 404 });
      }
      return new Response(page.body ?? "", {
        status: page.status ?? 200,
        headers: {
          "content-type": page.type ?? "text/html; charset=utf-8",
          ...(page.location ? { location: page.location } : {}),
        },
      });
    })
  );
  return requested;
}

function page(title: string, body: string, links: string[] = []): string {
  return `<html><head><title>${title}</title></head><body><main><p>${body}</p>${links
    .map((link) => `<a href="${link}">${link}</a>`)
    .join("")}</main></body></html>`;
}

describe("website sources", () => {
  let t: ReturnType<typeof convexTest>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    process.env.OPENAI_API_KEY = "test-openai-key";
    mockEmbedMany.mockReset();
    mockEmbedMany.mockImplementation(async ({ values }: { values: string[] }) => ({
      embeddings: values.map(() => Array.from({ length: 1536 }, () => 0.01)),
    }));
    t = convexTest(schema, modules);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function seed() {
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
      const userId = await ctx.db.insert("users", {
        email: "owner@example.com",
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      const authSessionId = await ctx.db.insert("authSessions", {
        userId,
        expirationTime: now + 3_600_000,
      });
      return { workspaceId, userId, authSessionId };
    });
    return {
      workspaceId: ids.workspaceId,
      admin: t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` }),
    };
  }

  // A source read more than an hour ago, so that it may be read again by hand
  async function ageSource(sourceId: string) {
    await t.run(async (ctx) => {
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      await ctx.db.patch(sourceId as never, { lastCrawledAt: twoHoursAgo, crawlId: twoHoursAgo });
    });
  }

  async function crawlNow(sourceId: string) {
    const source = await t.run(async (ctx) => await ctx.db.get(sourceId as never));
    const crawlId = (source as { crawlId: number }).crawlId;
    await t.action(internal.websiteSourcesActions.crawl, { sourceId: sourceId as never, crawlId });
  }

  it("refuses private addresses, duplicates and more than 5 sources", async () => {
    const { workspaceId, admin } = await seed();
    await expect(
      admin.mutation(api.websiteSources.add, { workspaceId, url: "https://127.0.0.1" })
    ).rejects.toThrow(/public https/);
    await admin.mutation(api.websiteSources.add, { workspaceId, url: "acme.example" });
    await expect(
      admin.mutation(api.websiteSources.add, { workspaceId, url: "https://acme.example/" })
    ).rejects.toThrow(/already/);
    for (const n of [1, 2, 3, 4]) {
      await admin.mutation(api.websiteSources.add, { workspaceId, url: `docs${n}.acme.example` });
    }
    await expect(
      admin.mutation(api.websiteSources.add, { workspaceId, url: "docs9.acme.example" })
    ).rejects.toThrow(/Up to 5/);
  });

  it("refuses a source whose name points to a private address, and redirects to one (#267)", async () => {
    const { workspaceId, admin } = await seed();
    setHostResolverForTests(async (hostname) =>
      hostname === "rebound.example" ? ["127.0.0.1"] : ["93.184.215.14"]
    );
    const requested = stubSite({});
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://rebound.example",
    });
    await crawlNow(sourceId);
    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source.lastError).toBe(
      "answel only reads public sites: the host name points to a private, local or reserved network address"
    );
    expect(requested).toHaveLength(0);

    // A public page that redirects to a name pointing inside: the target is never requested
    const other = stubSite({
      "https://acme.example/": { body: page("Home", "Hello.", ["/moved"]) },
      "https://acme.example/moved": { status: 302, location: "https://rebound.example/admin" },
    });
    const publicId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(publicId);
    expect(other).not.toContain("https://rebound.example/admin");
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages.map((p) => p.url)).toEqual(["https://acme.example/"]);
  });

  it("follows the links of the site, stores and embeds the pages, then skips unchanged ones", async () => {
    const { workspaceId, admin } = await seed();
    stubSite({
      "https://acme.example/": { body: page("Home", "Acme helps bakeries.", ["/pricing", "/old"]) },
      "https://acme.example/pricing": { body: page("Pricing", "29 per month.", ["/"]) },
      "https://acme.example/old": { status: 301, location: "http://10.0.0.5/admin" },
    });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);

    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source).toMatchObject({ status: "ready", pageCount: 2, lastError: null });
    const chunks = await t.run(async (ctx) => await ctx.db.query("websitePageChunks").collect());
    expect(chunks.map((chunk) => chunk.url).sort()).toEqual([
      "https://acme.example/",
      "https://acme.example/pricing",
    ]);
    expect(chunks.find((chunk) => chunk.url.endsWith("/pricing"))?.content).toContain(
      "29 per month."
    );
    expect(mockEmbedMany).toHaveBeenCalledTimes(2);

    // Second reading: the home page is unchanged, pricing is gone
    stubSite({
      "https://acme.example/": { body: page("Home", "Acme helps bakeries.", ["/pricing", "/old"]) },
    });
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });
    await crawlNow(sourceId);

    expect(mockEmbedMany).toHaveBeenCalledTimes(2);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages.map((p) => p.url)).toEqual(["https://acme.example/"]);
    const remaining = await t.run(async (ctx) => await ctx.db.query("websitePageChunks").collect());
    expect(remaining).toHaveLength(1);
    const [after] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(after.pageCount).toBe(1);
  });

  it("reads the sitemap when there is one", async () => {
    const { workspaceId, admin } = await seed();
    const requested = stubSite({
      "https://acme.example/sitemap.xml": {
        type: "application/xml",
        body: `<urlset><url><loc>https://acme.example/docs/a</loc></url><url><loc>https://acme.example/blog/b</loc></url></urlset>`,
      },
      "https://acme.example/docs/a": { body: page("A", "Doc A.") },
      "https://acme.example/blog/b": { body: page("B", "Blog B.") },
    });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example/docs/",
    });
    await crawlNow(sourceId);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    // Only the pages under the source's path
    expect(pages.map((p) => p.url)).toEqual(["https://acme.example/docs/a"]);
    expect(requested).not.toContain("https://acme.example/blog/b");
  });

  it("keeps the last good pages when the site cannot be read", async () => {
    const { workspaceId, admin } = await seed();
    stubSite({ "https://acme.example/": { body: page("Home", "Hello.") } });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    stubSite({});
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });
    await crawlNow(sourceId);

    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source).toMatchObject({ status: "ready", pageCount: 1 });
    expect(source.lastError).toMatch(/No readable page/);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages).toHaveLength(1);
  });

  it("removes the pages of a removed source", async () => {
    const { workspaceId, admin } = await seed();
    stubSite({ "https://acme.example/": { body: page("Home", "Hello.") } });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    await admin.mutation(api.websiteSources.remove, { workspaceId, sourceId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => ({
      pages: await ctx.db.query("websitePages").collect(),
      chunks: await ctx.db.query("websitePageChunks").collect(),
    }));
    expect(left).toEqual({ pages: [], chunks: [] });
  });

  it("refuses a manual reading less than an hour after the last one", async () => {
    const { workspaceId, admin } = await seed();
    stubSite({ "https://acme.example/": { body: page("Home", "Hello.") } });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    await expect(
      admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId })
    ).rejects.toThrow(/less than an hour ago/);
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });
    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source.status).toBe("crawling");
  });

  it("follows robots.txt and never follows a redirect to another port", async () => {
    const { workspaceId, admin } = await seed();
    const requested = stubSite({
      "https://acme.example/robots.txt": {
        type: "text/plain",
        body: "User-agent: *\nDisallow: /\n\nUser-agent: answel\nDisallow: /private\n",
      },
      "https://acme.example/": {
        body: page("Home", "Hello.", ["/private/plans", "/team", "/moved"]),
      },
      "https://acme.example/private/plans": { body: page("Plans", "Secret.") },
      "https://acme.example/team": { body: page("Team", "We are five.") },
      "https://acme.example/moved": { status: 302, location: "https://acme.example:8443/admin" },
    });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    expect(requested).not.toContain("https://acme.example/private/plans");
    expect(requested.some((url) => url.includes(":8443"))).toBe(false);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages.map((p) => p.url).sort()).toEqual([
      "https://acme.example/",
      "https://acme.example/team",
    ]);
  });

  it("stops when robots.txt cannot be read, keeping the pages", async () => {
    const { workspaceId, admin } = await seed();
    stubSite({ "https://acme.example/": { body: page("Home", "Hello.") } });
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    stubSite({
      "https://acme.example/robots.txt": { status: 503 },
      "https://acme.example/": { body: page("Home", "Changed.") },
    });
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });
    await crawlNow(sourceId);
    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source).toMatchObject({ status: "ready", pageCount: 1 });
    expect(source.lastError).toMatch(/robots\.txt/);
  });

  it("does not download a page whose type is not html", async () => {
    const { workspaceId, admin } = await seed();
    let pdfBodyRead = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        if (input === "https://acme.example/") {
          return new Response(page("Home", "Hello.", ["/brochure"]), {
            headers: { "content-type": "text/html" },
          });
        }
        if (input === "https://acme.example/brochure") {
          const body = new ReadableStream(
            {
              pull(controller) {
                pdfBodyRead = true;
                controller.enqueue(new TextEncoder().encode("%PDF"));
                controller.close();
              },
            },
            { highWaterMark: 0 }
          );
          return new Response(body, { headers: { "content-type": "application/pdf" } });
        }
        return new Response("", { status: 404 });
      })
    );
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    expect(pdfBodyRead).toBe(false);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages.map((p) => p.url)).toEqual(["https://acme.example/"]);
  });

  it("ends partially on an error: pages not reached are kept and counted", async () => {
    const { workspaceId, admin } = await seed();
    const site = {
      "https://acme.example/": { body: page("Home", "Hello.", ["/pricing", "/docs"]) },
      "https://acme.example/pricing": { body: page("Pricing", "29 per month.") },
      "https://acme.example/docs": { body: page("Docs", "Install it.") },
    };
    stubSite(site);
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    expect((await admin.query(api.websiteSources.list, { workspaceId }))[0].pageCount).toBe(3);

    // The home page changed and its embedding fails: the crawl stops there
    stubSite({
      ...site,
      "https://acme.example/": { body: page("Home", "Changed.", ["/pricing", "/docs"]) },
    });
    mockEmbedMany.mockRejectedValue(new Error("Embedding service unavailable"));
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });
    await crawlNow(sourceId);

    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source).toMatchObject({ status: "ready", pageCount: 3 });
    expect(source.lastError).toMatch(/Embedding service unavailable/);
    const pages = await t.run(async (ctx) => await ctx.db.query("websitePages").collect());
    expect(pages).toHaveLength(3);
  });

  it("ends partially at its deadline, keeping what it did not reach", async () => {
    const { workspaceId, admin } = await seed();
    const site = {
      "https://acme.example/": { body: page("Home", "Hello.", ["/pricing", "/docs"]) },
      "https://acme.example/pricing": { body: page("Pricing", "29 per month.") },
      "https://acme.example/docs": { body: page("Docs", "Install it.") },
    };
    stubSite(site);
    const sourceId = await admin.mutation(api.websiteSources.add, {
      workspaceId,
      url: "https://acme.example",
    });
    await crawlNow(sourceId);
    await ageSource(sourceId);
    await admin.mutation(api.websiteSources.recrawl, { workspaceId, sourceId });

    // Reading the home page takes the whole time of the crawl
    const realNow = Date.now.bind(Date);
    let offset = 0;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + offset);
    const fetchStub = vi.fn(async (input: string) => {
      if (input === "https://acme.example/") offset += 9 * 60 * 1000;
      const entry = site[input as keyof typeof site];
      return entry
        ? new Response(entry.body, { headers: { "content-type": "text/html" } })
        : new Response("", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchStub);
    await crawlNow(sourceId);
    vi.mocked(Date.now).mockRestore();

    expect(fetchStub.mock.calls.map(([url]) => url)).not.toContain("https://acme.example/pricing");
    const [source] = await admin.query(api.websiteSources.list, { workspaceId });
    expect(source).toMatchObject({ status: "ready", pageCount: 3 });
    expect(source.lastError).toMatch(/took too long/);
  });

  it("the daily task restarts dead crawls and is not blocked by read-only workspaces", async () => {
    const previousStripeKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    try {
      const longAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
      const ids = await t.run(async (ctx) => {
        const now = Date.now();
        const readOnlyId = await ctx.db.insert("workspaces", { name: "Old", createdAt: now });
        const subscriptionId = await startWorkspaceTrial(ctx, readOnlyId, now);
        await ctx.db.patch(subscriptionId, {
          status: "trial_expired",
          trialEndsAt: now - 1000,
          readOnlySince: now - 1000,
        });
        const activeId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
        await startWorkspaceTrial(ctx, activeId, now);
        // More due sources in the read-only workspace than one batch
        for (let n = 0; n < 25; n++) {
          await ctx.db.insert("websiteSources", {
            workspaceId: readOnlyId,
            url: `https://old${n}.example/`,
            status: "ready",
            pageCount: 1,
            crawlId: longAgo,
            lastCrawledAt: longAgo - n,
            createdAt: longAgo,
            updatedAt: longAgo,
          });
        }
        const dueId = await ctx.db.insert("websiteSources", {
          workspaceId: activeId,
          url: "https://acme.example/",
          status: "ready",
          pageCount: 1,
          crawlId: longAgo,
          lastCrawledAt: longAgo + 1000,
          createdAt: longAgo,
          updatedAt: longAgo,
        });
        // A first crawl that died before ending
        const deadId = await ctx.db.insert("websiteSources", {
          workspaceId: activeId,
          url: "https://docs.acme.example/",
          status: "crawling",
          pageCount: 0,
          crawlId: now - 31 * 60 * 1000,
          createdAt: now,
          updatedAt: now,
        });
        return { dueId, deadId };
      });

      // First run: 20 read-only sources pushed back a week, then it runs again for the rest
      await t.mutation(internal.websiteSources.scheduleDueRecrawls, {});
      let scheduled = 0;
      for (let run = 0; run < 3; run++) {
        scheduled += await t.mutation(internal.websiteSources.scheduleDueRecrawls, {});
      }
      expect(scheduled).toBe(2);
      const after = await t.run(async (ctx) => ({
        due: await ctx.db.get(ids.dueId),
        dead: await ctx.db.get(ids.deadId),
        readOnly: (await ctx.db.query("websiteSources").collect()).filter((source) =>
          source.url.startsWith("https://old")
        ),
      }));
      expect(after.due?.status).toBe("crawling");
      expect(after.dead?.crawlId).toBeGreaterThan(Date.now() - 60_000);
      expect(after.readOnly.every((source) => (source.lastCrawledAt ?? 0) > longAgo + 1000)).toBe(
        true
      );
    } finally {
      if (previousStripeKey === undefined) {
        delete process.env.STRIPE_SECRET_KEY;
      } else {
        process.env.STRIPE_SECRET_KEY = previousStripeKey;
      }
    }
  });
});
