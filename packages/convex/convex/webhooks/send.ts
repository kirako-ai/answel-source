// One attempt to deliver an event to an endpoint (#34): an HTTPS POST of the event, signed
// as Standard Webhooks describes. A 2xx answer within 10 seconds is a success, the first
// kilobyte of its body read within the same 10 seconds; redirections are not followed. Never
// throws: the outcome is written to the delivery log.

import { isBlockedHost } from "../lib/websiteCrawl";
import { DELIVERY_TIMEOUT_MS, MAX_ERROR_BYTES, MAX_RESPONSE_BODY_BYTES } from "./catalog";
import { webhookHeaders } from "./signature";

export type AttemptOutcome = {
  attemptedAt: number;
  statusCode?: number;
  durationMs: number;
  error?: string;
  responseBody?: string;
};

export type WebhookRequest = {
  url: string;
  eventId: string;
  body: string;
  secrets: string[];
};

export const USER_AGENT = "answel-webhooks/1.0";

const TIMEOUT_ERROR = `Timed out after ${DELIVERY_TIMEOUT_MS / 1000} seconds`;

/**
 * Whether an address may receive webhooks: https on the default port (443), a public host, no
 * credentials (SSRF). The host checks are those of the visitor agent's crawler (#250). Only the
 * name is checked: the Convex runtime has no DNS lookup.
 */
export function isAllowedWebhookUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    // The URL parser drops the default port: an explicit :443 is accepted, any other refused
    url.port === "" &&
    !url.username &&
    !url.password &&
    !isBlockedHost(url.hostname)
  );
}

/** A string cut to `maxBytes` UTF-8 bytes, on a character boundary. */
export function truncateUtf8(value: string, maxBytes: number): string {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length <= maxBytes) {
    return value;
  }
  let end = maxBytes;
  // A continuation byte (10xxxxxx) at the cut: the character starts before it
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) {
    end -= 1;
  }
  return new TextDecoder().decode(bytes.subarray(0, end));
}

/** The first kilobyte of a response, read until the deadline at most. */
async function readStart(
  response: Response,
  deadline: Promise<"timeout">
): Promise<{ text?: string; timedOut: boolean }> {
  if (!response.body) {
    return { timedOut: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timedOut = false;
  try {
    while (size < MAX_RESPONSE_BODY_BYTES) {
      const next = await Promise.race([reader.read(), deadline]);
      if (next === "timeout") {
        timedOut = true;
        break;
      }
      if (next.done) break;
      chunks.push(next.value);
      size += next.value.length;
    }
  } catch {
    // A body cut short (or aborted at the deadline) still tells what it started with
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const text = truncateUtf8(new TextDecoder().decode(bytes), MAX_RESPONSE_BODY_BYTES);
  return { ...(text.length > 0 ? { text } : {}), timedOut };
}

function describeError(error: unknown, timedOut: boolean): string {
  if (timedOut) {
    return TIMEOUT_ERROR;
  }
  const message = error instanceof Error ? error.message : String(error);
  return truncateUtf8(`Request failed: ${message}`, MAX_ERROR_BYTES);
}

export async function sendWebhook(request: WebhookRequest): Promise<AttemptOutcome> {
  const attemptedAt = Date.now();
  // Checked again at each attempt: the address was valid when saved, never trusted after
  if (!isAllowedWebhookUrl(request.url)) {
    return {
      attemptedAt,
      durationMs: 0,
      error: "Address refused: https on port 443 of a public host only",
    };
  }
  const timestamp = Math.floor(attemptedAt / 1000);
  const controller = new AbortController();
  let timedOut = false;
  let reachDeadline: () => void = () => undefined;
  // Settles at the deadline, even if the runtime ignored the abort
  const deadline = new Promise<"timeout">((resolve) => {
    reachDeadline = () => resolve("timeout");
  });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
    reachDeadline();
  }, DELIVERY_TIMEOUT_MS);
  try {
    const headers = {
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
      ...(await webhookHeaders(request.secrets, request.eventId, timestamp, request.body)),
    };
    const response = await Promise.race([
      fetch(request.url, {
        method: "POST",
        headers,
        body: request.body,
        redirect: "manual",
        signal: controller.signal,
      }),
      deadline,
    ]);
    if (response === "timeout") {
      return { attemptedAt, durationMs: Date.now() - attemptedAt, error: TIMEOUT_ERROR };
    }
    const body = await readStart(response, deadline);
    const durationMs = Date.now() - attemptedAt;
    const redirected = response.status >= 300 && response.status < 400;
    // The 10 seconds include the first kilobyte of the body: a receiver still sending it
    // then has not answered in time
    const error =
      body.timedOut || timedOut
        ? TIMEOUT_ERROR
        : redirected
          ? "Redirect not followed: give the final address"
          : undefined;
    return {
      attemptedAt,
      statusCode: response.status,
      durationMs,
      ...(error !== undefined ? { error } : {}),
      ...(body.text !== undefined ? { responseBody: body.text } : {}),
    };
  } catch (error) {
    return { attemptedAt, durationMs: Date.now() - attemptedAt, error: describeError(error, timedOut) };
  } finally {
    clearTimeout(timer);
  }
}

export function isSuccessfulAttempt(outcome: Pick<AttemptOutcome, "statusCode" | "error">): boolean {
  return (
    outcome.error === undefined &&
    outcome.statusCode !== undefined &&
    outcome.statusCode >= 200 &&
    outcome.statusCode < 300
  );
}
