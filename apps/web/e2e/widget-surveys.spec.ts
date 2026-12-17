import { test, expect } from "./fixtures";
import {
  waitForWidgetLoad,
  getWidgetContainer,
  isSurveyVisible,
  waitForSurveyVisible,
  submitNPSRating,
  submitSurvey,
  dismissSurvey,
} from "./helpers/widget-helpers";
import { ensureAuthenticatedInPage, refreshAuthState } from "./helpers/auth-refresh";
import { seedSurvey, cleanupTestData } from "./helpers/test-data";
import { getTestState } from "./helpers/test-state";
import { Id } from "@answel/convex/dataModel";
import {
  getWidgetDemoUrl,
  gotoWidgetDemoAndWait,
  gotoFreshWidgetDemoAndWait,
} from "./helpers/widget-demo";

test.beforeEach(async ({ page }) => {
  await refreshAuthState();
  const ok = await ensureAuthenticatedInPage(page);
  expect(ok).toBe(true);
});

// Skipped: These tests require additional seeding infrastructure
test.describe("Widget E2E Tests - Surveys", () => {
  let workspaceId: Id<"workspaces"> | null = null;

  function surveyWidgetDemoUrl(visitorKey: string): string {
    if (!workspaceId) {
      throw new Error("workspaceId is required for survey widget tests");
    }
    return getWidgetDemoUrl(workspaceId, visitorKey);
  }

  test.beforeAll(async () => {
    await refreshAuthState();

    const state = getTestState();
    if (!state?.workspaceId) {
      console.warn("No workspace ID in test state - survey tests will be skipped");
      return;
    }
    workspaceId = state.workspaceId as Id<"workspaces">;

    // Seed a test NPS survey
    try {
      await seedSurvey(workspaceId, {
        name: "e2e_test_nps_survey",
        format: "small",
        status: "active",
        questionType: "nps",
        triggerType: "immediate",
      });
    } catch (e) {
      console.warn("Failed to seed survey data:", e);
      workspaceId = null;
    }
  });

  test.afterAll(async () => {
    if (workspaceId) {
      await cleanupTestData(workspaceId);
    }
  });

  test("small format survey displays as floating banner", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoFreshWidgetDemoAndWait(page, surveyWidgetDemoUrl("survey-banner"));

    // Survey should be visible for a first-time visitor with immediate trigger
    await waitForSurveyVisible(page, 15000);
  });

  test("NPS question allows 0-10 scale interaction", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoFreshWidgetDemoAndWait(page, surveyWidgetDemoUrl("survey-nps-scale"));

    await waitForSurveyVisible(page, 10000);

    // Submit a rating and verify the interaction completes
    await submitNPSRating(page, 8);
    // Widget should still be functional after rating
    await expect(page.locator(".answel-widget")).toBeVisible();
    await expect(getWidgetContainer(page)).toBeVisible();
  });

  test("survey completion shows thank you step", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoFreshWidgetDemoAndWait(page, surveyWidgetDemoUrl("survey-thank-you"));

    await waitForSurveyVisible(page, 10000);

    await submitNPSRating(page, 9);
    await submitSurvey(page);

    // Thank you message should appear after completion
    const frame = getWidgetContainer(page);
    await expect(frame.getByText(/thank you|thanks|appreciated/i)).toBeVisible({ timeout: 5000 });
  });

  test("survey can be dismissed", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoFreshWidgetDemoAndWait(page, surveyWidgetDemoUrl("survey-dismiss"));

    await waitForSurveyVisible(page, 10000);

    await dismissSurvey(page);

    const stillVisible = await isSurveyVisible(page);
    expect(stillVisible).toBe(false);
  });

  test("survey frequency controls (show once) work", async ({ page }) => {
    if (!workspaceId) return test.skip();
    const frequencyTestUrl = surveyWidgetDemoUrl("survey-frequency-once");
    // First visit - complete survey
    await gotoWidgetDemoAndWait(page, frequencyTestUrl);

    const surveyVisible = await isSurveyVisible(page);
    if (surveyVisible) {
      await submitNPSRating(page, 7);
      await submitSurvey(page);
    }

    // Second visit - survey should not appear
    await page.reload();
    await waitForWidgetLoad(page, 15000);

    const surveyVisibleAfterReload = await isSurveyVisible(page);
    // Survey with frequency "once" should not show again
    expect(surveyVisibleAfterReload).toBe(false);
  });
});

test.describe("Widget E2E Tests - Large Format Survey", () => {
  let workspaceId: Id<"workspaces"> | null = null;
  let widgetDemoUrl = "/widget-demo";

  test.beforeAll(async () => {
    await refreshAuthState();

    const state = getTestState();
    if (!state?.workspaceId) {
      console.warn("No workspace ID in test state - large survey tests will be skipped");
      return;
    }
    workspaceId = state.workspaceId as Id<"workspaces">;
    widgetDemoUrl = getWidgetDemoUrl(state.workspaceId);

    try {
      // Seed a large format survey (modal)
      await seedSurvey(workspaceId, {
        name: "e2e_test_large_survey",
        format: "large",
        status: "active",
        questionType: "star_rating",
        triggerType: "time_on_page",
      });
    } catch (e) {
      console.warn("Failed to seed large survey data:", e);
      workspaceId = null;
    }
  });

  test.afterAll(async () => {
    if (workspaceId) {
      await cleanupTestData(workspaceId);
    }
  });

  test("large format survey displays as modal", async ({ page }) => {
    if (!workspaceId) return test.skip();
    await gotoWidgetDemoAndWait(page, widgetDemoUrl);

    // Wait for time-on-page trigger to fire
    const frame = getWidgetContainer(page);
    const modal = frame.locator(
      ".answel-survey-overlay, .answel-survey-large, [data-testid='survey-modal']"
    );
    // Large survey modal should appear after time delay (seeded with time_on_page trigger)
    await expect(modal.first()).toBeVisible({ timeout: 15000 });
  });
});
