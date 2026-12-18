import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  apiMock,
  useAuthMock,
  useParamsMock,
  useQueryMock,
  useMutationMock,
  updateArticleMock,
  publishArticleMock,
  unpublishArticleMock,
  archiveArticleMock,
  generateAssetUploadUrlMock,
  saveAssetMock,
  deleteAssetMock,
  saveTranslationMock,
  publishTranslationMock,
} = vi.hoisted(() => ({
  apiMock: {
    articles: {
      get: "articles.get",
      listAssets: "articles.listAssets",
      update: "articles.update",
      publish: "articles.publish",
      unpublish: "articles.unpublish",
      archive: "articles.archive",
      generateAssetUploadUrl: "articles.generateAssetUploadUrl",
      saveAsset: "articles.saveAsset",
      deleteAsset: "articles.deleteAsset",
    },
    collections: {
      listHierarchy: "collections.listHierarchy",
    },
  },
  useAuthMock: vi.fn(),
  useParamsMock: vi.fn(),
  useQueryMock: vi.fn(),
  useMutationMock: vi.fn(),
  updateArticleMock: vi.fn(),
  publishArticleMock: vi.fn(),
  unpublishArticleMock: vi.fn(),
  archiveArticleMock: vi.fn(),
  generateAssetUploadUrlMock: vi.fn(),
  saveAssetMock: vi.fn(),
  deleteAssetMock: vi.fn(),
  saveTranslationMock: vi.fn(),
  publishTranslationMock: vi.fn(),
}));

vi.mock("@answel/convex", () => ({
  api: apiMock,
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useMutation: (...args: unknown[]) => useMutationMock(...args),
}));

