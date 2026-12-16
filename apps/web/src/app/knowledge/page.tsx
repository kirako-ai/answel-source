"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Copy, ExternalLink, FileText, Folder, Plus, Search, Zap } from "lucide-react";
import {
  Badge,
  buttonVariants,
  DataTableShell,
  EmptyState,
  Input,
  PageHeader,
  SkeletonCard,
  SkeletonRows,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  toast,
  type BadgeDotColor,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getUncategorizedCollectionLabel } from "@answel/types";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";
import { buildPublicHelpCenterUrl } from "@/lib/helpCenter/routing";
import { HelpCenterAccessSection } from "@/app/settings/HelpCenterAccessSection";

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };

type KnowledgeArticle = {
  _id: string;
  title: string;
  status: "draft" | "published" | "archived";
  visibility?: "public" | "internal";
  updatedAt: number;
  collectionId?: Id<"collections">;
};

type KnowledgeCollection = {
  _id: Id<"collections">;
  name: string;
  description?: string;
  articleCount?: number;
};

type KnowledgeSnippet = {
  _id: Id<"snippets">;
  name: string;
  content: string;
  shortcut?: string;
};

type KnowledgeWorkspace = {
  _id: Id<"workspaces">;
  helpCenterSlug?: string;
  helpCenterDefaultLanguage?: "en" | "fr" | "es" | "de";
  helpCenterAccessPolicy?: "public" | "restricted";
} | null;

const PUBLIC_ARTICLES_REF = webQueryRef<
  WorkspaceArgs & { visibility: "public" | "internal" },
  KnowledgeArticle[]
>("articles:list");
const COLLECTIONS_REF = webQueryRef<WorkspaceArgs, KnowledgeCollection[]>(
  "collections:listHierarchy"
);
const SNIPPETS_REF = webQueryRef<WorkspaceArgs, KnowledgeSnippet[]>("snippets:list");
const WORKSPACE_REF = webQueryRef<{ id: Id<"workspaces"> }, KnowledgeWorkspace>("workspaces:get");
const UPDATE_POLICY_REF = webMutationRef<WorkspaceArgs & { policy: "public" | "restricted" }, null>(
  "workspaces:updateHelpCenterAccessPolicy"
);

const TABS = ["articles", "collections", "internal", "snippets", "site"] as const;
type KnowledgeTab = (typeof TABS)[number];

function isKnowledgeTab(value: string | null): value is KnowledgeTab {
  return TABS.some((tab) => tab === value);
}

function articleDot(status: KnowledgeArticle["status"]): BadgeDotColor {
  return status === "published" ? "open" : "neutral";
}

function CountPill({ count }: { count: number | undefined }): React.JSX.Element | null {
  if (count === undefined) return null;
  return (
    <span
      aria-hidden="true"
      className="rounded bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-muted-foreground"
    >
      {count}
    </span>
  );
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function SearchInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}): React.JSX.Element {
  return (
    <div className="relative w-full max-w-xs">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search"
        aria-label={label}
        className="pl-9"
      />
    </div>
  );
}

const ARTICLE_STATUSES = ["all", "published", "draft", "archived"] as const;
type ArticleStatusFilter = (typeof ARTICLE_STATUSES)[number];

const STATUS_FILTER_LABEL: Record<ArticleStatusFilter, string> = {
  all: "All",
  published: "Published",
  draft: "Draft",
  archived: "Archived",
};

