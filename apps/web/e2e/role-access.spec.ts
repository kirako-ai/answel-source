import { test, expect } from "./fixtures";
import type { Id } from "@answel/convex/dataModel";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import { seedSurvey, updateWorkspaceMemberPermissions } from "./helpers/test-data";

// A member with the agent's or the viewer's permissions opens the pages they cannot use (#317):
// an access-denied message, never a crash, an empty list or an endless "Loading...".

const hasAdminSecret = Boolean(process.env.TEST_ADMIN_SECRET);

// Mirrors ROLE_PERMISSIONS in packages/convex/convex/permissions.ts.
const AGENT_PERMISSIONS = [
  "conversations.read",
  "conversations.reply",
  "conversations.assign",
  "conversations.close",
  "users.read",
  "articles.read",
  "snippets.manage",
  "checklists.manage",
];
const VIEWER_PERMISSIONS = ["conversations.read", "users.read", "articles.read", "audit.read"];

const DENIED_FOR_AGENT = [
  "/surveys",
  "/campaigns",
  "/outbound",
  "/tooltips",
  "/tours",
  "/segments",
];
const DENIED_FOR_VIEWER = [...DENIED_FOR_AGENT, "/snippets", "/checklists"];
// Pages every member reads: they must open without an error for both roles. The member of the
// test workspace keeps the admin role (only the permission list changes), so the settings page,
// whose sections follow the role, is covered by settings.spec.ts instead.
const OPEN_TO_BOTH = ["/inbox", "/tickets", "/contacts"];

test.describe("Access by role", () => {
  test.describe.configure({ timeout: 180000 });

  test.beforeEach(async ({ page }) => {
    test.skip(!hasAdminSecret, "TEST_ADMIN_SECRET is required for permission mutation checks.");
    await refreshAuthState();
    await ensureAuthenticatedInPage(page);
  });

  async function expectNoCrash(page: import("@playwright/test").Page): Promise<void> {
    await expect(page.getByRole("heading", { name: /something went wrong/i })).toHaveCount(0);
  }

  for (const [role, permissions, denied] of [
    ["agent", AGENT_PERMISSIONS, DENIED_FOR_AGENT],
    ["viewer", VIEWER_PERMISSIONS, DENIED_FOR_VIEWER],
  ] as const) {
    test(`${role}: pages that need another permission show access denied`, async ({
      page,
      testState,
    }) => {
      const workspaceId = testState.workspaceId as Id<"workspaces">;
      const survey = await seedSurvey(workspaceId, { name: `E2E role ${role} ${Date.now()}` });
      try {
        await updateWorkspaceMemberPermissions(workspaceId, testState.email, [...permissions]);
        for (const path of [...denied, `/surveys/${survey.surveyId}`]) {
          await gotoWithAuthRecovery(page, path);
          await expect(page.getByTestId("access-denied"), path).toBeVisible({ timeout: 15000 });
          await expect(page.getByText("New Survey"), path).toHaveCount(0);
          await expectNoCrash(page);
        }
      } finally {
        await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
      }
    });

    test(`${role}: the pages open to every member do not crash`, async ({ page, testState }) => {
      const workspaceId = testState.workspaceId as Id<"workspaces">;
      try {
        await updateWorkspaceMemberPermissions(workspaceId, testState.email, [...permissions]);
        for (const path of OPEN_TO_BOTH) {
          await gotoWithAuthRecovery(page, path);
          await expect(page.getByTestId("access-denied"), path).toHaveCount(0);
          await expectNoCrash(page);
        }
      } finally {
        await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
      }
    });
  }

  test("the agent keeps snippets and checklists", async ({ page, testState }) => {
    const workspaceId = testState.workspaceId as Id<"workspaces">;
    try {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, AGENT_PERMISSIONS);
      for (const path of ["/snippets", "/checklists"]) {
        await gotoWithAuthRecovery(page, path);
        await expect(page.getByTestId("access-denied"), path).toHaveCount(0);
        await expectNoCrash(page);
      }
    } finally {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
    }
  });
});
