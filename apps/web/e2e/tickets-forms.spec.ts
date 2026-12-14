import { test, expect } from "./fixtures";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import { openTicketFormEditor } from "./helpers/tickets";

test.describe("Tickets", () => {
  test.describe.configure({ timeout: 120000 });

  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    await ensureAuthenticatedInPage(page);
  });

  test("should navigate to ticket forms page", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets/forms");
    await expect(page).toHaveURL(/\/tickets\/forms/, { timeout: 10000 });
    await expect(page.getByRole("heading", { name: /ticket forms/i })).toBeVisible({
      timeout: 10000,
    });
  });

  test("should create a new ticket form", async ({ page }) => {
    await openTicketFormEditor(page);

    const formNameInput = page.getByPlaceholder(/form name/i).first();
    await formNameInput.fill("Customer Support Form");

    const saveButton = page.getByRole("button", { name: /^save$/i }).first();
    await expect(saveButton).toBeVisible({ timeout: 5000 });
    await saveButton.click();

    await expect(page.getByText("Customer Support Form").first()).toBeVisible({ timeout: 10000 });
  });

  test("should add fields to ticket form", async ({ page }) => {
    await openTicketFormEditor(page);

    const fieldCards = page.locator(".max-w-lg .space-y-4 > div");
    const countBefore = await fieldCards.count();

    const shortTextFieldButton = page.getByRole("button", { name: /short text/i }).first();
    await expect(shortTextFieldButton).toBeVisible({ timeout: 5000 });
    await shortTextFieldButton.click();

    await expect(fieldCards).toHaveCount(countBefore + 1, { timeout: 5000 });
    expect(page.url()).toContain("/tickets/forms");
  });
});
