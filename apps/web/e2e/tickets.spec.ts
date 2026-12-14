import { test, expect } from "./fixtures";
import {
  ensureAuthenticatedInPage,
  gotoWithAuthRecovery,
  refreshAuthState,
} from "./helpers/auth-refresh";
import {
  createUniqueLabel,
  escapeRegExp,
  ensureTicketsPageReady,
  openCreateTicketModal,
  createTicketFromModal,
  openTicketDetailBySubject,
  getStatusFilter,
} from "./helpers/tickets";

test.describe("Tickets", () => {
  test.describe.configure({ timeout: 120000 });

  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    await ensureAuthenticatedInPage(page);
  });

  test("should display tickets page", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");
    await expect(page.getByRole("heading", { name: /tickets/i }).first()).toBeVisible({
      timeout: 10000,
    });
  });

  test("should show empty state when search has no matches", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");
    await page.getByPlaceholder(/search tickets/i).fill(createUniqueLabel("no-match"));
    await expect(page.getByText(/no tickets found/i)).toBeVisible({ timeout: 10000 });
  });

  test("should open create ticket modal", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");
    await openCreateTicketModal(page);

    await expect(page.getByPlaceholder(/brief description of the issue/i)).toBeVisible();
    await expect(page.locator(".fixed textarea, [role='dialog'] textarea").first()).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Priority")).toBeVisible();
  });

  test("should create a new ticket", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");

    const subject = createUniqueLabel("Test Ticket Subject");
    await createTicketFromModal(page, subject);
    await expect(page.getByText(subject).first()).toBeVisible({ timeout: 10000 });
  });

  test("should filter tickets by status", async ({ page }) => {
    await ensureTicketsPageReady(page);

    const statusFilter = await getStatusFilter(page);

    await statusFilter.click();
    await page.getByRole("option", { name: /submitted/i }).click();
    await expect(statusFilter).toContainText(/submitted/i);

    await statusFilter.click();
    await page.getByRole("option", { name: /all status/i }).click();
    await expect(statusFilter).toContainText(/all status/i);
  });

  test("should navigate to ticket detail page", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");

    const subject = createUniqueLabel("Detail View Test Ticket");
    await createTicketFromModal(page, subject, "Testing ticket detail view");
    await openTicketDetailBySubject(page, subject);

    await expect(page).toHaveURL(/\/tickets\/.+/, { timeout: 10000 });
    await expect(
      page.getByRole("heading", { name: new RegExp(escapeRegExp(subject), "i") })
    ).toBeVisible({
      timeout: 10000,
    });
  });

  test("should update ticket status", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");

    const subject = createUniqueLabel("Status Update Test");
    await createTicketFromModal(page, subject, "Testing status update");
    await openTicketDetailBySubject(page, subject);

    const statusSelect = page.getByTestId("ticket-status-select");
    await expect(statusSelect).toBeVisible({ timeout: 5000 });
    await statusSelect.click();
    await page.getByRole("option", { name: /in progress/i }).click();
    await expect(statusSelect).toContainText(/in progress/i, { timeout: 5000 });
  });

  test("should resolve ticket", async ({ page }) => {
    await gotoWithAuthRecovery(page, "/tickets");

    const subject = createUniqueLabel("Resolve Test Ticket");
    await createTicketFromModal(page, subject, "Testing ticket resolution");
    await openTicketDetailBySubject(page, subject);

    const statusSelect = page.getByTestId("ticket-status-select");
    await expect(statusSelect).toBeVisible({ timeout: 5000 });
    await statusSelect.click();
    await page.getByRole("option", { name: /^resolved$/i }).click();
    await expect(statusSelect).toContainText(/resolved/i, { timeout: 5000 });
  });
});
