import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Id } from "@answel/convex/dataModel";
import type { ArticleListItem } from "./articlesAdminTypes";

const {
  pushMock,
  searchParamsGetMock,
  useAuthMock,
  useArticlesAdminConvexMock,
  createArticleMock,
  deleteArticleMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  searchParamsGetMock: vi.fn(),
  useAuthMock: vi.fn(),
  useArticlesAdminConvexMock: vi.fn(),
  createArticleMock: vi.fn(),
  deleteArticleMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => ({ get: searchParamsGetMock }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("./ArticlesImportSection", () => ({
  ArticlesImportSection: () => <div data-testid="articles-import-section" />,
}));

vi.mock("./hooks/useArticlesAdminConvex", () => ({
  useArticlesAdminConvex: () => useArticlesAdminConvexMock(),
}));

import ArticlesPage from "./page";

function setupPage(options?: {
  articles?: ArticleListItem[];
  searchParams?: Record<string, string>;
}) {
  const params = options?.searchParams ?? {};
  searchParamsGetMock.mockImplementation((key: string) => params[key] ?? null);
  useAuthMock.mockReturnValue({
    activeWorkspace: {
      _id: "workspace-1" as Id<"workspaces">,
      role: "owner",
    },
  });
  useArticlesAdminConvexMock.mockReturnValue({
    articles: options?.articles ?? [],
    collections: [],
    createArticle: createArticleMock,
    deleteArticle: deleteArticleMock,
    generateAssetUploadUrl: vi.fn(),
    importHistory: [],
    importSources: [],
    logExport: vi.fn(),
    markdownExport: undefined,
    publishArticle: vi.fn(),
    restoreImportRun: vi.fn(),
    syncMarkdownFolder: vi.fn(),
    unpublishArticle: vi.fn(),
    backfillEmbeddings: vi.fn(),
  });

  return render(<ArticlesPage />);
}

describe("ArticlesPage creation and untitled drafts (#481)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createArticleMock.mockResolvedValue("article-new" as Id<"articles">);
    deleteArticleMock.mockResolvedValue(null);
  });

  it("creates a public article with an empty title instead of pre-filling Untitled Article", async () => {
    setupPage();

    fireEvent.click(screen.getByRole("button", { name: "New Article" }));

    await waitFor(() => {
      expect(createArticleMock).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        title: "",
        content: "",
        visibility: "public",
      });
    });
    expect(pushMock).toHaveBeenCalledWith("/articles/article-new");
  });

  it("creates an internal article with an empty title instead of pre-filling Untitled Article", async () => {
    setupPage();

    fireEvent.click(screen.getByRole("button", { name: "New Internal Article" }));

    await waitFor(() => {
      expect(createArticleMock).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        title: "",
        content: "",
        visibility: "internal",
      });
    });
    expect(pushMock).toHaveBeenCalledWith("/articles/article-new");
  });

  it("creates from ?create=article with empty title when no title query param is given, and preserves an explicit title", async () => {
    const { unmount } = setupPage({ searchParams: { create: "article" } });

    await waitFor(() => {
      expect(createArticleMock).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        title: "",
        content: "",
        visibility: "public",
      });
    });

    unmount();
    vi.clearAllMocks();
    createArticleMock.mockResolvedValue("article-titled" as Id<"articles">);

    setupPage({ searchParams: { create: "article", title: "  Refund policy  " } });

    await waitFor(() => {
      expect(createArticleMock).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        title: "Refund policy",
        content: "",
        visibility: "public",
      });
    });
    expect(pushMock).toHaveBeenCalledWith("/articles/article-titled");
  });

  it("displays a fallback label for untitled articles in the list and delete confirmation", () => {
    setupPage({
      articles: [
        {
          _id: "article-untitled" as Id<"articles">,
          title: "",
          slug: "untitled-article",
          status: "draft",
          visibility: "public",
          updatedAt: Date.now(),
        },
      ],
    });

    const link = screen.getByRole("link", { name: "Untitled article" });
    expect(link).toHaveAttribute("href", "/articles/article-untitled");

    const row = link.closest("tr");
    expect(row).not.toBeNull();
    const buttons = row!.querySelectorAll("button");
    // Delete button is the last action button in the row.
    fireEvent.click(buttons[buttons.length - 1]!);

    expect(screen.getByRole("heading", { name: "Delete Article" })).toBeInTheDocument();
    expect(screen.getByText("Untitled article", { selector: "strong" })).toBeInTheDocument();
  });
});
