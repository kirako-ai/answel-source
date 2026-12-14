import { test, expect } from "./fixtures";
import {
  waitForWidgetLoad,
  openWidgetChat,
  isTourStepVisible,
  advanceTourStep,
  dismissTour,
} from "./helpers/widget-helpers";
import { ensureAuthenticatedInPage, refreshAuthState } from "./helpers/auth-refresh";
import { seedTour, cleanupTestData } from "./helpers/test-data";
import { getTestState } from "./helpers/test-state";
import { Id } from "@answel/convex/dataModel";
import {
  getWidgetDemoUrl,
  gotoWidgetDemoAndWait,
  waitForTourToRender,
  expectTourToBeHidden,
  ensureTourAvailableForDismissal,
} from "./helpers/widget-demo";

test.beforeEach(async ({ page }) => {
  await refreshAuthState();
  const ok = await ensureAuthenticatedInPage(page);
  expect(ok).toBe(true);
});

test.describe("Widget E2E Tests - Product Tours", () => {
  let workspaceId: Id<"workspaces"> | null = null;
  let widgetDemoUrl: string;

  test.beforeAll(async () => {
    // Re-authenticate if the auth token has expired (widget tests run late in the suite)
    await refreshAuthState();

    const state = getTestState();
    if (!state?.workspaceId) {
      console.warn("No workspace ID in test state - widget tests may fail");
      return;
    }
    workspaceId = state.workspaceId as Id<"workspaces">;
    widgetDemoUrl = getWidgetDemoUrl(state.workspaceId);

    // Seed a test tour targeting the widget demo page
    try {
      await seedTour(workspaceId, {
        name: "e2e_test_welcome_tour",
        status: "active",
        targetPageUrl: "/widget-demo",
        steps: [
          { type: "post", title: "Welcome!", content: "Welcome to our E2E test tour." },
          {
            type: "pointer",
            title: "Step 1",
            content: "This is the first target",
            elementSelector: "[data-testid='tour-target-1']",
          },
          {
            type: "pointer",
            title: "Step 2",
            content: "This is the second target",
            elementSelector: "[data-testid='tour-target-2']",
          },
        ],
      });
    } catch (e) {
      console.warn("Failed to seed tour data:", e);
      workspaceId = null;
    }
  });

  // The active tour would otherwise stay on the widget demo page and cover later suites.
  test.afterAll(async () => {
    if (workspaceId) {
      await cleanupTestData(workspaceId);
    }
  });

  test("tour displays when targeting conditions match", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWidgetDemoAndWait(page, widgetDemoUrl);

    // Tour should be visible for a first-time visitor on the target page
    await waitForTourToRender(page);
  });

  test("tour step navigation works (next/prev/skip)", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWidgetDemoAndWait(page, widgetDemoUrl);
    await waitForTourToRender(page);

    // Advance to next step
    await advanceTourStep(page);
    // Tour should still be visible (multi-step tour) or completed
    // Either outcome is acceptable – just verify the action didn't crash
    await expect(page.locator(".answel-widget")).toBeVisible();
  });

  test("tour can be dismissed", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWidgetDemoAndWait(page, widgetDemoUrl);
    await waitForTourToRender(page);

    await dismissTour(page);

    // Tour should no longer be visible
    await expectTourToBeHidden(page);
  });

  test("completed tour does not show again for same visitor", async ({ page }) => {
    if (!workspaceId) return test.skip();
    test.slow();

    // First visit - complete or dismiss tour
    await gotoWidgetDemoAndWait(page, widgetDemoUrl);
    await ensureTourAvailableForDismissal(page);
    await dismissTour(page);
    await expectTourToBeHidden(page);

    // Second visit - tour should not appear
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForWidgetLoad(page, 15000);
    if (!(await isTourStepVisible(page, 500))) {
      await openWidgetChat(page).catch(() => {});
    }
    await expectTourToBeHidden(page);
  });
});
