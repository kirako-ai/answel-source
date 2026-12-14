import { test, expect } from "./fixtures";
import { ensureAuthenticatedInPage, gotoWithAuthRecovery } from "./helpers/auth-refresh";

const AUTH_ROUTE_RE = /\/(login|signup)(\/|$|\?)/;

function isAuthRoute(page: import("@playwright/test").Page): boolean {
  try {
    return AUTH_ROUTE_RE.test(new URL(page.url()).pathname);
  } catch {
    return AUTH_ROUTE_RE.test(page.url());
  }
}

async function openSettings(page: import("@playwright/test").Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await gotoWithAuthRecovery(page, "/ai-agent?tab=support");
    await page.waitForLoadState("networkidle").catch(() => {});

    if (isAuthRoute(page)) {
      const recovered = await ensureAuthenticatedInPage(page);
      if (!recovered) {
        await page.waitForTimeout(500);
      }
      continue;
    }

    const saveButton = page.getByRole("button", { name: /save ai settings/i });
    if (await saveButton.isVisible({ timeout: 10000 }).catch(() => false)) {
      return;
    }

    await page.waitForTimeout(500);
  }

  await expect(page.getByRole("button", { name: /save ai settings/i })).toBeVisible({
    timeout: 15000,
  });
}

test.describe("Web Admin - AI Agent Settings", () => {
  test.beforeEach(async ({ page }) => {
    const ok = await ensureAuthenticatedInPage(page);
    if (!ok) {
      throw new Error("Failed to authenticate AI settings E2E context");
    }
  });

  test("should display AI Agent section on AI Agent hub", async ({ page }) => {
    await openSettings(page);

    await expect(page.getByRole("button", { name: /save ai settings/i })).toBeVisible({
      timeout: 15000,
    });
  });

  test("should toggle AI agent enable/disable", async ({ page }) => {
    await openSettings(page);

    const toggleButton = page.getByRole("switch", { name: /enable ai agent/i }).first();
    await expect(toggleButton).toBeVisible({ timeout: 5000 });
    await toggleButton.click();

    await expect(toggleButton).toBeVisible();
  });

  test("should save AI agent settings", async ({ page }) => {
    await openSettings(page);

    const saveButton = page.getByRole("button", { name: /save ai settings/i });
    await expect(saveButton).toBeVisible({ timeout: 5000 });
    await saveButton.click();

    await page.waitForLoadState("networkidle").catch(() => {});
  });

  test("should display AI personality settings when enabled", async ({ page }) => {
    await openSettings(page);

    const personalityField = page.getByText(/ai personality/i);
    const isEnabled = await personalityField.isVisible({ timeout: 3000 }).catch(() => false);

    if (!isEnabled) {
      const toggleButton = page.getByRole("switch", { name: /enable ai agent/i }).first();
      await toggleButton.click();
    }

    await expect(page.getByText(/ai personality/i)).toBeVisible({ timeout: 5000 });
  });
});
