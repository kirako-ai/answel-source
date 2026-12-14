import { v } from "convex/values";
import { embedMany } from "ai";
import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { createEmbeddingClient } from "./lib/aiProviders";
import { DEFAULT_CONTENT_EMBEDDING_MODEL } from "./lib/embeddingModels";
import {
  ALLOW_ALL_ROBOTS,
  MAX_PAGE_BYTES,
  extractLinks,
  extractPageText,
  extractTitle,
  hashText,
  isAllowedByRobots,
  isFetchableUrl,
  isNoIndex,
  normalizePageUrl,
  parseRobotsTxt,
  parseSitemap,
  splitPageIntoChunks,
  type RobotsRules,
} from "./lib/websiteCrawl";
import { readErrorMessage } from "./utils/errors";

// Reading a customer's website or documentation for the visitor agent (#250).
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const MAX_CHILD_SITEMAPS = 5;
const CONCURRENCY = 4;
// An action stops after 10 minutes: the crawl ends cleanly before, keeping what it read
export const CRAWL_DEADLINE_MS = 8 * 60 * 1000;
// The product token is what robots.txt groups match (`User-agent: answel`)
const USER_AGENT = "answel/1.0 (+https://answel.com)";

type FetchedText = { url: string; body: string; contentType: string };
// "unreachable": network error, timeout or server error; "missing": 4xx; "refused": a blocked
// address, a disallowed path or an unexpected content type
type FetchResult =
  | { ok: true; page: FetchedText }
  | { ok: false; reason: "unreachable" | "missing" | "refused" };

type FetchOptions = {
  // Checked on the response headers, before the body is downloaded
  acceptContentType: (contentType: string) => boolean;
  // Checked on each address of the redirect chain
  isAllowed?: (url: URL) => boolean;
};

const isHtml = (contentType: string) =>
  /^\s*(text\/html|application\/xhtml\+xml)\b/i.test(contentType);
const isXmlOrText = (contentType: string) =>
  contentType === "" || /\b(xml|text\/plain)\b/i.test(contentType);
const isText = (contentType: string) => contentType === "" || /^\s*text\//i.test(contentType);

/**
 * GET a public https address, following redirects by hand so that none leads to a private host,
 * another port or a path robots.txt disallows. Bodies over the size cap are cut, bodies of an
 * unexpected type are not downloaded.
 */
export async function fetchPublicText(url: string, options: FetchOptions): Promise<FetchResult> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = new URL(current);
    if (!isFetchableUrl(parsed) || (options.isAllowed && !options.isAllowed(parsed))) {
      return { ok: false, reason: "refused" };
    }
    let response: Response;
    try {
      response = await fetch(current, {
        redirect: "manual",
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xml;q=0.9,text/plain;q=0.8",
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      return { ok: false, reason: "unreachable" };
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) {
        return { ok: false, reason: "unreachable" };
      }
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return {
        ok: false,
        reason: response.status >= 400 && response.status < 500 ? "missing" : "unreachable",
      };
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!options.acceptContentType(contentType)) {
      await response.body.cancel();
      return { ok: false, reason: "refused" };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        body += decoder.decode(value, { stream: true });
        if (bytes >= MAX_PAGE_BYTES) {
          await reader.cancel();
          break;
        }
      }
    } catch {
      return { ok: false, reason: "unreachable" };
    }
    return { ok: true, page: { url: current, body, contentType } };
  }
  return { ok: false, reason: "unreachable" };
}

/**
 * The robots.txt rules for answel (RFC 9309): a missing file allows everything, a file that
 * cannot be read (server error, timeout) allows nothing, so null stops the crawl.
 */
async function loadRobotsRules(origin: string): Promise<RobotsRules | null> {
  const result = await fetchPublicText(`${origin}/robots.txt`, { acceptContentType: isText });
  if (result.ok) {
    return parseRobotsTxt(result.page.body);
  }
  return result.reason === "unreachable" ? null : ALLOW_ALL_ROBOTS;
}

/** Page addresses from the sitemap of the source's site, under the source's path. */
async function discoverFromSitemap(
  sourceUrl: string,
  limit: number,
  isAllowed: (url: URL) => boolean
): Promise<string[]> {
  const origin = new URL(sourceUrl).origin;
  const fetchXml = async (url: string) => {
    const result = await fetchPublicText(url, { acceptContentType: isXmlOrText, isAllowed });
    return result.ok ? result.page : null;
  };
  const root = await fetchXml(`${origin}/sitemap.xml`);
  if (!root || !/<(urlset|sitemapindex)\b/i.test(root.body)) {
    return [];
  }
  const parsed = parseSitemap(root.body);
  const pageUrls: string[] = [];
  const sitemaps = parsed.isIndex ? parsed.urls.slice(0, MAX_CHILD_SITEMAPS) : [];
  if (!parsed.isIndex) {
    pageUrls.push(...parsed.urls);
  }
  for (const sitemapUrl of sitemaps) {
    let child: URL;
    try {
      child = new URL(sitemapUrl, origin);
    } catch {
      continue;
    }
    if (child.origin !== origin) continue;
    const fetched = await fetchXml(child.toString());
    if (fetched) {
      pageUrls.push(...parseSitemap(fetched.body).urls);
    }
  }
  const kept = new Set<string>();
  for (const candidate of pageUrls) {
    const url = normalizePageUrl(candidate, origin, sourceUrl);
    if (url && isAllowed(new URL(url))) kept.add(url);
    if (kept.size >= limit) break;
  }
  return [...kept];
}

type PageResult = { url: string; title: string; text: string; links: string[] };

