import { test, expect } from "./fixtures";
import type { Id } from "@answel/convex/dataModel";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import { updateWorkspaceMemberPermissions } from "./helpers/test-data";
const hasAdminSecret = Boolean(process.env.TEST_ADMIN_SECRET);

// Auth is handled by global setup via storageState in playwright.config.ts

async function openSettings(page: import("@playwright/test").Page): Promise<void> {
  await gotoWithAuthRecovery(page, "/settings");
  await expect(page.getByRole("heading", { name: /^settings$/i })).toBeVisible({
    timeout: 15000,
  });
}

async function openInviteDialog(page: import("@playwright/test").Page): Promise<void> {
  const trigger = page.locator("#team-members").getByRole("button", { name: /^invite$/i }).first();
  await expect(trigger).toBeVisible({ timeout: 15000 });
  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10000 });
}

async function openTeamMembersSection(page: import("@playwright/test").Page): Promise<void> {
  const sectionContent = page.locator("#team-members-content");
  if (!(await sectionContent.isVisible().catch(() => false))) {
    await page.getByTestId("settings-nav-link-team-members").click();
  }
  await expect(sectionContent).toBeVisible({ timeout: 15000 });
}

async function openSignupSection(page: import("@playwright/test").Page): Promise<void> {
  const sectionContent = page.locator("#signup-auth");
  if (!(await sectionContent.isVisible().catch(() => false))) {
    await page.getByTestId("settings-nav-link-security").click();
  }
  await expect(sectionContent).toBeVisible({ timeout: 15000 });
}

async function openSecuritySection(page: import("@playwright/test").Page): Promise<void> {
  const sectionContent = page.locator("#security-content");
  if (!(await sectionContent.isVisible().catch(() => false))) {
    await page.getByTestId("settings-nav-link-security").click();
  }
  await expect(sectionContent).toBeVisible({ timeout: 15000 });
}

test.describe("Settings & Team Management", () => {
  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    const ok = await ensureAuthenticatedInPage(page);
    if (!ok) {
      test.skip(true, "[settings.spec] Could not authenticate test page");
    }
  });

  test("should navigate to settings page", async ({ page }) => {
    await openSettings(page);
  });

  test("should display team members section", async ({ page }) => {
    await openSettings(page);
    await openTeamMembersSection(page);
    await expect(page.locator("#team-members").getByText("Invite Team Member")).toBeVisible();
  });

  test("should show current user in team list", async ({ page, testState }) => {
    await openSettings(page);
    await openTeamMembersSection(page);
    const userEmail = page.getByText(testState.email, { exact: false }).first();
    await expect(userEmail).toBeVisible({ timeout: 15000 });
  });

  test("should show invite team member form", async ({ page }) => {
    await openSettings(page);
    await openTeamMembersSection(page);
    await openInviteDialog(page);
    await expect(page.getByLabel("Invite emails")).toBeVisible({ timeout: 5000 });
  });

  test("should validate email format for invitation", async ({ page }) => {
    await openSettings(page);
    await openTeamMembersSection(page);
    await openInviteDialog(page);
    const emailInput = page.getByLabel("Invite emails");
    await expect(emailInput).toBeVisible({ timeout: 10000 });
    await emailInput.fill("invalid-email");
    await page.getByRole("dialog").getByRole("button", { name: /^invite$/i }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible({ timeout: 10000 });
  });

  test("should show role selector for invitations", async ({ page }) => {
    await openSettings(page);
    await openTeamMembersSection(page);
    await openInviteDialog(page);
    const roleSelector = page.getByLabel("Invite role");
    await expect(roleSelector).toBeVisible({ timeout: 10000 });
    await expect(roleSelector).toContainText(/viewer/i);
  });

  test("should show authentication settings", async ({ page }) => {
    await openSettings(page);
    await openSignupSection(page);
    // Sign-in methods are described under "Signup Settings" (no password since #176).
    await expect(
      page.locator("#signup-auth").getByText("Sign-in methods", { exact: true })
    ).toBeVisible({ timeout: 15000 });
  });

  test("should show security permission denied state when settings.security is missing", async ({
    page,
    testState,
  }) => {
    test.skip(!hasAdminSecret, "TEST_ADMIN_SECRET is required for permission mutation checks.");
    const workspaceId = testState.workspaceId as Id<"workspaces">;

    try {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, [
        "settings.workspace",
        "users.read",
      ]);
      await openSettings(page);
      await openSecuritySection(page);

      await expect(page.getByTestId("security-settings-denied")).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId("security-settings-denied")).toContainText(
        /permission denied/i
      );
    } finally {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
    }
  });
});
