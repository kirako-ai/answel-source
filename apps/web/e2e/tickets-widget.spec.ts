import { test, expect } from "./fixtures";
import { ensureAuthenticatedInPage, refreshAuthState } from "./helpers/auth-refresh";
import { createUniqueLabel, openWidgetTicketsTab, createTicketInWidget } from "./helpers/tickets";

test.describe("Customer Ticket View", () => {
  test.describe.configure({ timeout: 90000 });

  test.beforeEach(async ({ page }) => {
    await refreshAuthState();
    await ensureAuthenticatedInPage(page);
  });

  test("should display customer tickets in widget", async ({ page, testState }) => {
    const widget = await openWidgetTicketsTab(page, testState.workspaceId);

    const hasAnyState =
      (await widget
        .locator(".answel-empty-list")
        .isVisible({ timeout: 1500 })
        .catch(() => false)) ||
      (await widget
        .locator(".answel-ticket-item")
        .first()
        .isVisible({ timeout: 1500 })
        .catch(() => false));
    expect(hasAnyState).toBe(true);
  });

  test("should show ticket details in widget", async ({ page, testState }) => {
    const subject = createUniqueLabel("Widget Detail Ticket");
    const widget = await createTicketInWidget(page, subject, testState.workspaceId);

    await expect(widget.locator(".answel-ticket-detail")).toBeVisible({ timeout: 10000 });
    await expect(widget.locator(".answel-ticket-detail-subject")).toContainText(subject);
    await expect(widget.locator(".answel-ticket-status")).toBeVisible();
  });

  test("should allow customer to submit ticket via widget form", async ({ page, testState }) => {
    const subject = createUniqueLabel("Widget Submit Ticket");
    const widget = await createTicketInWidget(page, subject, testState.workspaceId);

    await expect(widget.locator(".answel-ticket-detail-subject")).toContainText(subject, {
      timeout: 10000,
    });
  });

  test("should allow customer to add comment to ticket", async ({ page, testState }) => {
    const subject = createUniqueLabel("Widget Comment Ticket");
    const widget = await createTicketInWidget(page, subject, testState.workspaceId);

    const comment = createUniqueLabel("This is a test reply from customer");
    const replyInput = widget.locator(".answel-ticket-reply-input");
    await expect(replyInput).toBeVisible({ timeout: 10000 });
    await replyInput.fill(comment);

    const sendButton = widget.locator(".answel-ticket-reply-send");
    await expect(sendButton).toBeVisible({ timeout: 5000 });
    await sendButton.click();

    await expect(widget.getByText(comment)).toBeVisible({ timeout: 10000 });
  });
});