async function readPage(
  url: string,
  sourceUrl: string,
  isAllowed: (url: URL) => boolean
): Promise<PageResult | null> {
  const result = await fetchPublicText(url, { acceptContentType: isHtml, isAllowed });
  if (!result.ok) {
    return null;
  }
  const fetched = result.page;
  // A redirect may leave the source: such a page is not kept
  const finalUrl = normalizePageUrl(fetched.url, fetched.url, sourceUrl);
  if (!finalUrl || isNoIndex(fetched.body)) {
    return null;
  }
  return {
    url: finalUrl,
    title: extractTitle(fetched.body, finalUrl),
    text: extractPageText(fetched.body),
    links: extractLinks(fetched.body, fetched.url, sourceUrl).filter((link) =>
      isAllowed(new URL(link))
    ),
  };
}

async function storePage(
  ctx: ActionCtx,
  sourceId: Id<"websiteSources">,
  crawlId: number,
  page: PageResult
): Promise<boolean> {
  const chunks = splitPageIntoChunks(page.text);
  if (chunks.length === 0) {
    return false;
  }
  const contentHash = hashText(`${page.title}\n${page.text}`);
  const storedHash = await ctx.runQuery(internal.websiteSources.getPageHash, {
    sourceId,
    url: page.url,
  });
  if (storedHash === contentHash) {
    return await ctx.runMutation(internal.websiteSources.touchPage, {
      sourceId,
      crawlId,
      url: page.url,
    });
  }
  const { embeddings } = await embedMany({
    model: createEmbeddingClient().embedding(DEFAULT_CONTENT_EMBEDDING_MODEL),
    values: chunks.map((chunk) => `${page.title}\n\n${chunk}`),
  });
  return await ctx.runMutation(internal.websiteSources.writePage, {
    sourceId,
    crawlId,
    url: page.url,
    title: page.title,
    contentHash,
    chunks: chunks.map((content, index) => ({ content, embedding: embeddings[index] })),
  });
}

/**
 * Read a source: its sitemap when there is one, otherwise the links followed from its address,
 * up to the workspace's page budget, within robots.txt. Unchanged pages are not embedded again.
 * A crawl stopped by an error or by its deadline ends partially: the pages it did not reach
 * are kept, so the agent's knowledge never shrinks because of a passing failure.
 */
export const crawl = internalAction({
  args: { sourceId: v.id("websiteSources"), crawlId: v.number() },
  handler: async (ctx, args): Promise<null> => {
    const context = await ctx.runQuery(internal.websiteSources.getCrawlContext, args);
    if (!context) {
      return null;
    }
    if (context.readOnly) {
      await ctx.runMutation(internal.websiteSources.finishCrawl, {
        ...args,
        pageCount: 0,
        complete: false,
        error: "Workspace is read-only",
      });
      return null;
    }

    const deadline = Date.now() + CRAWL_DEADLINE_MS;
    const budget = context.pageBudget;
    let stored = 0;
    let error: string | undefined;
    let complete = false;
    try {
      const origin = new URL(context.url).origin;
      const robots = await loadRobotsRules(origin);
      if (!robots) {
        throw new Error("The robots.txt of the site could not be read. Try again later");
      }
      const isAllowed = (url: URL) =>
        url.origin !== origin || isAllowedByRobots(robots, `${url.pathname}${url.search}`);
      if (!isAllowed(new URL(context.url))) {
        throw new Error("robots.txt does not allow answel to read this address");
      }

      const queue = budget > 0 ? await discoverFromSitemap(context.url, budget, isAllowed) : [];
      const fromSitemap = queue.length > 0;
      if (!fromSitemap && budget > 0) {
        queue.push(context.url);
      }
      const seen = new Set(queue);
      // Pages read, stored or not: following links stops at twice the budget
      let visited = 0;
      const tooLong = "The crawl took too long: the pages read so far are kept";
      const run = { failure: null as unknown, timedOut: false };
      while (queue.length > 0 && stored < budget && visited < budget * 2) {
        if (Date.now() >= deadline) {
          throw new Error(tooLong);
        }
        const batch = queue.splice(0, Math.min(CONCURRENCY * 2, budget - stored));
        visited += batch.length;
        // Every worker is awaited, even after a failure, so that the count is right
        await runPool(batch, async (url) => {
          if (run.failure !== null || stored >= budget) return;
          if (Date.now() >= deadline) {
            run.timedOut = true;
            return;
          }
          try {
            const page = await readPage(url, context.url, isAllowed);
            if (!page || stored >= budget) return;
            if (await storePage(ctx, args.sourceId, args.crawlId, page)) {
              stored++;
            }
            if (!fromSitemap) {
              for (const link of page.links) {
                if (!seen.has(link)) {
                  seen.add(link);
                  queue.push(link);
                }
              }
            }
          } catch (caught) {
            run.failure ??= caught;
          }
        });
        if (run.failure !== null) {
          throw run.failure;
        }
        if (run.timedOut) {
          throw new Error(tooLong);
        }
      }
      complete = true;
      if (stored === 0) {
        error =
          budget === 0
            ? "Page limit of the workspace reached"
            : "No readable page found at this address";
      }
    } catch (caught) {
      error = readErrorMessage(caught, "The site could not be read").slice(0, 500);
    }

    await ctx.runMutation(internal.websiteSources.finishCrawl, {
      ...args,
      pageCount: stored,
      complete,
      error,
    });
    return null;
  },
});

async function runPool<T>(items: T[], worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        await worker(item);
      }
    })
  );
}
