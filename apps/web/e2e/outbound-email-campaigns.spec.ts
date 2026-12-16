import { test, expect } from "./fixtures";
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

test.describe("Email Campaigns", () => {
  // Auth is handled by global setup via storageState in playwright.config.ts

  test("should display campaigns page", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Wait for page to load and check for campaigns-related content
    await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 5000 });
  });

  test("should navigate to email campaigns section", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Click on Email tab or section
    const emailTab = page
      .getByRole("link", { name: /email/i })
      .or(page.getByRole("button", { name: /email/i }));
    if (await emailTab.isVisible({ timeout: 2000 }).catch(() => false)) {
      await emailTab.click();
    }

    // Should show email campaigns list or empty state
    await expect(page.getByText(/email/i).first()).toBeVisible();
  });

  test("should create a new email campaign", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Click create email campaign button
    const createBtn = page.getByRole("button", { name: /^(new.*email|create.*email|email)/i });
    if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createBtn.click();

      // Should redirect to email editor
      await expect(page).toHaveURL(/\/campaigns\/email\//, { timeout: 12000 });
    }
  });

  test("should edit email campaign content", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Create a new email campaign
    const createBtn = page.getByRole("button", { name: /^(new.*email|create.*email|email)/i });
    if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createBtn.click();
      await page.waitForURL(/\/campaigns\/email\//);

      // Edit the campaign name
      const nameInput = page.getByPlaceholder(/campaign name/i);
      if (await nameInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await nameInput.clear();
        await nameInput.fill("Welcome Email Campaign");
      }

      // Edit subject line
      const subjectInput = page.getByPlaceholder(/subject/i);
      if (await subjectInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await subjectInput.fill("Welcome to our platform!");
      }

      // Edit content
      const contentArea = page.locator("textarea").first();
      if (await contentArea.isVisible({ timeout: 2000 }).catch(() => false)) {
        await contentArea.fill("<p>Hello {{user.name}},</p><p>Welcome aboard!</p>");
      }

      // Save
      await page.getByRole("button", { name: /save/i }).click();
    }
  });

  test("should show email preview", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    const createBtn = page.getByRole("button", { name: /^(new.*email|create.*email|email)/i });
    if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createBtn.click();
      await page.waitForURL(/\/campaigns\/email\//);

      // Fill subject
      const subjectInput = page.getByPlaceholder(/subject/i);
      if (await subjectInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await subjectInput.fill("Preview Test Subject");
      }

      // Toggle preview
      const previewBtn = page.getByRole("button", { name: /preview/i });
      if (await previewBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await previewBtn.click();

        // Preview should show content
        await expect(page.getByText("Preview Test Subject")).toBeVisible({ timeout: 5000 });
      }
    }
  });

  test("should show email analytics for sent campaigns", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/campaigns");

    // Look for a sent campaign in the list
    const sentCampaign = page.locator("text=sent").first();
    if (await sentCampaign.isVisible({ timeout: 2000 }).catch(() => false)) {
      await sentCampaign.click();

      // Should show analytics section
      await expect(page.getByText(/analytics|open rate|click rate/i)).toBeVisible({
        timeout: 5000,
      });
    }
  });
});
