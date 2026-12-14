import { test, expect } from "./fixtures";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import {
  createTicketForVisitor,
  seedVisitor,
  updateWorkspaceMemberPermissions,
} from "./helpers/test-data";
import type { Id } from "@answel/convex/dataModel";

test.describe("Tickets", () => {
  test.describe.configure({ timeout: 120000 });

  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    await ensureAuthenticatedInPage(page);
  });

  test("shows permission denied state when conversations.read is missing", async ({
    page,
    testState,
  }) => {
    const workspaceId = testState.workspaceId as Id<"workspaces">;

    try {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, ["conversations.reply"]);
      await gotoWithAuthRecovery(page, "/tickets");

      await expect(page.getByTestId("tickets-page-heading")).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId("tickets-error-state")).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId("tickets-error-state")).toContainText(/permission denied/i);
    } finally {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
    }
  });

  test("shows ticket detail permission denied state when conversations.read is missing", async ({
    page,
    testState,
  }) => {
    const workspaceId = testState.workspaceId as Id<"workspaces">;

    const visitor = await seedVisitor(workspaceId, {
      name: `E2E Ticket Denied Visitor ${Date.now()}`,
      email: `e2e-ticket-denied-${Date.now()}@test.example.com`,
    });
    const ticket = await createTicketForVisitor(workspaceId, visitor.visitorId, {
      subject: `E2E Ticket Denied Detail ${Date.now()}`,
      status: "submitted",
      priority: "normal",
    });

    try {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, ["conversations.reply"]);
      await gotoWithAuthRecovery(page, `/tickets/${ticket.ticketId}`);

      await expect(page.getByTestId("tickets-detail-error-state")).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId("tickets-detail-error-state")).toContainText(
        /permission denied/i
      );
    } finally {
      await updateWorkspaceMemberPermissions(workspaceId, testState.email, []);
    }
  });
});
