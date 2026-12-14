import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import {
  MAX_WEBSITE_PAGES_PER_WORKSPACE,
  MAX_WEBSITE_SOURCES_PER_WORKSPACE,
  WEBSITE_RECRAWL_INTERVAL_MS,
  normalizeSourceUrl,
} from "./lib/websiteCrawl";
import { getEffectiveWorkspaceAccess } from "./billing/access";
import { createError, throwNotFound } from "./utils/errors";

/**
 * Website and documentation addresses read by the visitor agent (#250). The crawl runs in
 * `websiteSourcesActions.crawl`; these functions hold the state and write its results.
 */

// A crawl still marked running after this long has died: it may be started again, and the
// daily task starts it again (a crawl stops itself after 8 minutes)
export const STALE_CRAWL_MS = 30 * 60 * 1000;
// A source cannot be read again by hand more often than this: we crawl other people's sites
export const MANUAL_RECRAWL_MIN_INTERVAL_MS = 60 * 60 * 1000;
const DELETE_BATCH = 100;
// The daily task starts this many crawls per run, spread out, then runs again for the rest
const RECRAWL_BATCH = 20;
const RECRAWL_SPACING_MS = 15_000;

export type WebsiteSourceSummary = {
  _id: Id<"websiteSources">;
  url: string;
  status: Doc<"websiteSources">["status"];
  pageCount: number;
  lastCrawledAt: number | null;
  lastError: string | null;
};

function summarize(source: Doc<"websiteSources">): WebsiteSourceSummary {
  return {
    _id: source._id,
    url: source.url,
    status: source.status,
    pageCount: source.pageCount,
    lastCrawledAt: source.lastCrawledAt ?? null,
    lastError: source.lastError ?? null,
  };
}