function ArticlesTable({
  articles,
  collections,
  visibility,
}: {
  articles: KnowledgeArticle[] | undefined;
  collections: KnowledgeCollection[] | undefined;
  visibility: "public" | "internal";
}): React.JSX.Element {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ArticleStatusFilter>("all");
  const isInternal = visibility === "internal";

  const collectionNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const collection of collections ?? []) {
      map.set(collection._id, collection.name);
    }
    return map;
  }, [collections]);

  const statusCounts = useMemo(() => {
    const counts: Record<ArticleStatusFilter, number> = {
      all: articles?.length ?? 0,
      published: 0,
      draft: 0,
      archived: 0,
    };
    for (const article of articles ?? []) {
      counts[article.status] += 1;
    }
    return counts;
  }, [articles]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (articles ?? []).filter(
      (article) =>
        (statusFilter === "all" || article.status === statusFilter) &&
        (query === "" || article.title.toLowerCase().includes(query))
    );
  }, [articles, search, statusFilter]);

  const createHref = isInternal ? "/knowledge/internal/new" : "/articles?create=public";
  const editHref = (id: string) => (isInternal ? `/knowledge/internal/${id}` : `/articles/${id}`);

  if (articles === undefined) {
    return <SkeletonRows rows={6} />;
  }

  if (articles.length === 0) {
    return (
      <EmptyState
        icon={<FileText />}
        title={isInternal ? "No internal docs yet" : "No articles yet"}
        description={
          isInternal
            ? "Internal docs are only visible to your team and your AI Agent, never in the public Help Center."
            : "Write your first article to power the Help Center and your AI Agent."
        }
        action={
          <Link href={createHref} className={buttonVariants()}>
            {isInternal ? "New Internal Doc" : "New Article"}
          </Link>
        }
      />
    );
  }

  return (
    <DataTableShell
      toolbar={
        <>
          <SearchInput
            value={search}
            onChange={setSearch}
            label={isInternal ? "Search internal docs" : "Search articles"}
          />
          <div
            className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-border/50 bg-surface-2/90 p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/0.28)]"
            role="group"
            aria-label="Filter by status"
          >
            {ARTICLE_STATUSES.map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150",
                    active
                      ? "border-primary/50 bg-background text-foreground shadow-[0_0_16px_-6px_rgb(92_225_230/0.75),inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-primary/40"
                      : "border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"
                  )}
                >
                  {active ? <span aria-hidden="true" className="glow-dot-ai" /> : null}
                  {STATUS_FILTER_LABEL[status]}
                  <span
                    className={cn(
                      "font-mono text-[10px] tabular-nums",
                      active ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    {statusCounts[status]}
                  </span>
                </button>
              );
            })}
          </div>
          <Link
            href="/articles"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")}
          >
            Open full manager
          </Link>
        </>
      }
      footer={
        <span className="font-mono tabular-nums">
          {visible.length} / {articles.length}
        </span>
      }
    >
      <table>
        <thead>
          <tr>
            <th>Title</th>
            <th>Status</th>
            {isInternal ? null : <th>Collection</th>}
            <th className="text-right">Updated</th>
          </tr>
        </thead>
        <tbody>
          {visible.length === 0 ? (
            <tr>
              <td
                colSpan={isInternal ? 3 : 4}
                className="py-8 text-center text-sm text-muted-foreground"
              >
                No articles match this filter.
              </td>
            </tr>
          ) : null}
          {visible.map((article) => (
            <tr key={article._id} className="terminal-card-interactive">
              <td className="max-w-[28rem] truncate">
                <Link href={editHref(article._id)} className="font-medium hover:underline">
                  {article.title || "Untitled"}
                </Link>
              </td>
              <td>
                <Badge variant="status" dotColor={articleDot(article.status)}>
                  {article.status}
                </Badge>
              </td>
              {isInternal ? null : (
                <td className="text-muted-foreground">
                  {article.collectionId
                    ? (collectionNames.get(article.collectionId) ??
                      getUncategorizedCollectionLabel())
                    : getUncategorizedCollectionLabel()}
                </td>
              )}
              <td className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                {formatDate(article.updatedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableShell>
  );
}

function CollectionsTable({
  collections,
}: {
  collections: KnowledgeCollection[] | undefined;
}): React.JSX.Element {
  if (collections === undefined) {
    return <SkeletonRows rows={5} />;
  }
  if (collections.length === 0) {
    return (
      <EmptyState
        icon={<Folder />}
        title="No collections yet"
        description="Group your articles into collections to make the Help Center easier to browse."
        action={
          <Link href="/articles/collections" className={buttonVariants()}>
            Manage collections
          </Link>
        }
      />
    );
  }
  return (
    <DataTableShell
      toolbar={
        <Link
          href="/articles/collections"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")}
        >
          Manage collections
        </Link>
      }
    >
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Description</th>
            <th className="text-right">Articles</th>
          </tr>
        </thead>
        <tbody>
          {collections.map((collection) => (
            <tr key={collection._id} className="terminal-card-interactive">
              <td className="font-medium">{collection.name}</td>
              <td className="max-w-[28rem] truncate text-muted-foreground">
                {collection.description || "-"}
              </td>
              <td className="text-right font-mono text-xs tabular-nums">
                {collection.articleCount ?? 0}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableShell>
  );
}

function SnippetsTable({
  snippets,
}: {
  snippets: KnowledgeSnippet[] | undefined;
}): React.JSX.Element {
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (snippets ?? []).filter(
      (snippet) =>
        query === "" ||
        snippet.name.toLowerCase().includes(query) ||
        snippet.content.toLowerCase().includes(query)
    );
  }, [snippets, search]);

  if (snippets === undefined) {
    return <SkeletonRows rows={5} />;
  }
  if (snippets.length === 0) {
    return (
      <EmptyState
        icon={<Zap />}
        title="No snippets yet"
        description="Save replies you send often and insert them in the inbox with a /shortcut."
        action={
          <Link href="/snippets" className={buttonVariants()}>
            New snippet
          </Link>
        }
      />
    );
  }
  return (
    <DataTableShell
      toolbar={
        <>
          <SearchInput value={search} onChange={setSearch} label="Search snippets" />
          <Link
            href="/snippets"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")}
          >
            Manage snippets
          </Link>
        </>
      }
    >
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Shortcut</th>
            <th>Content</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((snippet) => (
            <tr key={snippet._id} className="terminal-card-interactive">
              <td className="font-medium">{snippet.name}</td>
              <td>
                {snippet.shortcut ? (
                  <Badge variant="status" dotColor="ai">
                    /{snippet.shortcut.replace(/^\//, "")}
                  </Badge>
                ) : (
                  <span className="font-mono text-xs text-muted-foreground">-</span>
                )}
              </td>
              <td className="max-w-[32rem] truncate text-muted-foreground">{snippet.content}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableShell>
  );
}

function HelpCenterPreviewCard({
  workspaceName,
  publicUrl,
  policy,
  publishedCount,
  collectionCount,
}: {
  workspaceName: string;
  publicUrl: string | null;
  policy: "public" | "restricted";
  publishedCount: number | undefined;
  collectionCount: number | undefined;
}): React.JSX.Element {
  const isPublic = policy === "public";

  const handleCopy = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Help Center URL copied");
    } catch {
      toast.error("Could not copy the URL");
    }
  };

  return (
    <div
      className="terminal-card mb-5 overflow-hidden rounded-2xl"
      data-testid="help-center-preview-card"
    >
      <div className="flex items-center gap-3 border-b border-border/60 bg-surface-2/60 px-3 py-2">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
        </div>
        <div className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-background px-3 py-1 font-mono text-xs text-muted-foreground">
          {publicUrl ?? "Set a Help Center address below"}
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!publicUrl}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Copy URL
        </button>
        {publicUrl ? (
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ size: "sm" }), "gap-1.5")}
          >
            Open
            <span aria-hidden="true">↗</span>
          </a>
        ) : null}
      </div>

      <div className="terminal-dot-grid px-6 py-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <div className="flex items-center gap-2">
            <span className="label-mono text-muted-foreground">{workspaceName}</span>
            <Badge variant="status" dotColor={isPublic ? "open" : "snoozed"}>
              {isPublic ? "Public" : "Restricted"}
            </Badge>
          </div>
          <h3 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            How can we help?
          </h3>
          <div
            className="flex w-full items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-left shadow-[inset_0_1px_2px_rgb(0_0_0/0.2)]"
            aria-hidden="true"
          >
            <Search className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Search for answers</span>
            <span className="ml-auto rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">
              /
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-xs text-muted-foreground">
            <span>
              <span className="tabular-nums text-foreground">{publishedCount ?? "-"}</span>{" "}
              published {publishedCount === 1 ? "article" : "articles"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className="tabular-nums text-foreground">{collectionCount ?? "-"}</span>{" "}
              {collectionCount === 1 ? "collection" : "collections"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function SiteTab({
  workspaceId,
  workspaceName,
  isAdmin,
  publishedCount,
  collectionCount,
}: {
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  isAdmin: boolean;
  publishedCount: number | undefined;
  collectionCount: number | undefined;
}): React.JSX.Element {
  const workspace = useWebQuery(WORKSPACE_REF, { id: workspaceId });
  const updatePolicy = useWebMutation(UPDATE_POLICY_REF);
  const [policy, setPolicy] = useState<"public" | "restricted">("public");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setPolicy(workspace?.helpCenterAccessPolicy ?? "public");
  }, [workspace?.helpCenterAccessPolicy]);

  if (workspace === undefined) {
    return <SkeletonCard lines={6} />;
  }

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<BookOpen />}
        title="Help Center settings"
        description="Only workspace owners and admins can change the Help Center address and access."
      />
    );
  }

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updatePolicy({ workspaceId, policy });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <HelpCenterPreviewCard
        workspaceName={workspaceName}
        publicUrl={
          workspace?.helpCenterSlug ? buildPublicHelpCenterUrl(workspace.helpCenterSlug) : null
        }
        policy={policy}
        publishedCount={publishedCount}
        collectionCount={collectionCount}
      />
      <HelpCenterAccessSection
        workspaceId={workspaceId}
        helpCenterSlug={workspace?.helpCenterSlug}
        helpCenterDefaultLanguage={workspace?.helpCenterDefaultLanguage}
        policy={policy}
        setPolicy={setPolicy}
        isSaving={isSaving}
        onSave={handleSave}
      />
    </>
  );
}

