import { test, expect, type Page } from "@playwright/test";
import { resolveE2EBackendUrl } from "./helpers/e2e-env";
import { requestAndSubmitEmailCode, waitForTestEmailCode } from "./helpers/email-code-auth";

const BACKEND_URL = resolveE2EBackendUrl();
const AUTH_ROUTE_RE = /\/(login|signup)(\/|$|\?)/;
const PROVIDER_BUTTONS = [/continue with google/i, /continue with github/i, /continue with apple/i];

/**
 * Authentication E2E Tests
 *
 * Sign-in and sign-up are by e-mail code or with Google, GitHub or Apple: there is no password.
 * E-mail code flows use @test.example.com addresses, whose code the test deployment keeps
 * instead of mailing it. Provider buttons are only checked, never followed.
 *
 * IMPORTANT: These tests run in the chromium-no-auth project which has
 * storageState: undefined to ensure they start fresh without auth state.
 */

async function openAuthPage(page: Page, path: "/login" | "/signup"): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});

  // Connect to the backend first when the app asks for it.
  const backendSelector = page.getByRole("heading", { name: /connect to backend/i });
  if (await backendSelector.isVisible({ timeout: 3000 }).catch(() => false)) {
    await page.getByLabel(/backend url/i).fill(BACKEND_URL);
    await page.getByRole("button", { name: /connect/i }).click();
    await page.waitForLoadState("networkidle").catch(() => {});
  }

  await expect(
    page.getByRole("heading", { name: /answel|welcome back|create your account|sign in/i }).first()
  ).toBeVisible({ timeout: 15000 });
}

async function expectProviderButtonsAndNoPassword(page: Page): Promise<void> {
  for (const name of PROVIDER_BUTTONS) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  await expect(page.locator("input[type='password']")).toHaveCount(0);
  await expect(page.getByLabel(/password/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /password/i })).toHaveCount(0);
}

test.describe("Authentication - Login Flows", () => {
  test.beforeEach(async ({ page, context }) => {
    // Clear any existing auth state to ensure clean test isolation
    await context.clearCookies();

    // Navigate to app and check if logged in - logout if so
    await page.goto("/");
    await page.waitForTimeout(1000);

    // If we're not on login page, we might be logged in - try to logout
    if (!page.url().includes("/login") && !page.url().includes("/signup")) {
      // Look for user menu or settings to logout
      const userMenu = page
        .locator("[data-testid='user-menu']")
        .or(page.getByRole("button", { name: /account|profile|settings/i }));
      if (await userMenu.isVisible({ timeout: 2000 }).catch(() => false)) {
        await userMenu.click();
        const logoutBtn = page
          .getByRole("menuitem", { name: /log.*out|sign.*out/i })
          .or(page.getByText(/log.*out|sign.*out/i));
        if (await logoutBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await logoutBtn.click();
          await page.waitForURL(/login|signup/, { timeout: 5000 }).catch(() => {});
        }
      }
      // Clear cookies again after logout attempt
      await context.clearCookies();
    }

    // Clear localStorage
    await page.evaluate(() => localStorage.clear());
  });

  test("should show the e-mail code form on the login page", async ({ page }) => {
    await openAuthPage(page, "/login");

    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /send verification code/i })).toBeVisible();
  });

  test("should show Google, GitHub and Apple buttons and no password field on login", async ({
    page,
  }) => {
    await openAuthPage(page, "/login");
    await expectProviderButtonsAndNoPassword(page);
  });

  test("should ask for the e-mailed code after requesting it", async ({ page }) => {
    const testEmail = `e2e-auth-${Date.now()}@test.example.com`;

    await openAuthPage(page, "/login");
    await page.getByLabel("Email", { exact: true }).fill(testEmail);
    await page.getByRole("button", { name: /send verification code/i }).click();

    await expect(page.getByRole("heading", { name: /enter verification code/i })).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByPlaceholder("000000")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    // The test deployment kept the 6-digit code instead of mailing it.
    expect(await waitForTestEmailCode(testEmail)).toMatch(/^\d{6}$/);
  });
});

test.describe("Authentication - Signup Flows", () => {
  test.beforeEach(async ({ context }) => {
    // Clear any existing auth state
    await context.clearCookies();
  });

  test("should show the e-mail code form on the signup page", async ({ page }) => {
    await openAuthPage(page, "/signup");

    await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByLabel(/workspace name/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /send verification code/i })).toBeVisible();
  });

  test("should show Google, GitHub and Apple buttons and no password field on signup", async ({
    page,
  }) => {
    await openAuthPage(page, "/signup");
    await expectProviderButtonsAndNoPassword(page);
  });

  test("should sign up with an e-mail code", async ({ page }) => {
    const testEmail = `e2e-auth-${Date.now()}@test.example.com`;

    await openAuthPage(page, "/signup");
    await page.getByLabel("Name", { exact: true }).fill("Auth Test User");
    await page.getByLabel("Email", { exact: true }).fill(testEmail);
    await page.getByLabel(/workspace name/i).fill(`Auth Test Workspace ${Date.now()}`);

    await requestAndSubmitEmailCode(page, testEmail);

    await page.waitForURL((url) => !AUTH_ROUTE_RE.test(url.pathname), { timeout: 60000 });
  });

  // #64: with an account already signed in on the browser, the page stayed on "Verifying..."
  // and the name and workspace name typed in the form were never saved.
  test("should sign up a second account from a signed-in browser and save its details", async ({
    page,
  }) => {
    const stamp = Date.now();
    const firstEmail = `e2e-auth-first-${stamp}@test.example.com`;
    const secondEmail = `e2e-auth-second-${stamp}@test.example.com`;
    const secondWorkspace = `Second Workspace ${stamp}`;

    await openAuthPage(page, "/signup");
    await page.getByLabel("Name", { exact: true }).fill("First User");
    await page.getByLabel("Email", { exact: true }).fill(firstEmail);
    await requestAndSubmitEmailCode(page, firstEmail);
    await page.waitForURL((url) => !AUTH_ROUTE_RE.test(url.pathname), { timeout: 60000 });

    await openAuthPage(page, "/signup");
    await page.getByLabel("Name", { exact: true }).fill("Second User");
    await page.getByLabel("Email", { exact: true }).fill(secondEmail);
    await page.getByLabel(/workspace name/i).fill(secondWorkspace);
    await requestAndSubmitEmailCode(page, secondEmail);

    // Shorter than the page's fallback full load (15 s): the new session is picked up in place
    await page.waitForURL((url) => !AUTH_ROUTE_RE.test(url.pathname), { timeout: 12000 });

    await page.goto("/inbox");
    await expect(page.getByTestId("workspace-selector-trigger")).toHaveAccessibleName(
      new RegExp(secondWorkspace),
      { timeout: 30000 }
    );
  });
});

test.describe("Authentication - Navigation", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("should navigate between login and signup pages", async ({ page }) => {
    await page.goto("/login");

    // Handle backend connection
    const backendSelector = page.getByRole("heading", { name: /connect to backend/i });
    if (await backendSelector.isVisible({ timeout: 2000 }).catch(() => false)) {
      await page.getByLabel(/backend url/i).fill(BACKEND_URL);
      await page.getByRole("button", { name: /connect/i }).click();
    }

    // Should have link to signup
    await expect(page.getByRole("link", { name: /sign up/i })).toBeVisible({ timeout: 10000 });

    // Navigate to signup
    await page.getByRole("link", { name: /sign up/i }).click();

    // Should be on signup page
    await expect(page).toHaveURL(/signup/, { timeout: 10000 });
  });
});
