import { defineTable } from "convex/server";
import { v } from "convex/values";
import { audienceRulesValidator } from "../validators";
import { helpCenterLanguageValidator } from "../lib/helpCenterLanguages";

export const helpCenterTables = {
  // Custom domain of a workspace's public help center, a Cloudflare for SaaS custom hostname
  // (#190). One per workspace; a hostname belongs to one workspace at most.
  helpCenterCustomDomains: defineTable({
    workspaceId: v.id("workspaces"),
    hostname: v.string(),
    // Unset while the hostname is being registered with Cloudflare
    cloudflareId: v.optional(v.string()),
    // Cloudflare's hostname status and certificate status, as returned by its API
    status: v.string(),
    sslStatus: v.string(),
    // DNS records the customer creates: the CNAME, and TXT records when Cloudflare returns some
    records: v.array(
      v.object({
        purpose: v.union(v.literal("routing"), v.literal("ownership"), v.literal("certificate")),
        type: v.union(v.literal("CNAME"), v.literal("TXT")),
        name: v.string(),
        value: v.string(),
      })
    ),
    verificationErrors: v.array(v.string()),
    lastCheckedAt: v.optional(v.number()),
    activatedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_hostname", ["hostname"]),

  collections: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    parentId: v.optional(v.id("collections")),
    importSourceId: v.optional(v.id("helpCenterImportSources")),
    importPath: v.optional(v.string()),
    order: v.number(),
    // Names and descriptions in the other help center languages (#189). The fields above are
    // the workspace's default help center language.
    translations: v.optional(
      v.array(
        v.object({
          language: helpCenterLanguageValidator,
          name: v.string(),
          description: v.optional(v.string()),
        })
      )
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_slug", ["workspaceId", "slug"])
    .index("by_parent", ["workspaceId", "parentId"])
    .index("by_workspace_import_source", ["workspaceId", "importSourceId"])
    .index("by_import_source_path", ["importSourceId", "importPath"]),

  // Help Center - Articles
  articles: defineTable({
    workspaceId: v.id("workspaces"),
    collectionId: v.optional(v.id("collections")),
    folderId: v.optional(v.id("contentFolders")),
    title: v.string(),
    slug: v.string(),
    content: v.string(),
    widgetLargeScreen: v.optional(v.boolean()),
    visibility: v.optional(v.union(v.literal("public"), v.literal("internal"))),
    status: v.union(v.literal("draft"), v.literal("published"), v.literal("archived")),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Last change of the title or content, to tell outdated translations apart (#189).
    // Missing on articles not edited since: `updatedAt` stands in.
    contentUpdatedAt: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    authorId: v.optional(v.id("users")),
    audienceRules: v.optional(audienceRulesValidator),
    importSourceId: v.optional(v.id("helpCenterImportSources")),
    importPath: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    legacyInternalArticleId: v.optional(v.id("internalArticles")),
    legacyFolderId: v.optional(v.id("contentFolders")),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_and_collection", ["workspaceId", "collectionId"])
    .index("by_folder", ["folderId"])
    .index("by_slug", ["workspaceId", "slug"])
    .index("by_slug_only", ["slug"])
    .index("by_status", ["workspaceId", "status"])
    .index("by_visibility", ["workspaceId", "visibility"])
    .index("by_workspace_import_source", ["workspaceId", "importSourceId"])
    .index("by_import_source_path", ["importSourceId", "importPath"])
    .index("by_legacy_internal_article", ["legacyInternalArticleId"]),

  // Help Center - Article translations (#189). The article itself is the version in the
  // workspace's default help center language; each row is one other language.
  articleTranslations: defineTable({
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    language: helpCenterLanguageValidator,
    title: v.string(),
    // Unique per workspace and language: help.answel.com/<identifier>/<language>/articles/<slug>
    slug: v.string(),
    content: v.string(),
    status: v.union(v.literal("draft"), v.literal("published")),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Last change of the title or content.
    contentUpdatedAt: v.number(),
    publishedAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_article_and_language", ["articleId", "language"])
    .index("by_workspace_and_language_and_slug", ["workspaceId", "language", "slug"])
    .index("by_workspace_and_language_and_status", ["workspaceId", "language", "status"]),

  // Help Center - Article Assets
  articleAssets: defineTable({
    workspaceId: v.id("workspaces"),
    articleId: v.optional(v.id("articles")),
    importSourceId: v.optional(v.id("helpCenterImportSources")),
    importPath: v.optional(v.string()),
    storageId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    size: v.number(),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_article", ["articleId"])
    .index("by_workspace_article", ["workspaceId", "articleId"])
    .index("by_import_source", ["importSourceId"])
    .index("by_import_source_path", ["importSourceId", "importPath"]),

  // Help Center - Import Sources
  helpCenterImportSources: defineTable({
    workspaceId: v.id("workspaces"),
    sourceKey: v.string(),
    sourceName: v.string(),
    rootCollectionId: v.optional(v.id("collections")),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastImportedAt: v.optional(v.number()),
    lastImportRunId: v.optional(v.string()),
    lastImportedFileCount: v.optional(v.number()),
    lastImportedCollectionCount: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_source_key", ["workspaceId", "sourceKey"])
    .index("by_workspace_updated_at", ["workspaceId", "updatedAt"]),

  // Help Center - Import Deletion History
  helpCenterImportArchives: defineTable({
    workspaceId: v.id("workspaces"),
    sourceId: v.id("helpCenterImportSources"),
    importRunId: v.string(),
    entityType: v.union(v.literal("article"), v.literal("collection")),
    importPath: v.string(),
    parentPath: v.optional(v.string()),
    name: v.string(),
    content: v.optional(v.string()),
    status: v.optional(
      v.union(v.literal("draft"), v.literal("published"), v.literal("archived"))
    ),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    deletedAt: v.number(),
    restoredAt: v.optional(v.number()),
  })
    .index("by_workspace_deleted_at", ["workspaceId", "deletedAt"])
    .index("by_workspace_source", ["workspaceId", "sourceId"])
    .index("by_workspace_source_run", ["workspaceId", "sourceId", "importRunId"]),

  // Help Center - Article Feedback. One vote per voter and article: `voterKey` is
  // "v:<visitorId>" from the widget or "h:<random key>" from the public help center.
  articleFeedback: defineTable({
    articleId: v.id("articles"),
    helpful: v.boolean(),
    visitorId: v.optional(v.id("visitors")),
    voterKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_article", ["articleId"])
    .index("by_visitor", ["visitorId"])
    .index("by_article_and_voter_key", ["articleId", "voterKey"]),

  // Help Center statistics (#192). Days are UTC "YYYY-MM-DD" keys. One row per article and
  // day with activity; `by_workspace` covers (workspaceId, day) and serves the export too.
  articleDailyStats: defineTable({
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    day: v.string(),
    views: v.number(),
    helpful: v.number(),
    notHelpful: v.number(),
  })
    .index("by_article_and_day", ["articleId", "day"])
    .index("by_workspace", ["workspaceId", "day"]),

  // All-time counters of an article, read by the public vote summary
  articleStatsTotals: defineTable({
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    views: v.number(),
    helpful: v.number(),
    notHelpful: v.number(),
  })
    .index("by_article", ["articleId"])
    .index("by_workspace", ["workspaceId"]),

  // Marks a view already counted for a viewer, article and day. Purged after two days.
  articleViewMarks: defineTable({
    workspaceId: v.id("workspaces"),
    articleId: v.id("articles"),
    viewerKey: v.string(),
    visitorId: v.optional(v.id("visitors")),
    day: v.string(),
  })
    .index("by_article_and_viewer_key_and_day", ["articleId", "viewerKey", "day"])
    .index("by_day", ["day"])
    .index("by_workspace", ["workspaceId"])
    .index("by_visitor", ["visitorId"]),

  // Help center and widget searches, aggregated per normalized query and day. Not linked to
  // any visitor. Purged after the 90-day reporting window.
  helpCenterSearchDaily: defineTable({
    workspaceId: v.id("workspaces"),
    day: v.string(),
    query: v.string(),
    searches: v.number(),
    zeroResultSearches: v.number(),
  })
    .index("by_workspace", ["workspaceId", "day"])
    .index("by_workspace_and_day_and_query", ["workspaceId", "day", "query"])
    .index("by_day", ["day"]),

  // Snippets (Saved Replies)
  snippets: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    content: v.string(),
    shortcut: v.optional(v.string()),
    folderId: v.optional(v.id("contentFolders")),
    createdAt: v.number(),
    updatedAt: v.number(),
    createdBy: v.optional(v.id("users")),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_shortcut", ["workspaceId", "shortcut"])
    .index("by_folder", ["folderId"]),
};
