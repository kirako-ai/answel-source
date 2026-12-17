import { expect } from "@playwright/test";
import {
  waitForWidgetLoad,
  getWidgetContainer,
  openWidgetChat,
  isTourStepVisible,
} from "./widget-helpers";
import { gotoWithAuthRecovery } from "./auth-refresh";

/**
 * Widget E2E Tests
 *
 * These tests use the /widget-demo page which embeds the widget.
 * The widget is built and served from /answel-widget.iife.js by the web app.
 * Tests pass workspaceId as a URL param to connect to the test workspace.
 */

export function getWidgetDemoUrl(workspaceId: string, visitorKey?: string): string {
  const params = new URLSearchParams({ workspaceId, e2e: "1" });
  if (visitorKey) {
    params.set("visitorKey", visitorKey);
  }
  return `/widget-demo?${params.toString()}`;
}

export async function gotoWidgetDemoAndWait(page: import("@playwright/test").Page, url: string) {
  await gotoWithAuthRecovery(page, url);
  await waitForWidgetLoad(page, 15000);
}

export async function gotoFreshWidgetDemoAndWait(
  page: import("@playwright/test").Page,
  url: string
) {
  await page.context().clearCookies();
  await page.goto("about:blank");
  await page
    .evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    })
    .catch(() => {});
  await gotoWidgetDemoAndWait(page, url);
}

export async function openConversationComposer(page: import("@playwright/test").Page) {
  const frame = await openWidgetChat(page);
  const messageInput = frame
    .locator("[data-testid='widget-message-input'], input[placeholder*='Type a message']")
    .first();
  if ((await messageInput.isVisible({ timeout: 2000 }).catch(() => false)) === false) {
    const startButton = frame
      .getByRole("button", { name: /start a conversation|send us a message|new conversation/i })
      .first();
    await expect(startButton).toBeVisible({ timeout: 5000 });
    await startButton.click();
  }
  return frame;
}

export async function waitForTourToRender(
  page: import("@playwright/test").Page,
  timeout = 15000
): Promise<void> {
  let widgetOpened = false;

  await expect
    .poll(
      async () => {
        const visible = await isTourStepVisible(page);
        if (visible) {
          return true;
        }

        if (!widgetOpened) {
          widgetOpened = true;
          await openWidgetChat(page).catch(() => {});
        }

        return isTourStepVisible(page);
      },
      { timeout }
    )
    .toBe(true);
}

export async function expectTourToBeHidden(page: import("@playwright/test").Page): Promise<void> {
  await expect.poll(async () => isTourStepVisible(page, 250), { timeout: 6000 }).toBe(false);
}

export async function ensureTourAvailableForDismissal(
  page: import("@playwright/test").Page
): Promise<void> {
  const autoDisplayDeadline = Date.now() + 15000;
  let widgetOpened = false;

  while (Date.now() < autoDisplayDeadline) {
    if (await isTourStepVisible(page, 500)) {
      return;
    }

    if (!widgetOpened) {
      widgetOpened = true;
      await openWidgetChat(page).catch(() => {});
    }

    await page.waitForTimeout(500);
  }

  const widget = getWidgetContainer(page);
  const toursTab = widget.getByTitle("Product Tours").first();
  await expect(toursTab).toBeVisible({ timeout: 10000 });
  await toursTab.click();

  const availableTour = widget.locator("[data-testid^='tour-item-']:not([disabled])").first();
  await expect(availableTour).toBeVisible({ timeout: 10000 });
  await availableTour.click();

  await expect.poll(async () => isTourStepVisible(page, 500), { timeout: 10000 }).toBe(true);
}
