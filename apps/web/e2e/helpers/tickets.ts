import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ensureAuthenticatedInPage, gotoWithAuthRecovery } from "./auth-refresh";
import { openWidgetChat } from "./widget-helpers";

export const getWidgetDemoRoute = (workspaceId?: string) =>
  workspaceId ? `/widget-demo?workspaceId=${workspaceId}` : "/widget-demo";

export function createUniqueLabel(prefix: string): string {
  return `${prefix} ${Date.now()}`;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function gotoProtectedTicketRoute(
  page: Page,
  path: string,
  readyLocatorFactory: () => Locator
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await gotoWithAuthRecovery(page, path);

    const readyLocator = readyLocatorFactory();
    const isReady = await readyLocator.isVisible({ timeout: 6000 }).catch(() => false);
    if (isReady) {
      return;
    }

    const authed = await ensureAuthenticatedInPage(page);
    if (!authed) {
      await page.waitForTimeout(500);
    }
  }

  await expect(readyLocatorFactory()).toBeVisible({ timeout: 15000 });
}

export async function ensureTicketsPageReady(page: Page): Promise<void> {
  await gotoProtectedTicketRoute(page, "/tickets", () =>
    page.getByRole("heading", { name: /tickets/i }).first()
  );
}

export async function openCreateTicketModal(page: Page): Promise<void> {
  await ensureTicketsPageReady(page);

  const newTicketButton = page.getByRole("button", { name: /new ticket|create ticket/i }).first();
  await expect(newTicketButton).toBeVisible({ timeout: 10000 });

  const modalHeading = page.getByRole("heading", { name: /create (new )?ticket/i });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await newTicketButton.click({ timeout: 5000 });
    } catch {
      await newTicketButton.click({ force: true, timeout: 5000 });
    }

    if (await modalHeading.isVisible({ timeout: 3000 }).catch(() => false)) {
      return;
    }
  }

  await expect(modalHeading).toBeVisible({ timeout: 10000 });
}

export async function createTicketFromModal(
  page: Page,
  subject: string,
  description = "This is an E2E ticket description"
): Promise<void> {
  await openCreateTicketModal(page);

  await page.getByPlaceholder(/brief description of the issue/i).fill(subject);
  const descriptionInput = page.locator(".fixed textarea, [role='dialog'] textarea").first();
  await expect(descriptionInput).toBeVisible({ timeout: 5000 });
  await descriptionInput.fill(description);

  const prioritySelect = page.locator(".fixed select, [role='dialog'] select").first();
  await expect(prioritySelect).toBeVisible({ timeout: 5000 });
  await prioritySelect.selectOption({ label: "High" }).catch(async () => {
    await prioritySelect.selectOption("high");
  });

  const modalHeading = page.getByRole("heading", { name: /create (new )?ticket/i });
  await page.getByRole("button", { name: /create ticket/i }).click();
  await expect(modalHeading).not.toBeVisible({ timeout: 15000 });
}

export async function openTicketDetailBySubject(page: Page, subject: string): Promise<void> {
  let ticketLink = page
    .locator("a[href^='/tickets/']:not([href='/tickets/forms'])")
    .filter({ hasText: new RegExp(escapeRegExp(subject), "i") })
    .first();

  let hasTicket = await ticketLink.isVisible({ timeout: 8000 }).catch(() => false);
  if (!hasTicket) {
    await ensureTicketsPageReady(page);
    ticketLink = page
      .locator("a[href^='/tickets/']:not([href='/tickets/forms'])")
      .filter({ hasText: new RegExp(escapeRegExp(subject), "i") })
      .first();
    hasTicket = await ticketLink.isVisible({ timeout: 10000 }).catch(() => false);
  }

  expect(hasTicket).toBe(true);
  await expect(ticketLink).toBeVisible({ timeout: 10000 });
  const detailPath = await ticketLink.getAttribute("href");
  if (detailPath?.startsWith("/tickets/")) {
    await gotoWithAuthRecovery(page, detailPath);
  } else {
    await ticketLink.click();
  }
  await expect(page).toHaveURL(/\/tickets\/[a-z0-9]+/, { timeout: 15000 });
}

export async function openTicketFormEditor(page: Page): Promise<void> {
  await gotoProtectedTicketRoute(page, "/tickets/forms", () =>
    page.getByRole("heading", { name: /ticket forms/i }).first()
  );
  await expect(page).toHaveURL(/\/tickets\/forms/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: /ticket forms/i }).first()).toBeVisible({
    timeout: 10000,
  });

  const createFormButton = page.getByRole("button", { name: /create form/i }).first();
  await expect(createFormButton).toBeVisible({ timeout: 15000 });
  await createFormButton.click();

  await expect(page.getByPlaceholder(/form name/i).first()).toBeVisible({ timeout: 10000 });
}

export async function getStatusFilter(page: Page): Promise<Locator> {
  let statusFilter = page.locator("select").first();
  let hasStatusFilter = await statusFilter.isVisible({ timeout: 5000 }).catch(() => false);

  if (!hasStatusFilter) {
    await ensureTicketsPageReady(page);
    statusFilter = page.locator("select").first();
    hasStatusFilter = await statusFilter.isVisible({ timeout: 10000 }).catch(() => false);
  }

  expect(hasStatusFilter).toBe(true);
  await expect(statusFilter).toBeVisible({ timeout: 10000 });
  return statusFilter;
}

export async function openWidgetTicketsTab(page: Page, workspaceId?: string): Promise<Locator> {
  const widgetRoute = getWidgetDemoRoute(workspaceId);
  await gotoWithAuthRecovery(page, widgetRoute);

  let widget: Locator;
  try {
    widget = await openWidgetChat(page);
  } catch {
    await gotoWithAuthRecovery(page, widgetRoute);
    widget = await openWidgetChat(page);
  }

  const ticketsTab = widget.getByRole("button", { name: /^tickets$/i }).first();
  await expect(ticketsTab).toBeVisible({ timeout: 10000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await ticketsTab.click({ timeout: 5000 });
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await page.waitForTimeout(300);
    }
  }

  await expect(widget.locator(".answel-tickets-list")).toBeVisible({ timeout: 10000 });
  await expect(widget.locator(".answel-ticket-create-btn").first()).toBeVisible({
    timeout: 10000,
  });
  return widget;
}

export async function createTicketInWidget(
  page: Page,
  subject: string,
  workspaceId?: string
): Promise<Locator> {
  const widget = await openWidgetTicketsTab(page, workspaceId);

  const createButton = widget.locator(".answel-ticket-create-btn").first();
  await createButton.click();
  await expect(widget.locator(".answel-ticket-form")).toBeVisible({ timeout: 10000 });

  const subjectInput = widget.locator(".answel-ticket-form-input").first();
  await expect(subjectInput).toBeVisible({ timeout: 10000 });
  await subjectInput.fill(subject);

  const descriptionInput = widget.locator(".answel-ticket-form-textarea").first();
  if (await descriptionInput.isVisible({ timeout: 1500 }).catch(() => false)) {
    await descriptionInput.fill("Widget ticket created during E2E");
  }

  const submitButton = widget.locator(".answel-ticket-submit-btn").first();
  await expect(submitButton).toBeVisible({ timeout: 5000 });
  await submitButton.click();

  await expect(widget.locator(".answel-ticket-detail")).toBeVisible({ timeout: 10000 });
  await expect(widget.locator(".answel-ticket-detail-subject")).toContainText(subject, {
    timeout: 10000,
  });
  return widget;
}