async function listWorkspaceSources(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<Doc<"websiteSources">[]> {
  return await ctx.db
    .query("websiteSources")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(MAX_WEBSITE_SOURCES_PER_WORKSPACE + 1);
}

export const list = authQuery({
  args: { workspaceId: v.id("workspaces") },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<WebsiteSourceSummary[]> => {
    return (await listWorkspaceSources(ctx, args.workspaceId)).map(summarize);
  },
});

function isCrawlRunning(source: Doc<"websiteSources">, now: number): boolean {
  return (
    source.status === "crawling" &&
    Boolean(source.crawlId) &&
    now - (source.crawlId ?? 0) < STALE_CRAWL_MS
  );
}

async function scheduleCrawl(
  ctx: MutationCtx,
  source: Doc<"websiteSources">,
  delayMs = 0
): Promise<void> {
  const now = Date.now();
  if (isCrawlRunning(source, now)) {
    return;
  }
  await ctx.db.patch(source._id, { status: "crawling", crawlId: now, updatedAt: now });
  await ctx.scheduler.runAfter(delayMs, internal.websiteSourcesActions.crawl, {
    sourceId: source._id,
    crawlId: now,
  });
}

export const add = authMutation({
  args: { workspaceId: v.id("workspaces"), url: v.string() },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<Id<"websiteSources">> => {
    const url = normalizeSourceUrl(args.url);
    if (!url) {
      throw createError("INVALID_INPUT", "Enter a public https address, like https://example.com");
    }
    const sources = await ctx.db
      .query("websiteSources")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(MAX_WEBSITE_SOURCES_PER_WORKSPACE + 1);
    if (sources.some((source) => source.url === url)) {
      throw createError("INVALID_INPUT", "This address is already added");
    }
    if (sources.length >= MAX_WEBSITE_SOURCES_PER_WORKSPACE) {
      throw createError(
        "INVALID_INPUT",
        `Up to ${MAX_WEBSITE_SOURCES_PER_WORKSPACE} addresses per workspace`
      );
    }
    const now = Date.now();
    const sourceId = await ctx.db.insert("websiteSources", {
      workspaceId: args.workspaceId,
      url,
      status: "pending",
      pageCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    const source = await ctx.db.get(sourceId);
    if (source) {
      await scheduleCrawl(ctx, source);
    }
    return sourceId;
  },
});

async function requireWorkspaceSource(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  sourceId: Id<"websiteSources">
): Promise<Doc<"websiteSources">> {
  const source = await ctx.db.get(sourceId);
  if (!source || source.workspaceId !== workspaceId) {
    throwNotFound("Website source");
  }
  return source;
}

export const recrawl = authMutation({
  args: { workspaceId: v.id("workspaces"), sourceId: v.id("websiteSources") },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<null> => {
    const source = await requireWorkspaceSource(ctx, args.workspaceId, args.sourceId);
    const now = Date.now();
    if (isCrawlRunning(source, now)) {
      return null;
    }
    const lastStart = Math.max(source.lastCrawledAt ?? 0, source.crawlId ?? 0);
    if (now - lastStart < MANUAL_RECRAWL_MIN_INTERVAL_MS) {
      const minutes = Math.ceil((lastStart + MANUAL_RECRAWL_MIN_INTERVAL_MS - now) / 60_000);
      throw createError(
        "INVALID_INPUT",
        `This address was read less than an hour ago. Try again in ${minutes} min`
      );
    }
    await scheduleCrawl(ctx, source);
    return null;
  },
});

/** Remove a source; its pages and chunks are deleted in batches right after. */
export const remove = authMutation({
  args: { workspaceId: v.id("workspaces"), sourceId: v.id("websiteSources") },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<null> => {
    const source = await requireWorkspaceSource(ctx, args.workspaceId, args.sourceId);
    await ctx.db.delete(source._id);
    await ctx.scheduler.runAfter(0, internal.websiteSources.deleteSourcePages, {
      sourceId: source._id,
    });
    return null;
  },
});

/** Pages and chunks of a removed source, in batches. */
export const deleteSourcePages = internalMutation({
  args: { sourceId: v.id("websiteSources") },
  handler: async (ctx, args): Promise<null> => {
    const budget = { left: DELETE_BATCH * 2 };
    const pages = await ctx.db
      .query("websitePages")
      .withIndex("by_source_and_url", (q) => q.eq("sourceId", args.sourceId))
      .take(DELETE_BATCH);
    for (const page of pages) {
      const remaining = await ctx.db
        .query("websitePageChunks")
        .withIndex("by_page", (q) => q.eq("pageId", page._id))
        .take(budget.left);
      for (const chunk of remaining) {
        await ctx.db.delete(chunk._id);
        budget.left--;
      }
      if (budget.left <= 0) {
        break;
      }
      await ctx.db.delete(page._id);
    }
    if (pages.length > 0) {
      await ctx.scheduler.runAfter(0, internal.websiteSources.deleteSourcePages, args);
    }
    return null;
  },
});

export type CrawlContext = {
  url: string;
  workspaceId: Id<"workspaces">;
  // Pages the source may still hold, after the other sources of the workspace
  pageBudget: number;
  readOnly: boolean;
} | null;

/** What a crawl needs, or null when the crawl is no longer the current one. */
export const getCrawlContext = internalQuery({
  args: { sourceId: v.id("websiteSources"), crawlId: v.number() },
  handler: async (ctx, args): Promise<CrawlContext> => {
    const source = await ctx.db.get(args.sourceId);
    if (!source || source.crawlId !== args.crawlId) {
      return null;
    }
    const others = (await listWorkspaceSources(ctx, source.workspaceId)).filter(
      (other) => other._id !== source._id
    );
    const usedElsewhere = others.reduce((sum, other) => sum + other.pageCount, 0);
    const { access } = await getEffectiveWorkspaceAccess(ctx, source.workspaceId);
    return {
      url: source.url,
      workspaceId: source.workspaceId,
      pageBudget: Math.max(0, MAX_WEBSITE_PAGES_PER_WORKSPACE - usedElsewhere),
      readOnly: access === "read_only",
    };
  },
});

/** Hash of a page already stored, to skip unchanged pages. */
export const getPageHash = internalQuery({
  args: { sourceId: v.id("websiteSources"), url: v.string() },
  handler: async (ctx, args): Promise<string | null> => {
    const page = await ctx.db
      .query("websitePages")
      .withIndex("by_source_and_url", (q) => q.eq("sourceId", args.sourceId).eq("url", args.url))
      .unique();
    return page?.contentHash ?? null;
  },
});

/** Mark an unchanged page as seen by this crawl. */
export const touchPage = internalMutation({
  args: { sourceId: v.id("websiteSources"), crawlId: v.number(), url: v.string() },
  handler: async (ctx, args): Promise<boolean> => {
    const source = await ctx.db.get(args.sourceId);
    if (!source || source.crawlId !== args.crawlId) {
      return false;
    }
    const page = await ctx.db
      .query("websitePages")
      .withIndex("by_source_and_url", (q) => q.eq("sourceId", args.sourceId).eq("url", args.url))
      .unique();
    if (!page) {
      return false;
    }
    await ctx.db.patch(page._id, { crawlId: args.crawlId });
    return true;
  },
});

/** Store a new or changed page with its embedded chunks. */
export const writePage = internalMutation({
  args: {
    sourceId: v.id("websiteSources"),
    crawlId: v.number(),
    url: v.string(),
    title: v.string(),
    contentHash: v.string(),
    chunks: v.array(v.object({ content: v.string(), embedding: v.array(v.float64()) })),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const source = await ctx.db.get(args.sourceId);
    if (!source || source.crawlId !== args.crawlId) {
      return false;
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("websitePages")
      .withIndex("by_source_and_url", (q) => q.eq("sourceId", args.sourceId).eq("url", args.url))
      .unique();
    let pageId: Id<"websitePages">;
    if (existing) {
      const oldChunks = await ctx.db
        .query("websitePageChunks")
        .withIndex("by_page", (q) => q.eq("pageId", existing._id))
        .take(50);
      for (const chunk of oldChunks) {
        await ctx.db.delete(chunk._id);
      }
      await ctx.db.patch(existing._id, {
        title: args.title,
        contentHash: args.contentHash,
        chunkCount: args.chunks.length,
        crawlId: args.crawlId,
        updatedAt: now,
      });
      pageId = existing._id;
    } else {
      pageId = await ctx.db.insert("websitePages", {
        workspaceId: source.workspaceId,
        sourceId: source._id,
        url: args.url,
        title: args.title,
        contentHash: args.contentHash,
        chunkCount: args.chunks.length,
        crawlId: args.crawlId,
        updatedAt: now,
      });
    }
    for (const [chunkIndex, chunk] of args.chunks.entries()) {
      await ctx.db.insert("websitePageChunks", {
        workspaceId: source.workspaceId,
        sourceId: source._id,
        pageId,
        url: args.url,
        title: args.title,
        chunkIndex,
        content: chunk.content,
        embedding: chunk.embedding,
      });
    }
    return true;
  },
});

/** Pages a source holds, whatever crawl read them. */
async function countSourcePages(ctx: MutationCtx, sourceId: Id<"websiteSources">): Promise<number> {
  const pages = await ctx.db
    .query("websitePages")
    .withIndex("by_source_and_url", (q) => q.eq("sourceId", sourceId))
    .take(MAX_WEBSITE_PAGES_PER_WORKSPACE * 2);
  return pages.length;
}

/**
 * End of a crawl. A complete crawl removes, in batches, the pages it did not see, then the
 * source is ready. A partial one (error, deadline, read-only workspace) or one that found
 * nothing keeps every page: a passing failure never empties the agent's knowledge.
 */
export const finishCrawl = internalMutation({
  args: {
    sourceId: v.id("websiteSources"),
    crawlId: v.number(),
    pageCount: v.number(),
    complete: v.boolean(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<null> => {
    const source = await ctx.db.get(args.sourceId);
    if (!source || source.crawlId !== args.crawlId) {
      return null;
    }
    if (!args.complete || args.pageCount === 0) {
      const now = Date.now();
      const pageCount = await countSourcePages(ctx, source._id);
      await ctx.db.patch(source._id, {
        status: pageCount > 0 ? "ready" : "error",
        pageCount,
        lastCrawledAt: now,
        lastError: args.error,
        updatedAt: now,
      });
      return null;
    }
    const budget = { left: DELETE_BATCH * 2 };
    let finished = true;
    // Pages of older crawls: their crawlId is lower than the current one
    const stale = await ctx.db
      .query("websitePages")
      .withIndex("by_source_and_crawl_id", (q) =>
        q.eq("sourceId", args.sourceId).lt("crawlId", args.crawlId)
      )
      .take(DELETE_BATCH);
    for (const page of stale) {
      const chunks = await ctx.db
        .query("websitePageChunks")
        .withIndex("by_page", (q) => q.eq("pageId", page._id))
        .take(budget.left);
      for (const chunk of chunks) {
        await ctx.db.delete(chunk._id);
        budget.left--;
      }
      if (budget.left <= 0) {
        finished = false;
        break;
      }
      await ctx.db.delete(page._id);
    }
    if (!finished || stale.length === DELETE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.websiteSources.finishCrawl, args);
      return null;
    }
    const now = Date.now();
    await ctx.db.patch(source._id, {
      status: "ready",
      pageCount: args.pageCount,
      lastCrawledAt: now,
      lastError: args.error,
      updatedAt: now,
    });
    return null;
  },
});

/**
 * Daily task: sources not read for a week are read again, and crawls that died (still marked
 * running after `STALE_CRAWL_MS`, first crawls included) are started again. Crawls start spread
 * out, a batch at a time; the task runs again while sources are due. A read-only workspace is
 * not crawled: its sources wait another week.
 */
export const scheduleDueRecrawls = internalMutation({
  args: {},
  handler: async (ctx): Promise<number> => {
    const now = Date.now();
    const dueBefore = now - WEBSITE_RECRAWL_INTERVAL_MS;
    const due: Doc<"websiteSources">[] = [];
    for (const status of ["ready", "error"] as const) {
      due.push(
        ...(await ctx.db
          .query("websiteSources")
          .withIndex("by_status_and_last_crawled_at", (q) =>
            q.eq("status", status).lt("lastCrawledAt", dueBefore)
          )
          .take(RECRAWL_BATCH - due.length))
      );
    }
    due.push(
      ...(await ctx.db
        .query("websiteSources")
        .withIndex("by_status_and_crawl_id", (q) =>
          q.eq("status", "crawling").lt("crawlId", now - STALE_CRAWL_MS)
        )
        .take(RECRAWL_BATCH - due.length))
    );

    let scheduled = 0;
    for (const source of due) {
      const { access } = await getEffectiveWorkspaceAccess(ctx, source.workspaceId);
      if (access === "read_only") {
        await ctx.db.patch(source._id, {
          status: source.pageCount > 0 ? "ready" : "error",
          lastCrawledAt: now,
          lastError: "Workspace is read-only",
          updatedAt: now,
        });
        continue;
      }
      await scheduleCrawl(ctx, source, scheduled * RECRAWL_SPACING_MS);
      scheduled++;
    }
    if (due.length >= RECRAWL_BATCH) {
      await ctx.scheduler.runAfter(
        Math.max(scheduled, 1) * RECRAWL_SPACING_MS,
        internal.websiteSources.scheduleDueRecrawls,
        {}
      );
    }
    return scheduled;
  },
});

export type WebsiteChunk = {
  id: Id<"websitePageChunks">;
  url: string;
  title: string;
  content: string;
};

/** Chunks found by the vector search, for the visitor agent's knowledge. */
export const getChunksByIds = internalQuery({
  args: { ids: v.array(v.id("websitePageChunks")) },
  handler: async (ctx, args): Promise<WebsiteChunk[]> => {
    const chunks = await Promise.all(args.ids.map((id) => ctx.db.get(id)));
    return chunks.flatMap((chunk) =>
      chunk ? [{ id: chunk._id, url: chunk.url, title: chunk.title, content: chunk.content }] : []
    );
  },
});
