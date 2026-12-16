import { test, expect } from "./fixtures";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";

async function openSettings(page: import("@playwright/test").Page): Promise<void> {
  await gotoWithAuthRecovery(page, "/settings");
  await expect(page.getByRole("heading", { name: /^settings$/i })).toBeVisible({ timeout: 15000 });
}

test.describe("Settings Navigation UX", () => {
  test.describe.configure({ timeout: 120000 });

  test.beforeAll(async () => {
    await refreshAuthState();
  });

  test.beforeEach(async ({ page }) => {
    const refreshed = await refreshAuthState();
    expect(refreshed).toBe(true);
    const authed = await ensureAuthenticatedInPage(page);
    expect(authed).toBe(true);
  });

  test("desktop switches sections from the section navigation", async ({ page }) => {
    await openSettings(page);

    await expect(page.getByTestId("settings-nav-link-security")).toBeVisible();
    await expect(page.locator("#workspace-content")).toBeVisible();

    await page.getByTestId("settings-nav-link-security").click();
    await expect(page.locator("#security-content")).toBeVisible();
    await expect(page.locator("#workspace-content")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /add origin/i })).toBeVisible();

    await page.getByTestId("settings-nav-link-messenger").click();
    await expect(page.locator("#messenger-content")).toBeVisible();
    await expect(page.locator("#security-content")).toHaveCount(0);
  });

  test("mobile uses the same section navigation", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSettings(page);

    await expect(page.getByTestId("settings-nav-mobile")).toHaveCount(0);

    await expect(page.locator("#security-content")).toHaveCount(0);
    await page.getByTestId("settings-nav-link-security").click();
    await expect(page.locator("#security-content")).toBeVisible();
  });

  test("deep links open target section", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/settings?section=allowed-origins");

    await expect(page).toHaveURL(/section=allowed-origins/);
    await expect(page.locator("#security-content")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#allowed-origins")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /add origin/i })).toBeVisible();
  });

  test("relocated sections show hub links and remain available on their hubs", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/settings?section=ai-agent");
    await expect(page.getByRole("link", { name: /open ai agent/i })).toBeVisible({
      timeout: 15000,
    });

    await gotoWithAuthRecovery(page, "/settings?section=installations");
    await expect(page.getByRole("link", { name: /open developers/i })).toBeVisible({
      timeout: 15000,
    });

    await gotoWithAuthRecovery(page, "/onboarding");
    await expect(page.getByText(/install the widget or a mobile sdk/i)).toBeVisible({
      timeout: 15000,
    });
  });
});
