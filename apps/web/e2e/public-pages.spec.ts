import { test, expect } from "@playwright/test";
import type { Id } from "@answel/convex/dataModel";
import { resolveE2EBackendUrl } from "./helpers/e2e-env";
import {
  cleanupTestData,
  createTestWorkspace,
  seedArticles,
  updateHelpCenterAccessPolicy,
} from "./helpers/test-data";

const BACKEND_URL = resolveE2EBackendUrl();
const ENCODED_BACKEND_URL = encodeURIComponent(BACKEND_URL);

function withBackendQuery(pathname: string): string {
  return pathname.includes("?")
    ? `${pathname}&backendUrl=${ENCODED_BACKEND_URL}`
    : `${pathname}?backendUrl=${ENCODED_BACKEND_URL}`;
}

function getBackendState(nowIso: string) {
  return JSON.stringify({
    backends: [
      {
        url: BACKEND_URL,
        name: "Default Workspace",
        convexUrl: BACKEND_URL,
        lastUsed: nowIso,
      },
    ],
    activeBackend: BACKEND_URL,
  });
}

const ANONYMOUS = { storageState: { cookies: [], origins: [] } };

test.describe("Web Admin - Help Center preview without sign-in", () => {
  test.use(ANONYMOUS);

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((backendState) => {
      localStorage.setItem("answel_backends", backendState);
    }, getBackendState(new Date().toISOString()));
  });

  // The admin preview (/help) is for workspace members: anonymous visitors see no content.
  test("shows only a sign-in notice on /help", async ({ page }) => {
    await page.goto(withBackendQuery("/help"));

    await expect(
      page.getByRole("heading", { name: /sign in to preview your help center/i })
    ).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("heading", { name: /all articles/i })).toHaveCount(0);
  });

  test("shows only a sign-in notice on a /help article", async ({ page }) => {
    await page.goto(withBackendQuery("/help/draft-article-test-12345"));

    await expect(
      page.getByRole("heading", { name: /sign in to preview your help center/i })
    ).toBeVisible({ timeout: 10000 });
  });
});

// Public help center, served at /hc/<identifier> when NEXT_PUBLIC_HELP_CENTER_URL is not set
// (help.answel.com/<identifier> in production). Pages are rendered on the server: these tests
// run without JavaScript.
test.describe("Public Help Center (server-rendered)", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ ...ANONYMOUS, javaScriptEnabled: false });

  let workspaceId: Id<"workspaces"> | null = null;
  let helpCenterSlug = "";
  let collectionName = "";

  test.beforeAll(async () => {
    const workspace = await createTestWorkspace();
    workspaceId = workspace.workspaceId;
    helpCenterSlug = workspace.helpCenterSlug;
    const seeded = await seedArticles(workspace.workspaceId, {
      articleCount: 2,
      includesDraft: true,
    });
    collectionName = seeded.collectionName;
  });

  test.afterAll(async () => {
    if (workspaceId) {
      await cleanupTestData(workspaceId).catch(() => undefined);
    }
  });

  test("renders the home page with collections and articles in the HTML", async ({ page }) => {
    const response = await page.goto(`/hc/${helpCenterSlug}`);
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { name: /all articles/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: collectionName })).toBeVisible();
    await expect(page.getByText(/getting started guide/i).first()).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`/hc/${helpCenterSlug}$`)
    );
  });

  test("renders an article with its metadata", async ({ page }) => {
    await page.goto(`/hc/${helpCenterSlug}`);
    const articleHref = await page
      .getByRole("link", { name: /getting started guide/i })
      .first()
      .getAttribute("href");
    expect(articleHref).toContain(`/hc/${helpCenterSlug}/articles/`);

    const response = await page.goto(articleHref!);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: /getting started guide/i })
    ).toBeVisible();
    await expect(page).toHaveTitle(/getting started guide/i);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /index/);
  });

  test("renders search results without JavaScript", async ({ page }) => {
    await page.goto(`/hc/${helpCenterSlug}/search?q=getting`);
    await expect(page.getByRole("heading", { name: /search results/i })).toBeVisible();
    await expect(page.getByText(/getting started guide/i).first()).toBeVisible();
  });

  test("hides drafts and unknown help centers", async ({ page }) => {
    await page.goto(`/hc/${helpCenterSlug}`);
    await expect(page.getByText(/troubleshooting common issues/i)).toHaveCount(0);

    const unknown = await page.goto("/hc/this-help-center-does-not-exist-e2e");
    expect(unknown?.status()).toBe(404);
  });

  test("serves sitemap.xml and robots.txt", async ({ request }) => {
    const sitemap = await request.get(`/hc/${helpCenterSlug}/sitemap.xml`);
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain("<urlset");
    expect(xml).toContain(`/hc/${helpCenterSlug}/articles/`);
    expect(xml).toContain("<lastmod>");

    const robots = await request.get(`/hc/${helpCenterSlug}/robots.txt`);
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain(`Sitemap:`);
  });

  test("shows nothing and drops the sitemap when the help center is restricted", async ({
    page,
    request,
  }) => {
    await updateHelpCenterAccessPolicy(workspaceId!, "restricted");
    try {
      await page.goto(`/hc/${helpCenterSlug}`);
      await expect(page.getByRole("heading", { name: /help center is private/i })).toBeVisible();
      await expect(page.getByText(/getting started guide/i)).toHaveCount(0);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

      const sitemap = await request.get(`/hc/${helpCenterSlug}/sitemap.xml`);
      expect(sitemap.status()).toBe(404);
    } finally {
      await updateHelpCenterAccessPolicy(workspaceId!, "public");
    }
  });
});
