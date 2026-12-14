/**
 * E-mail code sign-in for E2E accounts.
 *
 * answel has no password sign-in: /login and /signup send a 6-digit code by e-mail.
 * E2E accounts use @test.example.com addresses, for which a test deployment keeps the
 * code instead of sending it. The suite reads it through the test admin gateway.
 */

import type { Page } from "@playwright/test";
import { E2E_TEST_EMAIL_DOMAIN, takeTestEmailCode } from "./test-data";

const CODE_INPUT_PLACEHOLDER = "000000";
const SEND_CODE_BUTTON_RE = /^send verification code$/i;
const VERIFY_CODE_BUTTON_RE = /^verify( code| & create account)$/i;
const CODE_STEP_TIMEOUT_MS = 30000;

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Reads the code requested for `email`, retrying briefly in case it is not stored yet.
 */
export async function waitForTestEmailCode(
  email: string,
  options?: { timeoutMs?: number; intervalMs?: number }
): Promise<string> {
  if (!email.toLowerCase().endsWith(`@${E2E_TEST_EMAIL_DOMAIN}`)) {
    throw new Error(`[email-code-auth] E2E accounts must use @${E2E_TEST_EMAIL_DOMAIN} addresses`);
  }

  const timeoutMs = options?.timeoutMs ?? 15000;
  const intervalMs = options?.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const { code } = await takeTestEmailCode(email);
      return code;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  throw new Error(
    `[email-code-auth] No sign-in code stored for the test account: ${formatError(lastError)}`
  );
}

/**
 * On a /login or /signup form already filled in, requests the code, reads it and submits it.
 * Does not wait for the redirect: callers wait to leave the auth routes.
 */
export async function requestAndSubmitEmailCode(page: Page, email: string): Promise<void> {
  const codeInput = page.getByPlaceholder(CODE_INPUT_PLACEHOLDER);
  const sendButton = page.getByRole("button", { name: SEND_CODE_BUTTON_RE }).first();

  for (let attempt = 0; attempt < 2; attempt++) {
    await sendButton.click({ timeout: 10000 });
    const codeStepVisible = await codeInput
      .waitFor({ state: "visible", timeout: CODE_STEP_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false);
    if (codeStepVisible) {
      break;
    }

    // The request failed (error shown, button enabled again): ask for a new code once.
    const canRetry =
      attempt === 0 &&
      (await sendButton.isVisible({ timeout: 1000 }).catch(() => false)) &&
      (await sendButton.isEnabled({ timeout: 1000 }).catch(() => false));
    if (!canRetry) {
      throw new Error("[email-code-auth] The verification code step did not appear");
    }
  }

  const code = await waitForTestEmailCode(email);
  await codeInput.fill(code);
  await page.getByRole("button", { name: VERIFY_CODE_BUTTON_RE }).click({ timeout: 10000 });
}
