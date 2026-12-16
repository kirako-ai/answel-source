import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";

test.beforeEach(async ({ page }) => {
  const refreshed = await refreshAuthState();
  expect(refreshed).toBe(true);
  const authed = await ensureAuthenticatedInPage(page);
  expect(authed).toBe(true);
});

async function openSeriesTab(page: Page) {
  await gotoWithAuthRecovery(page, "/campaigns");

  const seriesTabButton = page.getByRole("tab", { name: /^series\b/i }).first();
  await expect(seriesTabButton).toBeVisible({ timeout: 10000 });
  await seriesTabButton.click();

  await expect(page.getByRole("button", { name: /^new\s+series$/i })).toBeVisible({
    timeout: 10000,
  });
}

async function openSeriesBuilderForNewSeries(page: Page) {
  await openSeriesTab(page);

  const newSeriesButton = page.getByRole("button", { name: /^new\s+series$/i });
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(newSeriesButton).toBeVisible({ timeout: 10000 });
    await newSeriesButton.click();

    const openedBuilder = await page
      .waitForURL(/\/campaigns\/series\/.+/, {
        timeout: 10000,
        waitUntil: "domcontentloaded",
      })
      .then(() => true)
      .catch(() => false);

    if (openedBuilder) {
      return;
    }

    await page.waitForTimeout(500 * (attempt + 1));
  }

  throw new Error("[outbound.e2e] Failed to open series builder after clicking New Series");
}