vi.mock("next/navigation", () => ({
  useParams: () => useParamsMock(),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/components/AudienceRuleBuilder", () => ({
  AudienceRuleBuilder: () => <div data-testid="audience-rule-builder" />,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

import ArticleEditorPage from "./page";

function resolveFunctionPath(ref: unknown): string {
  if (typeof ref === "string") {
    return ref;
  }

  if (!ref || typeof ref !== "object") {
    return "";
  }

  const maybeRef = ref as {
    functionName?: string;
    reference?: { functionName?: string; name?: string };
    name?: string;
    referencePath?: string;
    function?: { name?: string };
  };

  const symbolFunctionName = Object.getOwnPropertySymbols(ref).find((symbol) =>
    String(symbol).includes("functionName")
  );

  const symbolValue = symbolFunctionName
    ? (ref as Record<symbol, unknown>)[symbolFunctionName]
    : undefined;

  return (
    (typeof symbolValue === "string" ? symbolValue : undefined) ??
    maybeRef.functionName ??
    maybeRef.reference?.functionName ??
    maybeRef.reference?.name ??
    maybeRef.name ??
    maybeRef.referencePath ??
    maybeRef.function?.name ??
    ""
  );
}

function statsForDays(days: number) {
  const daily = Array.from({ length: days }, (_, index) => ({
    day: `day-${index}`,
    views: index === days - 1 ? 12 : 0,
    helpful: 0,
    notHelpful: 0,
  }));
  return days === 7
    ? { views: 12, helpful: 3, notHelpful: 1, helpfulRatio: 0.75, daily }
    : { views: 40, helpful: 0, notHelpful: 0, helpfulRatio: null, daily };
}

type TranslationFixture = {
  language: "fr" | "es" | "de";
  title: string;
  slug: string;
  content: string;
  status: "draft" | "published";
  updatedAt: number;
  outdated: boolean;
};

function renderArticleEditor(options?: {
  title?: string;
  content?: string;
  visibility?: "public" | "internal";
  tags?: string[];
  translations?: TranslationFixture[];
}) {
  const article = {
    _id: "article-1",
    title: options?.title ?? "Refund policy",
    slug: "refund-policy",
    content: options?.content ?? "Base article body",
    status: "draft" as const,
    visibility: options?.visibility ?? "public",
    collectionId: undefined,
    tags: options?.tags ?? [],
    audienceRules: undefined,
  };

  useParamsMock.mockReturnValue({ id: article._id });
  useAuthMock.mockReturnValue({
    activeWorkspace: {
      _id: "workspace-1",
    },
  });

  useQueryMock.mockImplementation((queryRef: unknown, args: unknown) => {
    if (args === "skip") {
      return undefined;
    }

    if (resolveFunctionPath(queryRef) === "articleTranslations:listForArticle") {
      return {
        defaultLanguage: "en",
        languages: ["en", "fr", "es", "de"],
        articleContentUpdatedAt: 1,
        translations: options?.translations ?? [],
      };
    }

    const queryArgs = args as
      | { id?: string; articleId?: string; workspaceId?: string; days?: number }
      | undefined;

    if (queryArgs?.days !== undefined) {
      return statsForDays(queryArgs.days);
    }

    if (queryArgs?.id === article._id) {
      return article;
    }

    if (queryArgs?.articleId === article._id) {
      return [];
    }

    if (queryArgs?.workspaceId === "workspace-1") {
      return [];
    }

    return undefined;
  });

  useMutationMock.mockImplementation((mutationRef: unknown) => {
    const functionPath = resolveFunctionPath(mutationRef);

    if (functionPath === "articles:update" || functionPath === "articles.update") {
      return updateArticleMock;
    }

    if (functionPath === "articles:publish" || functionPath === "articles.publish") {
      return publishArticleMock;
    }

    if (functionPath === "articles:unpublish" || functionPath === "articles.unpublish") {
      return unpublishArticleMock;
    }

    if (functionPath === "articles:archive" || functionPath === "articles.archive") {
      return archiveArticleMock;
    }

    if (
      functionPath === "articles:generateAssetUploadUrl" ||
      functionPath === "articles.generateAssetUploadUrl"
    ) {
      return generateAssetUploadUrlMock;
    }

    if (functionPath === "articles:saveAsset" || functionPath === "articles.saveAsset") {
      return saveAssetMock;
    }

    if (functionPath === "articles:deleteAsset" || functionPath === "articles.deleteAsset") {
      return deleteAssetMock;
    }

    if (functionPath === "articleTranslations:save") {
      return saveTranslationMock;
    }

    if (functionPath === "articleTranslations:publish") {
      return publishTranslationMock;
    }

    return vi.fn();
  });

  return render(<ArticleEditorPage />);
}

describe("ArticleEditorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateArticleMock.mockResolvedValue(undefined);
    publishArticleMock.mockResolvedValue(undefined);
    unpublishArticleMock.mockResolvedValue(undefined);
    archiveArticleMock.mockResolvedValue(undefined);
    generateAssetUploadUrlMock.mockResolvedValue(undefined);
    saveAssetMock.mockResolvedValue(undefined);
    deleteAssetMock.mockResolvedValue(undefined);
    saveTranslationMock.mockResolvedValue(undefined);
    publishTranslationMock.mockResolvedValue(undefined);
  });

  it("saves internal article visibility and tags through the unified editor", async () => {
    renderArticleEditor();

    await waitFor(() => {
      expect(screen.getByPlaceholderText("Article title")).toHaveValue("Refund policy");
    });

    fireEvent.change(screen.getByPlaceholderText("Article title"), {
      target: { value: "Refund policy (internal)" },
    });
    const visibilitySelect = screen.getByDisplayValue("Public help article");
    fireEvent.change(visibilitySelect, { target: { value: "internal" } });
    fireEvent.change(screen.getByPlaceholderText("billing, enterprise, refunds"), {
      target: { value: "billing, vip" },
    });
    fireEvent.change(screen.getByPlaceholderText("Write your article content here..."), {
      target: { value: "Internal-only refund handling steps" },
    });

    expect(screen.getByPlaceholderText("Article title")).toHaveValue("Refund policy (internal)");
    expect(screen.getByPlaceholderText("billing, enterprise, refunds")).toHaveValue("billing, vip");
    expect(screen.getByPlaceholderText("Write your article content here...")).toHaveValue(
      "Internal-only refund handling steps"
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateArticleMock).toHaveBeenCalledWith({
        id: "article-1",
        title: "Refund policy (internal)",
        content: "Internal-only refund handling steps",
        collectionId: undefined,
        visibility: "internal",
        tags: ["billing", "vip"],
      });
    });
  });

  it("clears tags when saving an article back to public visibility", async () => {
    renderArticleEditor({
      visibility: "internal",
      tags: ["refunds", "vip"],
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText("billing, enterprise, refunds")).toHaveValue(
        "refunds, vip"
      );
    });

    fireEvent.change(screen.getByPlaceholderText("Article title"), {
      target: { value: "Refund policy (public)" },
    });
    const visibilitySelect = screen.getByDisplayValue("Internal knowledge article");
    fireEvent.change(visibilitySelect, { target: { value: "public" } });
    fireEvent.change(screen.getByPlaceholderText("Write your article content here..."), {
      target: { value: "Base article body (public)" },
    });

    expect(screen.getByPlaceholderText("Article title")).toHaveValue("Refund policy (public)");
    expect(screen.getByPlaceholderText("Write your article content here...")).toHaveValue(
      "Base article body (public)"
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateArticleMock).toHaveBeenCalledWith({
        id: "article-1",
        title: "Refund policy (public)",
        content: "Base article body (public)",
        collectionId: undefined,
        visibility: "public",
        tags: [],
      });
    });
  });

  it("shows the article statistics and switches the period", async () => {
    renderArticleEditor();

    await waitFor(() => {
      expect(screen.getByTestId("article-stats-views")).toHaveTextContent("40");
    });
    expect(screen.getByTestId("article-stats-ratio")).toHaveTextContent("-");
    expect(useQueryMock).toHaveBeenCalledWith(expect.anything(), {
      workspaceId: "workspace-1",
      articleId: "article-1",
      days: 30,
    });

    fireEvent.click(screen.getByRole("button", { name: "7 Days" }));

    await waitFor(() => {
      expect(screen.getByTestId("article-stats-views")).toHaveTextContent("12");
    });
    expect(screen.getByTestId("article-stats-ratio")).toHaveTextContent("75%");
    expect(screen.getByRole("link", { name: "Help center statistics" })).toHaveAttribute(
      "href",
      "/reports/help-center"
    );
  });

  it("hides the statistics of an internal article", async () => {
    renderArticleEditor({ visibility: "internal" });

    await waitFor(() => {
      expect(screen.getByPlaceholderText("Article title")).toHaveValue("Refund policy");
    });
    expect(screen.queryByTestId("article-stats-panel")).not.toBeInTheDocument();
  });

  it("shows each language's state and creates a translation from the language switcher", async () => {
    renderArticleEditor({
      translations: [
        {
          language: "fr",
          title: "Politique de remboursement",
          slug: "politique-de-remboursement",
          content: "Corps en français",
          status: "published",
          updatedAt: 1,
          outdated: true,
        },
      ],
    });

    const englishTab = await screen.findByTestId("article-language-en");
    expect(englishTab).toHaveTextContent("English (default)");
    expect(englishTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("article-language-fr")).toHaveTextContent("Published");
    expect(screen.getByTestId("article-language-fr")).toHaveTextContent("Outdated");
    expect(screen.getByTestId("article-language-es")).toHaveTextContent("Not translated");

    // An existing translation opens with its text and the original beside it
    fireEvent.click(screen.getByTestId("article-language-fr"));
    expect(await screen.findByTestId("article-translation-editor")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("Politique de remboursement");
    expect(screen.getByText(/changed after this translation was/)).toBeInTheDocument();

    // A missing one starts empty and is created as a draft
    fireEvent.click(screen.getByTestId("article-language-es"));
    await waitFor(() => {
      expect(screen.getByLabelText("Title")).toHaveValue("");
    });
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Política de reembolso" },
    });
    fireEvent.change(screen.getByPlaceholderText("Write the translated content here..."), {
      target: { value: "Cuerpo en español" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Translation" }));

    await waitFor(() => {
      expect(saveTranslationMock).toHaveBeenCalledWith({
        articleId: "article-1",
        language: "es",
        title: "Política de reembolso",
        content: "Cuerpo en español",
      });
    });
    expect(updateArticleMock).not.toHaveBeenCalled();
  });

  it("shows placeholder for an untitled article and saves without requiring a pre-filled title (#481)", async () => {
    renderArticleEditor({
      title: "",
      content: "",
    });

    const titleInput = await screen.findByPlaceholderText("Article title");
    expect(titleInput).toHaveValue("");
    expect(screen.getByText("Untitled article")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Write your article content here..."), {
      target: { value: "Draft content before choosing a title" },
    });

    const saveButton = screen.getByRole("button", { name: "Save" });
    await waitFor(() => {
      expect(saveButton).toBeEnabled();
    });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(updateArticleMock).toHaveBeenCalledWith({
        id: "article-1",
        title: "",
        content: "Draft content before choosing a title",
        collectionId: undefined,
        visibility: "public",
        tags: [],
      });
    });

    // Whitespace-only titles are trimmed to empty and still show the header fallback.
    fireEvent.change(titleInput, { target: { value: "   " } });
    expect(screen.getByText("Untitled article")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateArticleMock).toHaveBeenLastCalledWith({
        id: "article-1",
        title: "",
        content: "",
        collectionId: undefined,
        visibility: "public",
        tags: [],
      });
    });
  });
});
