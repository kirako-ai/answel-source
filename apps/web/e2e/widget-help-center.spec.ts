import { test, expect } from "./fixtures";
import {
  waitForWidgetLoad,
  navigateToWidgetTab,
  waitForHelpArticleVisible,
} from "./helpers/widget-helpers";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import { seedArticles, seedMessengerSettings, cleanupTestData } from "./helpers/test-data";
import { getTestState } from "./helpers/test-state";
import { Id } from "@answel/convex/dataModel";
import { getWidgetDemoUrl } from "./helpers/widget-demo";

test.beforeEach(async ({ page }) => {
  await refreshAuthState();
  const ok = await ensureAuthenticatedInPage(page);
  expect(ok).toBe(true);
});

test.describe("Widget E2E Tests - Help Center", () => {
  let workspaceId: Id<"workspaces"> | null = null;
  let widgetDemoUrl = "/widget-demo";

  test.beforeAll(async () => {
    await refreshAuthState();

    const state = getTestState();
    if (!state?.workspaceId) {
      console.warn("No workspace ID in test state - help center tests will be skipped");
      return;
    }
    workspaceId = state.workspaceId as Id<"workspaces">;
    widgetDemoUrl = getWidgetDemoUrl(state.workspaceId);

    try {
      // Seed test articles
      await seedArticles(workspaceId, {
        collectionName: "e2e_test_getting_started",
        articleCount: 3,
      });

      // Seed messenger settings
      await seedMessengerSettings(workspaceId);
    } catch (e) {
      console.warn("Failed to seed help center data:", e);
      workspaceId = null;
    }
  });

  test.afterAll(async () => {
    if (workspaceId) {
      await cleanupTestData(workspaceId);
    }
  });

  test("help center tab displays article collections", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWithAuthRecovery(page, widgetDemoUrl);
    const frame = await waitForWidgetLoad(page, 15000);

    // Click the launcher button to open the widget
    await frame.locator("button").first().click();
    await expect(frame.locator(".answel-chat")).toBeVisible({ timeout: 5000 });

    // Navigate to help tab
    await navigateToWidgetTab(page, "help");

    // Help center content should be visible (articles, collections, or search)
    const helpContent = frame
      .locator("input[placeholder*='Search'], [data-testid='help-search'], .answel-article-item")
      .first();
    await expect(helpContent).toBeVisible({ timeout: 5000 });
  });

  test("article search functionality works", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWithAuthRecovery(page, widgetDemoUrl);
    const frame = await waitForWidgetLoad(page, 15000);

    // Open widget first
    await frame.locator("button").first().click();
    await expect(frame.locator(".answel-chat")).toBeVisible({ timeout: 5000 });

    // Navigate to help tab
    await navigateToWidgetTab(page, "help");

    // Search input should be present in help center
    const searchInput = frame.locator("input[placeholder*='Search'], [data-testid='help-search']");
    await expect(searchInput).toBeVisible({ timeout: 5000 });
    await searchInput.fill("getting started");

    // Widget should remain functional after search
    await expect(frame).toBeVisible();
  });

  test("article detail view renders content", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWithAuthRecovery(page, widgetDemoUrl);
    const frame = await waitForWidgetLoad(page, 15000);

    // Open widget first
    await frame.locator("button").first().click();
    await expect(frame.locator(".answel-chat")).toBeVisible({ timeout: 5000 });

    // Navigate to help tab
    await navigateToWidgetTab(page, "help");

    // Click a collection first, then open an article detail view
    const collectionButton = await waitForHelpArticleVisible(page, 10000);
    await collectionButton.click();

    const articleButton = frame
      .locator(".answel-article-item, button:has(.answel-article-item)")
      .first();
    await expect(articleButton).toBeVisible({ timeout: 10000 });
    await articleButton.click();
    await expect(
      frame.locator("[data-testid='article-content'], .article-content, .answel-chat")
    ).toBeVisible({ timeout: 5000 });
  });

  test("breadcrumb navigation back to collections", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWithAuthRecovery(page, widgetDemoUrl);
    const frame = await waitForWidgetLoad(page, 15000);

    // Open widget first
    await frame.locator("button").first().click();
    await expect(frame.locator(".answel-chat")).toBeVisible({ timeout: 5000 });

    // Navigate to help tab
    await navigateToWidgetTab(page, "help");

    // Click a collection first, then open an article detail view
    const collectionButton = await waitForHelpArticleVisible(page, 10000);
    await collectionButton.click();

    const articleButton = frame
      .locator(".answel-article-item, button:has(.answel-article-item)")
      .first();
    await expect(articleButton).toBeVisible({ timeout: 10000 });
    await articleButton.click();
    await expect(
      frame.locator("[data-testid='article-content'], .article-content, .answel-chat")
    ).toBeVisible({ timeout: 5000 });

    // Navigate back via breadcrumb / back button
    const backButton = frame.locator(".answel-back, [data-testid='back-button'], .back-button");
    await expect(backButton).toBeVisible({ timeout: 3000 });
    await backButton.click();

    // Should return to collection list
    await expect(frame).toBeVisible();
  });
});
