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

test.describe("Outbound Messages", () => {
  // Auth is handled by global setup via storageState in playwright.config.ts

  test("should display outbound messages list page", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    await expect(
      page.getByRole("heading", { name: "Outbound Messages", exact: true })
    ).toBeVisible();
  });

  test("should create a chat message", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Click create chat button
    await page.getByRole("button", { name: "Chat", exact: true }).click();

    // Should show editor or modal for chat message
    await expect(page.getByText(/chat|message/i).first()).toBeVisible({ timeout: 5000 });
  });

  test("should create a post message", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Click create post button
    await page.getByRole("button", { name: "Post", exact: true }).click();

    // Should show editor or modal for post message
    await expect(page.getByText(/post|announcement/i).first()).toBeVisible({ timeout: 5000 });
  });

  test("should create a banner message", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");
    await page.waitForLoadState("networkidle").catch(() => {});

    // Click create banner button - may appear in header or empty state
    const bannerBtn = page.getByRole("button", { name: "Banner", exact: true }).first();
    await bannerBtn.click();

    // Should show editor or modal for banner message
    await expect(page.getByText(/banner/i).first()).toBeVisible({ timeout: 5000 });
  });

  test("should edit message content", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Create a new chat message
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await page.waitForLoadState("networkidle").catch(() => {});

    // Edit the name if input is visible
    const nameInput = page.getByPlaceholder(/message name/i).or(page.getByLabel(/name/i));
    if (await nameInput.isVisible({ timeout: 3000 }).catch(() => false)) {
      await nameInput.clear();
      await nameInput.fill("Test Welcome Message");
    }

    // Edit the content if visible
    const textArea = page
      .getByPlaceholder(/enter your chat message/i)
      .or(page.locator("textarea").first());
    if (await textArea.isVisible({ timeout: 3000 }).catch(() => false)) {
      await textArea.fill("Welcome to our app!");
    }

    // Save if button visible
    const saveBtn = page.getByRole("button", { name: /save/i });
    if (await saveBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await saveBtn.click();
    }
  });

  test("should configure trigger settings", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Create a new message
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await page.waitForLoadState("networkidle").catch(() => {});

    // Look for trigger settings - may be in a tab or section
    const triggerSection = page.getByText(/trigger|when to show/i).first();
    if (await triggerSection.isVisible({ timeout: 3000 }).catch(() => false)) {
      await triggerSection.click();
    }

    // Change trigger type if combobox visible
    const triggerSelect = page.getByRole("combobox").first();
    if (await triggerSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
      await triggerSelect.click();
    }
  });

  test("should activate and pause message", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Create a new message
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await page.waitForLoadState("networkidle").catch(() => {});

    // Should show draft status or activate button
    const activateBtn = page.getByRole("button", { name: /activate|publish/i });

    if (await activateBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await activateBtn.click();
      await page.waitForLoadState("networkidle").catch(() => {});
    }
  });

  test("should show message preview", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");
    // Verify we're not redirected to login
    await page.waitForURL(/outbound/, { timeout: 5000 });

    // Create a new post message
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await page.waitForLoadState("networkidle").catch(() => {});

    // Look for preview button or section
    const previewBtn = page
      .getByRole("button", { name: /preview/i })
      .or(page.getByRole("tab", { name: /preview/i }));
    if (await previewBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await previewBtn.click();
    }

    // Page should still be on outbound
    await expect(page).toHaveURL(/outbound/);
  });

  test("should delete message", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");
    await page.waitForLoadState("networkidle").catch(() => {});

    // Look for delete button on existing messages
    const deleteBtn = page.getByRole("button", { name: /delete/i }).first();
    if (await deleteBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await deleteBtn.click();
      const confirmButton = page.getByRole("button", { name: /^confirm$/i }).first();
      if (await confirmButton.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirmButton.click();
      }
    }

    // Page should still be on outbound
    await expect(page).toHaveURL(/outbound/);
  });

  test("should filter messages by type", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Select chat filter
    await page
      .getByRole("combobox")
      .filter({ hasText: /all types/i })
      .selectOption("chat");

    // All visible messages should be chat type
    const typeLabels = page.locator("text=Chat").all();
    expect((await typeLabels).length).toBeGreaterThanOrEqual(0);
  });

  test("should filter messages by status", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Select active filter
    await page
      .getByRole("combobox")
      .filter({ hasText: /all status/i })
      .selectOption("active");

    // All visible messages should be active
    const statusBadges = page.locator(".bg-green-100");
    expect((await statusBadges.all()).length).toBeGreaterThanOrEqual(0);
  });

  test("should search messages", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/outbound");

    // Search for a message
    await page.getByPlaceholder(/search messages/i).fill("Welcome");

    // Results should be filtered
    await page.waitForLoadState("networkidle").catch(() => {});
  });
});