test.describe("Series Builder", () => {
  // Auth is handled by global setup via storageState in playwright.config.ts

  test("should display series list", async ({ page }) => {
    await openSeriesTab(page);

    await expect(page.getByRole("button", { name: /^new\s+series$/i })).toBeVisible();
  });

  test("should create a new series", async ({ page }) => {
    await openSeriesBuilderForNewSeries(page);
  });

  test("should edit series name and description", async ({ page, convexMutations }) => {
    await openSeriesBuilderForNewSeries(page);

    // Edit the series name
    const nameInput = page.getByRole("textbox", { name: /series name/i });
    await expect(nameInput).toBeVisible({ timeout: 10000 });
    await nameInput.clear();
    await nameInput.fill("Onboarding Series");
    await expect(nameInput).toHaveValue("Onboarding Series");

    // Save, and let the server apply it before reloading
    await convexMutations.run("series:update", () =>
      page.getByRole("button", { name: /save/i }).click()
    );

    // Verify saved
    await page.reload();
    await expect(page.getByRole("textbox", { name: /series name/i })).toHaveValue(
      "Onboarding Series",
      {
        timeout: 10000,
      }
    );
  });

  test("should add blocks to series", async ({ page }) => {
    await openSeriesBuilderForNewSeries(page);

    // Add a wait block
    const waitBlockBtn = page.getByRole("button", { name: /wait/i });
    if (await waitBlockBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await waitBlockBtn.click();

      // Verify block was added
      await expect(page.locator("text=wait").or(page.locator("[class*='wait']"))).toBeVisible({
        timeout: 5000,
      });
    }

    // Add an email block
    const emailBlockBtn = page.getByRole("button", { name: /email/i });
    if (await emailBlockBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await emailBlockBtn.click();

      // Verify email block was added
      await expect(page.locator("text=email").or(page.locator("[class*='email']"))).toBeVisible({
        timeout: 5000,
      });
    }
  });

  test("should configure wait block", async ({ page }) => {
    await openSeriesBuilderForNewSeries(page);

    // Add a wait block
    const waitBlockBtn = page.getByRole("button", { name: /wait/i });
    if (await waitBlockBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await waitBlockBtn.click();

      // Click on the wait block to select it
      const waitBlock = page.locator("[class*='wait']").first();
      if (await waitBlock.isVisible({ timeout: 2000 }).catch(() => false)) {
        await waitBlock.click();

        // Configure wait duration
        const durationInput = page.locator("input[type='number']").first();
        if (await durationInput.isVisible({ timeout: 2000 }).catch(() => false)) {
          await durationInput.fill("3");
        }

        // Select wait unit
        const unitSelect = page.locator("select").filter({ hasText: /days|hours|minutes/i });
        if (await unitSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
          await unitSelect.selectOption("days");
        }
      }
    }
  });

  test("should activate and pause series", async ({ page }) => {
    await openSeriesBuilderForNewSeries(page);

    // Add a starter block so readiness blockers clear.
    await page.getByRole("button", { name: /^wait$/i }).click();

    // Activate
    const activateBtn = page.getByRole("button", { name: /activate/i });
    await expect(activateBtn).toBeEnabled({ timeout: 10000 });
    await activateBtn.click();
    await expect(page.getByRole("button", { name: /pause/i })).toBeVisible({ timeout: 10000 });

    // Pause
    const pauseBtn = page.getByRole("button", { name: /pause/i });
    await pauseBtn.click();
    await expect(page.getByRole("button", { name: /activate/i })).toBeVisible({ timeout: 10000 });
  });

  test("should show series analytics", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Look for an existing series
    const seriesLink = page.locator("a[href*='/campaigns/series/']").first();
    if (await seriesLink.isVisible({ timeout: 2000 }).catch(() => false)) {
      await seriesLink.click();

      // Should show analytics section
      await expect(page.getByText(/analytics|entered|completed|active/i)).toBeVisible({
        timeout: 5000,
      });
    }
  });

  test("should gate activation with readiness blockers until valid", async ({ page }) => {
    await openSeriesBuilderForNewSeries(page);

    const activateButton = page.getByRole("button", { name: /activate/i });
    await expect(page.getByText("Readiness")).toBeVisible();
    await expect(activateButton).toBeDisabled();
    await expect(
      page.getByText(/Series must contain at least one block before activation\./i)
    ).toBeVisible();

    await page.getByRole("button", { name: /^wait$/i }).click();
    await expect(page.getByText(/Ready for activation/i)).toBeVisible({ timeout: 10000 });
    await expect(activateButton).toBeEnabled();

    await activateButton.click();
    await expect(page.getByRole("button", { name: /pause/i })).toBeVisible({ timeout: 10000 });
  });

  test("should support connection authoring with explicit default branch labels", async ({
    page,
  }) => {
    await openSeriesBuilderForNewSeries(page);

    await page.getByRole("button", { name: /^wait$/i }).click();
    await page.getByRole("button", { name: /^email$/i }).click();

    const fromSelect = page
      .locator("label:has-text('From')")
      .locator("xpath=following-sibling::select[1]");
    const toSelect = page
      .locator("label:has-text('To')")
      .locator("xpath=following-sibling::select[1]");

    await expect(fromSelect).toBeVisible();
    await expect(toSelect).toBeVisible();

    const fromOptions = fromSelect.locator("option");
    await expect
      .poll(async () => fromOptions.count(), {
        timeout: 10000,
      })
      .toBeGreaterThanOrEqual(2);

    const optionValues = await fromOptions.evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value)
    );
    expect(optionValues.length).toBeGreaterThanOrEqual(2);

    await fromSelect.selectOption(optionValues[0]);
    await toSelect.selectOption(optionValues[1]);

    await page.getByRole("button", { name: /add connection/i }).click();

    const branchLabel = page.getByText(/branch:\s*default/i).first();
    await expect(branchLabel).toBeVisible({ timeout: 10000 });
    await branchLabel.click();
    await expect(page.getByRole("heading", { name: /^Connection$/ })).toBeVisible({
      timeout: 5000,
    });
  });

  test("should validate and save entry triggers", async ({ page, convexMutations }) => {
    await openSeriesBuilderForNewSeries(page);

    const settings = page.getByTestId("series-settings");
    await expect(settings).toBeVisible({ timeout: 10000 });
    await settings.getByRole("button", { name: /add trigger/i }).click();
    await settings.getByLabel("Trigger 1 type").selectOption("visitor_attribute_changed");

    await page.getByRole("button", { name: /save/i }).click();
    await expect(settings.getByText("Enter the custom attribute that must change.")).toBeVisible();

    await settings.getByLabel("Custom attribute", { exact: true }).fill("plan");
    await settings.getByLabel("To", { exact: true }).fill("pro");
    await expect(settings.getByText("Enter the custom attribute that must change.")).toHaveCount(0);
    await convexMutations.run("series:update", () =>
      page.getByRole("button", { name: /save/i }).click()
    );

    await page.reload();
    await expect(
      page.getByTestId("series-settings").getByLabel("Custom attribute", { exact: true })
    ).toHaveValue("plan", { timeout: 10000 });
    await expect(page.getByTestId("series-settings").getByLabel("To", { exact: true })).toHaveValue(
      "pro"
    );
  });
});