function KnowledgeContent(): React.JSX.Element | null {
  const { user, activeWorkspace } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const workspaceId = activeWorkspace?._id;
  const args = workspaceId ? { workspaceId } : "skip";

  const publicArticles = useWebQuery(
    PUBLIC_ARTICLES_REF,
    workspaceId ? { workspaceId, visibility: "public" } : "skip"
  );
  const internalArticles = useWebQuery(
    PUBLIC_ARTICLES_REF,
    workspaceId ? { workspaceId, visibility: "internal" } : "skip"
  );
  const collections = useWebQuery(COLLECTIONS_REF, args);
  const snippets = useWebQuery(SNIPPETS_REF, args);
  const workspace = useWebQuery(WORKSPACE_REF, workspaceId ? { id: workspaceId } : "skip");

  if (!user || !activeWorkspace) {
    return null;
  }

  const tabParam = searchParams.get("tab");
  const tab: KnowledgeTab = isKnowledgeTab(tabParam) ? tabParam : "articles";
  const isAdmin = activeWorkspace.role === "owner" || activeWorkspace.role === "admin";
  const publicUrl = workspace?.helpCenterSlug
    ? buildPublicHelpCenterUrl(workspace.helpCenterSlug)
    : null;

  const handleTabChange = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <AppPageShell className="h-full overflow-y-auto" data-testid="knowledge-page">
      <PageHeader
        ambient
        icon={<BookOpen />}
        eyebrow="KNOWLEDGE"
        title="Knowledge"
        description="Help Center articles, internal team docs, and saved snippets powering both humans and your AI Agent."
        actions={
          <>
            {publicUrl ? (
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline" })}
              >
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                Help Center
              </a>
            ) : null}
            <Link href="/articles?create=public" className={buttonVariants()}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              New Article
            </Link>
          </>
        }
      />

      <Tabs value={tab} onValueChange={handleTabChange} className="space-y-5">
        <TabsList variant="underline">
          <TabsTrigger value="articles">
            Articles
            <CountPill count={publicArticles?.length} />
          </TabsTrigger>
          <TabsTrigger value="collections">
            Collections
            <CountPill count={collections?.length} />
          </TabsTrigger>
          <TabsTrigger value="internal">
            Internal
            <CountPill count={internalArticles?.length} />
          </TabsTrigger>
          <TabsTrigger value="snippets">
            Snippets
            <CountPill count={snippets?.length} />
          </TabsTrigger>
          <TabsTrigger value="site">Site</TabsTrigger>
        </TabsList>

        <TabsContent value="articles">
          <ArticlesTable articles={publicArticles} collections={collections} visibility="public" />
        </TabsContent>
        <TabsContent value="collections">
          <CollectionsTable collections={collections} />
        </TabsContent>
        <TabsContent value="internal">
          <div className="mb-4 flex justify-end">
            <Link href="/knowledge/internal/new" className={buttonVariants()}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              New Internal Doc
            </Link>
          </div>
          <ArticlesTable
            articles={internalArticles}
            collections={collections}
            visibility="internal"
          />
        </TabsContent>
        <TabsContent value="snippets">
          <SnippetsTable snippets={snippets} />
        </TabsContent>
        <TabsContent value="site">
          <SiteTab
            workspaceId={activeWorkspace._id}
            workspaceName={activeWorkspace.name}
            isAdmin={isAdmin}
            publishedCount={
              publicArticles?.filter((article) => article.status === "published").length
            }
            collectionCount={collections?.length}
          />
        </TabsContent>
      </Tabs>
    </AppPageShell>
  );
}

export default function KnowledgePage(): React.JSX.Element {
  return (
    <AppLayout>
      <Suspense fallback={null}>
        <KnowledgeContent />
      </Suspense>
    </AppLayout>
  );
}
